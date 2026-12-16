import type { Candle, ZonaShamOutput, ZonaShamState, ZsPosition, ZsVariant } from '@troyka/strategy-engine';
import { closeZsPosition, createZonaShamState, stepZonaSham, ZS_DAY_MS, ZS_SCALP_MS, zsPnl } from '@troyka/strategy-engine';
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

/** `Trade.timeframe` tells the two variants apart: the candle trade is a 30m one, the zone touch a 5m one. */
const VARIANT_TIMEFRAME: Record<ZsVariant, string> = { DAY: '30m', SCALP: '5m' };
const variantOf = (timeframe: string): ZsVariant => (timeframe === VARIANT_TIMEFRAME.SCALP ? 'SCALP' : 'DAY');

interface PendingClose {
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «Zona + Sham»: same lifecycle as the other rule strategies — one shared signal, one Trade row per account that
 * switched it ON, one target that closes the whole position. Postgres is the source of truth. The engine works on
 * 30-minute candles (zones, candle signal), daily candles (trend) and the live price (zone touch for the scalp).
 *
 * Trade columns reuse (no schema change): movementStartTime = the signal time, high/lowDemand = the zone,
 * rangePoints = its height, takeProfit1/2/3 = the single target, timeframe = 30m (DAY) or 5m (SCALP).
 */
export class ZonaShamRunner {
  private state: ZonaShamState = createZonaShamState();
  private latest: ZonaShamOutput | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private dailyCandles: Candle[] = [];
  readonly candleStore = new CandleStore(ZS_DAY_MS);
  /** 5-minute candles for the scalp that enters on a signal candle. */
  readonly m5Store = new CandleStore(ZS_SCALP_MS);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: ZonaShamOutput) => void,
  ) {}

  setDailyCandles(candles: Candle[]) {
    this.dailyCandles = candles;
  }

  getDailyCandles() {
    return this.dailyCandles;
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.takeProfit1 === null) {
      console.error(`[zona-sham] Open trade ${trade.id} has no target — not restored`);
      return;
    }
    this.openTradeSignalId = trade.signalId;
    const position: ZsPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      variant: variantOf(trade.timeframe),
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit1,
      signalTime: trade.movementStartTime,
      zoneTop: trade.highDemand,
      zoneBottom: trade.lowDemand,
      confirmationTime: trade.confirmationTime,
      pattern: null,
      scope: null,
    };
    this.state = { ...createZonaShamState(), activePosition: position };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[zona-sham] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    this.m5Store.applyTick({ time: currentTime, price: currentPrice });
    const result = stepZonaSham(this.state, {
      currentPrice,
      currentTime,
      m30: this.candleStore.getCandles(),
      m5: this.m5Store.getCandles(),
      daily: this.dailyCandles,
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
            result.state = closeZsPosition(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, state: result.state };
            this.openTradeSignalId = null;
          }
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({ signalId: this.openTradeSignalId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[zona-sham] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  /** False when nobody has the strategy ON for this pair: nothing is written (the scalp fires often). */
  private async persistSignal(position: ZsPosition, currentTime: number): Promise<boolean> {
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    if (accountIds.length === 0) return false;
    const buy = position.direction === 'BUY';
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: position.zoneTop,
      lowDemand: position.zoneBottom,
      rangePoints: position.zoneTop - position.zoneBottom,
      upperLevel: buy ? position.takeProfit : position.stopLoss,
      lowerLevel: buy ? position.stopLoss : position.takeProfit,
    };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: VARIANT_TIMEFRAME[position.variant],
        sessionId: session.id,
        direction: position.direction,
        ...range,
        movementStartTime: position.signalTime,
        movementStartPrice: (position.zoneTop + position.zoneBottom) / 2,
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
        console.error('[zona-sham] Failed to record position close, will retry on next tick:', err);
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

      const pnlPoints = zsPnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeZsPosition(this.state, currentPrice, currentTime).state;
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
