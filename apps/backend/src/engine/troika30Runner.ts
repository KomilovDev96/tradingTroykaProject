import {
  closeT30Position,
  createT30State,
  stepTroika30,
  t30PriceAt,
  t30Pnl,
  T30_STEP_PIPS,
  T30_TIMEFRAME_MS,
  type T30Output,
  type T30Position,
  type T30State,
} from '@troyka/strategy-engine';
import { prisma } from '../db/prisma';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  markTargetsHit,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { CandleStore } from '../marketdata/candleStore';
import type { EngineRunnerConfig } from './runner';

interface PendingClose {
  signalId: string;
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «30мин Тройка» (1-hour reference candle, 30-minute extremes) — same lifecycle as the other rule strategies: one shared
 * signal, one Trade row per account that switched it ON. The day's levels, the armed setup and the recalculation history
 * are kept in AppSetting, so a restart does not fix a new price.
 *
 * Trade columns reuse (no schema change): movementStartTime = when the setup was armed, movementStartPrice = the BUY / SELL
 * level, high/lowDemand = the second levels, dailySpeed = the reference range, takeProfit1/2/3 = +10 / +20 / +30 pips
 * (steps of the trailing stop, not closing targets), stage = steps reached.
 */
export class Troika30Runner {
  private state: T30State = createT30State();
  private latest: T30Output | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private loaded = false;
  private saved = '';
  readonly candleStore = new CandleStore(T30_TIMEFRAME_MS);
  readonly h1Store = new CandleStore(3_600_000);

  constructor(
    private readonly config: EngineRunnerConfig,
    /** Price distance of one pip. */
    private readonly pip: number,
    private readonly onUpdate: (output: T30Output) => void,
  ) {}

  private get key() {
    return `troika30.state.${this.config.symbol}`;
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    this.openTradeSignalId = trade.signalId;
    const position: T30Position = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      pip: this.pip,
      stage: trade.stage,
      signalTime: trade.movementStartTime,
      confirmationTime: trade.confirmationTime,
      level: trade.movementStartPrice,
      upper2: trade.highDemand,
      lower2: trade.lowDemand,
      range: trade.dailySpeed ?? 0,
    };
    this.state = { ...this.state, activePosition: position };
  }

  private async load() {
    if (this.loaded) return;
    const row = await prisma.appSetting.findUnique({ where: { key: this.key } });
    if (row) {
      try {
        const { grid, setup, history } = JSON.parse(row.value) as T30State;
        this.state = { ...this.state, grid, setup, history: history ?? [] };
        this.saved = row.value;
      } catch {
        console.error(`[troyka-30] Stored levels of ${this.config.symbol} are unreadable, starting over`);
      }
    }
    this.loaded = true;
  }

  private async save() {
    const { grid, setup, history } = this.state;
    const value = JSON.stringify({ grid, setup, history });
    if (value === this.saved) return;
    await prisma.appSetting.upsert({ where: { key: this.key }, update: { value }, create: { key: this.key, value } });
    this.saved = value;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[troyka-30] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.load();
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    this.h1Store.applyTick({ time: currentTime, price: currentPrice });
    const result = stepTroika30(this.state, { currentPrice, currentTime, m30: this.candleStore.getCandles(), h1: this.h1Store.getCandles(), pip: this.pip });

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    try {
      for (const event of result.output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          await this.persistSignal(event.position, currentTime);
          this.openTradeSignalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          if ((await countOpenTradesForSignal(this.openTradeSignalId)) === 0) {
            // Nobody has the strategy ON: don't let an unowned position block the next setup.
            result.state = closeT30Position(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, state: result.state };
            this.openTradeSignalId = null;
          }
        } else if (event.type === 'STOP_LOSS_MOVED' && this.openTradeSignalId) {
          await moveStopLoss(this.openTradeSignalId, event.stopLoss, event.stage);
          await markTargetsHit(this.openTradeSignalId, Math.min(event.stage, 3));
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({ signalId: this.openTradeSignalId, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[troyka-30] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.save().catch((err) => console.error('[troyka-30] Failed to store the levels:', err));
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  private async persistSignal(position: T30Position, currentTime: number) {
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: position.upper2,
      lowDemand: position.lower2,
      rangePoints: position.upper2 - position.lower2,
      upperLevel: position.upper2,
      lowerLevel: position.lower2,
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
        movementStartTime: position.signalTime,
        movementStartPrice: position.level,
        confirmationTime: position.confirmationTime,
        entryPrice: position.entryPrice,
        stopLoss: position.stopLoss,
        longTerm: {
          dailySpeed: position.range,
          breakevenStep: T30_STEP_PIPS * position.pip,
          takeProfit1: t30PriceAt(position, T30_STEP_PIPS),
          takeProfit2: t30PriceAt(position, 2 * T30_STEP_PIPS),
          takeProfit3: t30PriceAt(position, 3 * T30_STEP_PIPS),
          stage: 0,
          targetsHit: 0,
        },
      },
      accountIds,
    );
  }

  private async flushPendingCloses() {
    while (this.pendingCloses.length > 0) {
      const close = this.pendingCloses[0];
      try {
        await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[troyka-30] Failed to record position close, will retry on next tick:', err);
        return;
      }
      this.pendingCloses.shift();
    }
  }

  /** «Закрыть позицию» for one account; the engine is released once nobody holds the position. */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number) {
    return this.enqueue(async () => {
      const position = this.state.activePosition;
      const signalId = this.openTradeSignalId;
      if (!position || !signalId) return null;

      const pnlPoints = t30Pnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeT30Position(this.state, currentPrice, currentTime).state;
        this.openTradeSignalId = null;
        if (this.latest) {
          this.latest = { ...this.latest, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, events: [], state: this.state };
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
