import {
  computeSpeedometer,
  createLongTermBook,
  longTermBookWith,
  longTermBookWithout,
  ONE_DAY_MS,
  ONE_HOUR_MS,
  SPEEDOMETER_LOOKBACK_DAYS,
  stepLongTermBook,
  type Candle,
  type LongTermBook,
  type LongTermInput,
  type LongTermOutput,
  type LongTermPosition,
} from '@troyka/strategy-engine';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeByTakeProfit,
  closeTradeManually,
  countOpenTradesForSignal,
  countTradesForSignal,
  createTradesForSignal,
  markTargetsHit,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { CandleStore } from '../marketdata/candleStore';
import type { EngineRunnerConfig } from './runner';

interface PendingClose {
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * The long-term «Troika» (H1 candles, speedometer targets) — same lifecycle as EngineRunner:
 * one shared signal, one Trade row per non-paused account, SL/TP3 close everyone, a manual close
 * only the caller. Several troikas can be open at once (each with its own stop and targets).
 * Postgres is the source of truth; ticks and closes run strictly one at a time.
 */
export class LongTermRunner {
  private book: LongTermBook = createLongTermBook();
  private latest: LongTermOutput | null = null;
  private lastInput: LongTermInput | null = null;
  /** Engine signal id → DB signalId of every open position. */
  private openSignals = new Map<string, string>();
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private dailyCandles: Candle[] = [];

