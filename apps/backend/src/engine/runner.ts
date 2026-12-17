import {
  createScalpingBook,
  scalpingBookWith,
  scalpingBookWithout,
  stepScalpingBook,
  type EngineEvent,
  type EngineInput,
  type EngineOutput,
  type ScalpingBook,
} from '@troyka/strategy-engine';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { CandleStore } from '../marketdata/candleStore';

export interface EngineRunnerConfig {
  userId: string;
  symbol: string;
  strategy: string;
  timeframe: string;
  /** Price distance equal to one gold point of volatility for this instrument (1 for gold). */
  unit?: number;
}

/** A stop loss the engine already applied but Postgres hasn't recorded yet. */
interface PendingStopLoss {
  /** DB signalId, not the engine's. */
  signalId: string;
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * Owns the one, server-side instance of the strategy for an instrument. The signal is shared by everyone; each
 * confirmed signal opens one Trade row per non-paused account (sections 27-41). Several signals can be open at once:
 * the detector keeps reading candles while older positions run (see the book in the engine package), and every
 * position has its own stop. A stop loss closes that position for all accounts; a manual close only the caller's.
 * PostgreSQL, not in-memory state, is the source of truth (section 46).
 */
export class EngineRunner {
  private book: ScalpingBook = createScalpingBook();
  private latest: EngineOutput | null = null;
  private lastInput: EngineInput | null = null;
  /** Engine signal id → DB signalId (strategy|symbol|movementStartTime|direction) of every open position. */
  private openSignals = new Map<string, string>();
  private pendingStopLosses: PendingStopLoss[] = [];
  /**
   * Ticks and manual closes run strictly one at a time: each finishes its DB writes before the
   * next one reads engine state, so a stop loss can never race ahead of its own trades' INSERT.
   */
  private queue: Promise<unknown> = Promise.resolve();
  readonly candleStore = new CandleStore();

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: EngineOutput) => void,
  ) {}

  /** Section 46: put an open position back, from any still-open Trade row of its signal (call once per signal). */
  hydrateFromOpenTrade(trade: TradeDTO) {
    const position = {
      signalId: `${trade.movementStartTime}-${trade.direction === 'BUY' ? 'UP' : 'DOWN'}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      movementStartTime: trade.movementStartTime,
      movementStartPrice: trade.movementStartPrice,
      confirmationTime: trade.confirmationTime,
    };
    this.openSignals.set(position.signalId, trade.signalId ?? buildSignalId(trade.strategy, trade.symbol, trade.movementStartTime, trade.direction));
    this.book = scalpingBookWith(this.book, position);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Never rejects: a failed tick is logged and the stream keeps flowing. */
  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[troyka] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingStopLosses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    const input: EngineInput = { currentPrice, currentTime, candles: this.candleStore.getCandles(), unit: this.config.unit };
    const result = stepScalpingBook(this.book, input);
    let book = result.book;
    let output = result.output;

    // Nothing below is kept until every write has succeeded: a failure drops the whole step and the next tick
    // computes the same events again (every write is idempotent per signal and account).
    const opened = new Map<string, string>();
    const unowned: string[] = [];
    const closes: Array<PendingStopLoss & { engineId: string }> = [];
    for (const event of output.events) {
      if (event.type === 'SIGNAL_CONFIRMED') {
        try {
          await this.persistSignal(event, output);
        } catch (err) {
          // Section 46: Postgres is the source of truth — never hold a position it doesn't know about.
          console.error('[troyka] Failed to persist confirmed signal, will retry on next tick:', err);
          return;
        }
        const dbId = buildSignalId(this.config.strategy, this.config.symbol, event.movementStartTime, event.direction);
        // Nobody received it (everyone paused, or no users yet): don't keep an unowned position.
        if ((await countOpenTradesForSignal(dbId)) === 0) unowned.push(event.signalId);
        else opened.set(event.signalId, dbId);
      } else if (event.type === 'STOP_LOSS_MOVED') {
        const dbId = this.openSignals.get(event.signalId);
        if (!dbId) continue;
        try {
          await moveStopLoss(dbId, event.stopLoss);
        } catch (err) {
          console.error('[troyka] Failed to persist trailing stop, will retry on next tick:', err);
          return;
        }
      } else if (event.type === 'STOP_LOSS_HIT') {
        const dbId = this.openSignals.get(event.signalId);
        if (dbId) closes.push({ engineId: event.signalId, signalId: dbId, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
      }
    }

    if (unowned.length > 0) {
      book = scalpingBookWithout(book, unowned, 'WAITING');
      output = { ...stepScalpingBook(book, input).output, events: output.events };
    }
    for (const [engineId, dbId] of opened) this.openSignals.set(engineId, dbId);
    for (const { engineId, ...close } of closes) {
      this.pendingStopLosses.push(close);
      this.openSignals.delete(engineId);
    }

    this.book = book;
    this.lastInput = input;
    this.latest = output;
    await this.flushPendingStopLosses();
    this.onUpdate(output);
  }

  private async persistSignal(event: Extract<EngineEvent, { type: 'SIGNAL_CONFIRMED' }>, output: EngineOutput) {
    const range = {
      rangeStart: output.rangeStart,
      rangeEnd: output.rangeEnd,
      highDemand: output.highDemand!,
      lowDemand: output.lowDemand!,
      rangePoints: output.rangePoints!,
      upperLevel: output.upperLevel!,
      lowerLevel: output.lowerLevel!,
    };

    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: this.config.timeframe,
        sessionId: session.id,
        direction: event.direction,
        ...range,
        movementStartTime: event.movementStartTime,
        movementStartPrice: event.movementStartPrice,
        confirmationTime: event.confirmationTime,
        entryPrice: event.entryPrice,
        stopLoss: event.stopLoss,
      },
      accountIds,
    );
  }

  /** The engine already exited the position; keep retrying the DB write until it lands, in order. */
  private async flushPendingStopLosses() {
    while (this.pendingStopLosses.length > 0) {
      const close = this.pendingStopLosses[0];
      try {
        await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[troyka] Failed to record stop loss, will retry on next tick:', err);
        return;
      }
      this.pendingStopLosses.shift();
    }
  }

  /**
   * «Закрыть позицию» for one account: closes all of the caller's open positions of this strategy at the current price.
   * Returns null when that account holds none. A position nobody holds any more is released from the engine.
   */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number, onlySignalId?: string) {
    return this.enqueue(async () => {
      let pnlPoints = 0;
      let closedAny = false;
      const released: string[] = [];
      for (const slot of this.book.slots) {
        const position = slot.activePosition;
        const dbId = position ? this.openSignals.get(position.signalId) : undefined;
        if (!position || !dbId) continue;
        if (onlySignalId && dbId !== onlySignalId) continue;

        const pnl = position.direction === 'BUY' ? currentPrice - position.entryPrice : position.entryPrice - currentPrice;
        if (!(await closeTradeManually(dbId, accountId, currentPrice, currentTime, pnl))) continue;
        closedAny = true;
        pnlPoints += pnl;
        if ((await countOpenTradesForSignal(dbId)) === 0) released.push(position.signalId);
      }
      if (!closedAny) return null;

      if (released.length > 0) {
        this.book = scalpingBookWithout(this.book, released, 'CLOSED');
        for (const id of released) this.openSignals.delete(id);
        if (this.lastInput) {
          // Same price and time as the last tick: just republishes the state without the released positions.
          const result = stepScalpingBook(this.book, this.lastInput);
          this.book = result.book;
          this.latest = { ...result.output, events: [] };
          this.onUpdate(this.latest);
        }
      }
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  getLatest() {
    return this.latest;
  }
}
