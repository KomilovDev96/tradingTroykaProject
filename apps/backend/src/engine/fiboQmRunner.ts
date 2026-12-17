import {
  closeFiboQmPosition,
  createFiboQmState,
  FIBO_QM_TIMEFRAME_MS,
  fiboQmPnl,
  stepFiboQm,
  type FiboQmOutput,
  type FiboQmPosition,
  type FiboQmState,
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
 * «Fibo QM» (30m candles) — same lifecycle as LongTermRunner: one shared signal, one Trade row per
 * account that switched the strategy ON. TP1 books half (targetsHit = 1, filled at the TP1 level) and moves the stop to the entry; SL/TP2
 * close the rest for everyone, a manual close only the caller's. pnlPoints weighs the two halves 50/50.
 * Postgres is the source of truth; ticks and closes run strictly one at a time.
 *
 * Trade columns reuse (no schema change): movementStartTime = signal candle open, movementStartPrice =
 * the broken old high/low, high/lowDemand = the two Fibo anchors, rangePoints = Fibo range,
 * dailySpeed = Fibo range, breakevenStep = distance to TP1 (after it stopLoss = entryPrice, stage = 1), takeProfit1/2 = 1.618 / 2.618, targetsHit = half already closed
 * (takeProfit3 = TP2). A setup still waiting for its entry lives in memory and is rebuilt from the candles after a restart.
 */
export class FiboQmRunner {
  private state: FiboQmState = createFiboQmState();
  private latest: FiboQmOutput | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  readonly candleStore: CandleStore;

  /** `timeframeMs`: the candle length of this instance (30 minutes by default; the H1, H4 and M5 variants pass their own). */
  constructor(
    readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: FiboQmOutput) => void,
    readonly timeframeMs: number = FIBO_QM_TIMEFRAME_MS,
  ) {
    this.candleStore = new CandleStore(timeframeMs);
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.takeProfit1 === null || trade.takeProfit2 === null) {
      console.error(`[fibo-qm] Open trade ${trade.id} has no targets — not restored`);
      return;
    }
    this.openTradeSignalId = trade.signalId;
    const buy = trade.direction === 'BUY';
    const position: FiboQmPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      // After TP1 the stop is the entry, even for a row written before that rule.
      stopLoss: trade.targetsHit >= 1 ? trade.entryPrice : trade.stopLoss,
      takeProfit1: trade.takeProfit1,
      takeProfit2: trade.takeProfit2,
      signalTime: trade.movementStartTime,
      oldLevel: trade.movementStartPrice,
      fibZero: buy ? trade.lowDemand : trade.highDemand,
      fibOne: buy ? trade.highDemand : trade.lowDemand,
      confirmationTime: trade.confirmationTime,
      targetsHit: trade.targetsHit,
    };
    this.state = { ...createFiboQmState(), phase: buy ? 'BUY_ACTIVE' : 'SELL_ACTIVE', activePosition: position };
  }

  /**
   * The history arrived after ticks had already started: let the next tick look at it as a first tick does, so a
   * setup still waiting for its entry is picked up. Never touches an open position and never replays past candles into trades.
   */
  onHistoryBackfilled(): Promise<void> {
    return this.enqueue(async () => {
      this.state = { ...this.state, lastClosedCandleTime: null };
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[fibo-qm] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    const result = stepFiboQm(this.state, { currentPrice, currentTime, candles: this.candleStore.getCandles(), timeframeMs: this.timeframeMs });

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    try {
      for (const event of result.output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          const signalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          // A recovered entry this setup already has trades for (closed by hand, or finished) stays as it is.
          if (!(event.recovered && (await countTradesForSignal(signalId)) > 0)) {
            const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol, event.recovered ? event.position.confirmationTime : undefined);
            await persistFiboQmSignal(this.config, event.position, currentTime, accountIds);
          }
          this.openTradeSignalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          if ((await countOpenTradesForSignal(this.openTradeSignalId)) === 0) {
            // Nobody has the strategy ON: don't let an unowned position block the next setup.
            result.state = closeFiboQmPosition(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: result.state.phase, signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, state: result.state };
            this.openTradeSignalId = null;
            break;
          }
        } else if (event.type === 'TARGET_HIT' && this.openTradeSignalId) {
          await markTargetsHit(this.openTradeSignalId, event.target);
          await moveStopLoss(this.openTradeSignalId, event.stopLoss, 1);
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({
            signalId: this.openTradeSignalId,
            reason: event.reason,
            exitPrice: event.exitPrice,
            exitTime: event.exitTime,
            pnlPoints: event.pnlPoints,
          });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[fibo-qm] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  private async flushPendingCloses() {
    while (this.pendingCloses.length > 0) {
      const close = this.pendingCloses[0];
      try {
        if (close.reason === 'TAKE_PROFIT') await closeTradeByTakeProfit(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
        else await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[fibo-qm] Failed to record position close, will retry on next tick:', err);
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

      const pnlPoints = fiboQmPnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeFiboQmPosition(this.state, currentPrice, currentTime).state;
        this.openTradeSignalId = null;
        if (this.latest) {
          this.latest = { ...this.latest, phase: this.state.phase, signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, events: [], state: this.state };
          this.onUpdate(this.latest);
        }
      }
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  getLatest() {
    return this.latest;
  }

  /** Runs `task` between two ticks: no tick or manual close touches the engine meanwhile. */
  exclusive<T>(task: () => Promise<T>): Promise<T> {
    return this.enqueue(task);
  }

  /** Engine state as of the last tick (read it inside `exclusive` to act on it). */
  getState(): FiboQmState {
    return this.state;
  }

  /** Call inside `exclusive`: a replay of the past hands over where it ended (a waiting setup or an open position). */
  adoptState(state: FiboQmState, openTradeSignalId: string | null) {
    this.state = state;
    this.openTradeSignalId = openTradeSignalId;
  }
}

/**
 * One Trade row per given account for a confirmed entry. `createdAt` dates a replayed row when the entry happened.
 * Shared by the live runner and the replay of the past.
 */
export async function persistFiboQmSignal(config: EngineRunnerConfig, position: FiboQmPosition, currentTime: number, accountIds: string[], createdAt?: number) {
  const buy = position.direction === 'BUY';
  const range = {
    rangeStart: position.signalTime,
    rangeEnd: currentTime,
    highDemand: Math.max(position.fibZero, position.fibOne),
    lowDemand: Math.min(position.fibZero, position.fibOne),
    rangePoints: Math.abs(position.fibOne - position.fibZero),
    upperLevel: buy ? position.takeProfit2 : position.stopLoss,
    lowerLevel: buy ? position.stopLoss : position.takeProfit2,
  };
  const session = await createTradingSession(config.symbol, config.strategy, range);
  await createTradesForSignal(
    {
      userId: config.userId,
      symbol: config.symbol,
      strategy: config.strategy,
      timeframe: config.timeframe,
      sessionId: session.id,
      direction: position.direction,
      ...range,
      movementStartTime: position.signalTime,
      movementStartPrice: position.oldLevel,
      confirmationTime: position.confirmationTime,
      entryPrice: position.entryPrice,
      stopLoss: position.stopLoss,
      createdAt,
      longTerm: {
        dailySpeed: range.rangePoints,
        breakevenStep: Math.abs(position.takeProfit1 - position.entryPrice),
        takeProfit1: position.takeProfit1,
        takeProfit2: position.takeProfit2,
        takeProfit3: position.takeProfit2,
        stage: 0,
        targetsHit: 0,
      },
    },
    accountIds,
  );
}