  getDailyCandles(): Candle[] {
    return this.dailyCandles;
  }
  readonly candleStore = new CandleStore(ONE_HOUR_MS);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: LongTermOutput) => void,
    /** Hourly Troika: one trade at a time (default: as many as the book allows). */
    private readonly options: { maxPositions?: number } = {},
  ) {}

  /** Daily candles for the speedometer (ADR of the last 8 completed days). */
  setDailyCandles(candles: Candle[]) {
    this.dailyCandles = candles;
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.dailySpeed === null || trade.breakevenStep === null || trade.takeProfit1 === null || trade.takeProfit2 === null || trade.takeProfit3 === null) {
      console.error(`[troyka-h1] Open trade ${trade.id} has no speedometer targets — not restored`);
      return;
    }
    const sign = trade.direction === 'BUY' ? 1 : -1;
    const position: LongTermPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction === 'BUY' ? 'UP' : 'DOWN'}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
      stopLoss: trade.stopLoss,
      stage: Math.min(2, trade.stage) as LongTermPosition['stage'],
      targetsHit: Math.min(2, trade.targetsHit) as LongTermPosition['targetsHit'],
      step: trade.breakevenStep,
      dailySpeed: trade.dailySpeed,
      step1Price: trade.entryPrice + sign * trade.breakevenStep,
      step2Price: trade.entryPrice + sign * 2 * trade.breakevenStep,
      takeProfit1: trade.takeProfit1,
      takeProfit2: trade.takeProfit2,
      takeProfit3: trade.takeProfit3,
      movementStartTime: trade.movementStartTime,
      movementStartPrice: trade.movementStartPrice,
      confirmationTime: trade.confirmationTime,
      troikaHigh: trade.highDemand,
      troikaLow: trade.lowDemand,
    };
    this.openSignals.set(position.signalId, trade.signalId);
    this.book = longTermBookWith(this.book, position);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[troyka-h1] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    const speedometer = computeSpeedometer(this.dailyCandles, currentTime);
    const input: LongTermInput = { currentPrice, currentTime, candles: this.candleStore.getCandles(), speedometer, unit: this.config.unit };
    const result = stepLongTermBook(this.book, input, this.options.maxPositions);
    let book = result.book;
    let output = result.output;

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    const opened = new Map<string, string>();
    const unowned: string[] = [];
    const closes: Array<PendingClose & { engineId: string }> = [];
    const dbIdOf = (engineId: string) => opened.get(engineId) ?? this.openSignals.get(engineId);
    try {
      for (const event of output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          const dbId = buildSignalId(this.config.strategy, this.config.symbol, event.position.movementStartTime, event.position.direction);
          // A triple that was already traded (and closed) before a restart is found again by the replay: it is not opened twice.
          if ((await countTradesForSignal(dbId)) > 0 && !this.openSignals.has(event.signalId)) {
            unowned.push(event.signalId);
            continue;
          }
          await this.persistSignal(event.position, currentTime);
          // Nobody received it (everyone paused): don't keep an unowned position.
          if ((await countOpenTradesForSignal(dbId)) === 0) unowned.push(event.signalId);
          else opened.set(event.signalId, dbId);
        } else if (event.type === 'STOP_LOSS_MOVED') {
          const dbId = dbIdOf(event.signalId);
          if (dbId) await moveStopLoss(dbId, event.stopLoss, event.stage);
        } else if (event.type === 'TARGET_REACHED') {
          const dbId = dbIdOf(event.signalId);
          if (dbId) await markTargetsHit(dbId, event.target);
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL') {
          const dbId = dbIdOf(event.signalId);
          if (dbId) closes.push({ engineId: event.signalId, signalId: dbId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
        }
      }
    } catch (err) {
      console.error('[troyka-h1] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    if (unowned.length > 0) {
      book = longTermBookWithout(book, unowned, 'WAITING');
      output = { ...stepLongTermBook(book, input, this.options.maxPositions).output, events: output.events };
    }
    for (const [engineId, dbId] of opened) {
      if (book.slots.some((s) => s.activePosition?.signalId === engineId)) this.openSignals.set(engineId, dbId);
    }
    for (const { engineId, ...close } of closes) {
      this.pendingCloses.push(close);
      this.openSignals.delete(engineId);
    }

    this.book = book;
    this.lastInput = input;
    this.latest = output;
    await this.flushPendingCloses();
    this.onUpdate(output);
  }

  private async persistSignal(position: LongTermPosition, currentTime: number) {
    // TradingSession/Trade carry the scalping range columns; for H1 they hold the speedometer snapshot:
    // range = the 8-day lookback, high/low = the troika's extremes, rangePoints = daily speed,
    // upper/lower = the TP3 distance on either side of entry.
    const range = {
      rangeStart: currentTime - SPEEDOMETER_LOOKBACK_DAYS * ONE_DAY_MS,
      rangeEnd: currentTime,
      highDemand: position.troikaHigh,
      lowDemand: position.troikaLow,
      rangePoints: position.dailySpeed,
      upperLevel: position.entryPrice + 3 * position.dailySpeed,
      lowerLevel: position.entryPrice - 3 * position.dailySpeed,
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
        direction: position.direction,
        ...range,
        movementStartTime: position.movementStartTime,
        movementStartPrice: position.movementStartPrice,
        confirmationTime: position.confirmationTime,
        entryPrice: position.entryPrice,
        stopLoss: position.stopLoss,
        longTerm: {
          dailySpeed: position.dailySpeed,
          breakevenStep: position.step,
          takeProfit1: position.takeProfit1,
          takeProfit2: position.takeProfit2,
          takeProfit3: position.takeProfit3,
          stage: position.stage,
          targetsHit: position.targetsHit,
        },
      },
      accountIds,
    );
  }

  private async flushPendingCloses() {
    while (this.pendingCloses.length > 0) {
      const close = this.pendingCloses[0];
      try {
        if (close.reason === 'TAKE_PROFIT') await closeTradeByTakeProfit(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
        else await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[troyka-h1] Failed to record position close, will retry on next tick:', err);
        return;
      }
      this.pendingCloses.shift();
    }
  }

  /** «Закрыть позицию» for one account: all of the caller's open troikas at the current price. */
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
        this.book = longTermBookWithout(this.book, released, 'CLOSED');
        for (const id of released) this.openSignals.delete(id);
        if (this.lastInput) {
          const result = stepLongTermBook(this.book, this.lastInput, this.options.maxPositions);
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
