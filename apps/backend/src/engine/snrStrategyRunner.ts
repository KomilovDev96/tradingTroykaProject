import {
  closeSfPosition,
  createSfState,
  sfPnl,
  SF_H1_MS,
  SF_H4_MS,
  stepSnrStrategy,
  type Candle,
  type SfOutput,
  type SfPosition,
  type SfState,
} from '@troyka/strategy-engine';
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
import type { RemoteCandle } from '../marketdata/derivClient';
import type { EngineRunnerConfig } from './runner';

interface PendingClose {
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «SnR Strategy» (GAP SNR levels, 4-hour and 1-hour storyline, entry on the first return) — same lifecycle as the other
 * rule strategies: one shared signal, one Trade row per account that switched it ON.
 *
 * Trade columns reuse (no schema change): movementStartTime = the candle that made the level, movementStartPrice = the level,
 * high/lowDemand = the level and its limit, dailySpeed = the risk, takeProfit1/2/3 = the single target.
 */
export class SnrStrategyRunner {
  private state: SfState = createSfState();
  private latest: SfOutput | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  /** 1-hour candles: the levels, the entries and the chart. */
  readonly candleStore = new CandleStore(SF_H1_MS);
  readonly h4Store = new CandleStore(SF_H4_MS);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: SfOutput) => void,
  ) {}

  setH4Candles(history: RemoteCandle[] | Candle[]) {
    this.h4Store.seedFromHistory(history as RemoteCandle[]);
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    this.openTradeSignalId = trade.signalId;
    const buy = trade.direction === 'BUY';
    const position: SfPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      direction: trade.direction,
      kind: 'GAP',
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit1!,
      level: trade.movementStartPrice,
      limit: buy ? trade.lowDemand : trade.highDemand,
      signalTime: trade.movementStartTime,
      confirmationTime: trade.confirmationTime,
    };
    this.state = { ...this.state, activePosition: position };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[snr-strategy] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    this.h4Store.applyTick({ time: currentTime, price: currentPrice });
    const result = stepSnrStrategy(this.state, {
      currentPrice,
      currentTime,
      h1: this.candleStore.getCandles(),
      h4: this.h4Store.getCandles(),
      newsBlocked: newsBlackout(currentTime) !== null,
    });

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    try {
      for (const event of result.output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          await this.persistSignal(event.position, currentTime);
          this.openTradeSignalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          if ((await countOpenTradesForSignal(this.openTradeSignalId)) === 0) {
            // Nobody has the strategy ON: don't let an unowned position block the next setup.
            result.state = closeSfPosition(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, state: result.state };
            this.openTradeSignalId = null;
          }
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({ signalId: this.openTradeSignalId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[snr-strategy] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  private async persistSignal(position: SfPosition, currentTime: number) {
    const high = Math.max(position.level, position.limit);
    const low = Math.min(position.level, position.limit);
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: high,
      lowDemand: low,
      rangePoints: high - low,
      upperLevel: high,
      lowerLevel: low,
    };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    const risk = Math.abs(position.entryPrice - position.stopLoss);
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
          dailySpeed: risk,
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
  }

  private async flushPendingCloses() {
    while (this.pendingCloses.length > 0) {
      const close = this.pendingCloses[0];
      try {
        if (close.reason === 'TAKE_PROFIT') await closeTradeByTakeProfit(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
        else await closeTradeByStopLoss(close.signalId, close.exitPrice, close.exitTime, close.pnlPoints);
      } catch (err) {
        console.error('[snr-strategy] Failed to record position close, will retry on next tick:', err);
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

      const pnlPoints = sfPnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeSfPosition(this.state, currentPrice, currentTime).state;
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
