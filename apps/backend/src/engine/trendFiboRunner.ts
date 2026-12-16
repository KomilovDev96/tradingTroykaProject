import type { Candle, TfPosition, TfStopMode, TrendFiboOutput, TrendFiboState } from '@troyka/strategy-engine';
import { closeTfPosition, createTrendFiboState, stepTrendFibo, TF_M30_MS, TF_M5_MS, tfPnl } from '@troyka/strategy-engine';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeByTakeProfit,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  type TradeDTO,
} from '../db/tradeRepository';
import { newsBlackout } from '../marketdata/calendar';
import { CandleStore } from '../marketdata/candleStore';
import type { EngineRunnerConfig } from './runner';

/** Every trade of this strategy is entered on the 5-minute chart. */
const TRADE_TIMEFRAME = '5m';

/** The stop variant the live strategy uses (the backtest compares both; see docs/STRATEGIES.md). */
const STOP_MODE: TfStopMode = 'CANDLE';

interface PendingClose {
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «Trend + Fibo»: same lifecycle as the other rule strategies — one shared signal, one Trade row per account that
 * switched it ON, one target that closes the whole position. Postgres is the source of truth. The engine works on
 * 4-hour candles (trend and its line), 30-minute candles (zones, Fibonacci), 5-minute candles (the signal candle) and
 * the live price.
 *
 * Trade columns reuse (no schema change): movementStartTime = the signal time, high/lowDemand = the entry/stop band,
 * rangePoints = its height, takeProfit1/2/3 = the single target, timeframe = 5m.
 */
export class TrendFiboRunner {
  private state: TrendFiboState = createTrendFiboState();
  private latest: TrendFiboOutput | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private h4Candles: Candle[] = [];
  readonly candleStore = new CandleStore(TF_M30_MS);
  readonly m5Store = new CandleStore(TF_M5_MS);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: TrendFiboOutput) => void,
  ) {}

  setH4Candles(candles: Candle[]) {
    this.h4Candles = candles;
  }

  getH4Candles() {
    return this.h4Candles;
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.takeProfit1 === null) {
      console.error(`[trend-fibo] Open trade ${trade.id} has no target — not restored`);
      return;
    }
    this.openTradeSignalId = trade.signalId;
    const position: TfPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      kind: null,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit1,
      signalTime: trade.movementStartTime,
      confirmationTime: trade.confirmationTime,
      pattern: null,
    };
    this.state = { ...createTrendFiboState(), activePosition: position };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[trend-fibo] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    this.m5Store.applyTick({ time: currentTime, price: currentPrice });
    const result = stepTrendFibo(this.state, {
      currentPrice,
      currentTime,
      m5: this.m5Store.getCandles(),
      m30: this.candleStore.getCandles(),
      h4: this.h4Candles,
      stopMode: STOP_MODE,
      newsBlocked: newsBlackout(currentTime) !== null,
    });

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    try {
      for (const event of result.output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          const stored = await this.persistSignal(event.position, currentTime);
          this.openTradeSignalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          if (!stored || (await countOpenTradesForSignal(this.openTradeSignalId)) === 0) {
            // Nobody has the strategy ON: don't let an unowned position block the next setup.
            result.state = closeTfPosition(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, state: result.state };
            this.openTradeSignalId = null;
          }
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({ signalId: this.openTradeSignalId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[trend-fibo] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  /** False when nobody has the strategy ON for this pair: nothing is written (the scalp fires often). */
  private async persistSignal(position: TfPosition, currentTime: number): Promise<boolean> {
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    if (accountIds.length === 0) return false;
    const buy = position.direction === 'BUY';
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: Math.max(position.entryPrice, position.stopLoss),
      lowDemand: Math.min(position.entryPrice, position.stopLoss),
      rangePoints: Math.abs(position.entryPrice - position.stopLoss),
      upperLevel: buy ? position.takeProfit : position.stopLoss,
      lowerLevel: buy ? position.stopLoss : position.takeProfit,
    };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: TRADE_TIMEFRAME,
        sessionId: session.id,
        direction: position.direction,
        ...range,
        movementStartTime: position.signalTime,
        movementStartPrice: position.entryPrice,
        confirmationTime: position.confirmationTime,
        entryPrice: position.entryPrice,
        stopLoss: position.stopLoss,
        longTerm: {
          dailySpeed: range.rangePoints,
          breakevenStep: Math.abs(position.takeProfit - position.entryPrice),
          takeProfit1: position.takeProfit,
          takeProfit2: position.takeProfit,
          takeProfit3: position.takeProfit,
          stage: 0,
          targetsHit: 0,
        },
      },
      accountIds,
    );
    return true;
  }

  private async flushPendingCloses() {
    while (this.pendingCloses.length > 0) {
      const close = this.pendingCloses[0];
      try {
        if (close.reason === 'TAKE_PROFIT') await closeTradeByTakeProfit(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
        else await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[trend-fibo] Failed to record position close, will retry on next tick:', err);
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

      const pnlPoints = tfPnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeTfPosition(this.state, currentPrice, currentTime).state;
        this.openTradeSignalId = null;
        if (this.latest) {
          this.latest = { ...this.latest, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, events: [], state: this.state };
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
