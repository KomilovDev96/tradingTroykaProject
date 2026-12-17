import {
  analyzeZt,
  closeZtPosition,
  computeSpeedometer,
  createZtState,
  stepZonaTroyka,
  ZT_H1_MS,
  ZT_H4_MS,
  ZT_M5_MS,
  ztPnl,
  type Candle,
  type ZtOutput,
  type ZtPosition,
  type ZtState,
  type ZtTimeframe,
} from '@troyka/strategy-engine';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeManually,
  countOpenTradesForSignal,
  countTradesForSignal,
  createTradesForSignal,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { newsBlackout } from '../marketdata/calendar';
import { CandleStore } from '../marketdata/candleStore';
import type { EngineRunnerConfig } from './runner';

/** 4-hour candles kept: the zones are built from the last ~600 of them. */
export const ZT_H4_CAPACITY = 700;

interface PendingClose {
  signalId: string;
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/** A 1-hour Troika and a 5-minute one can start at the same minute: the database id of the hourly one is shifted by one millisecond. */
const dbStart = (timeframe: ZtTimeframe, signalTime: number) => signalTime + (timeframe === 'H1' ? 1 : 0);

/**
 * «Zona + Troyka» (5-minute and 1-hour Troikas inside the 4-hour zones, with the 4-hour trend) — same lifecycle as the other
 * strategies: one shared signal per Troika, one Trade row per account that switched it ON. Several positions can be open at once.
 * There is no take profit: a position is closed by its stop, which follows the steps of the Troika rules. Postgres is the source of truth.
 *
 * Trade columns reuse (no schema change): movementStartTime = the first candle of the Troika (+1 ms for the hourly one),
 * high/lowDemand = the zone's top and bottom, breakevenStep = the step, dailySpeed = the 8-day range, takeProfit1/2/3 = the prices of
 * steps 1, 2 and 3 (marks only: nothing closes there), stage = the step reached.
 */
export class ZonaTroykaRunner {
  private state: ZtState = createZtState();
  private latest: ZtOutput | null = null;
  private lastPrice: number | null = null;
  /** Engine signal id → DB signalId of every open position. */
  private openSignals = new Map<string, string>();
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private dailyCandles: Candle[] = [];
  readonly candleStore = new CandleStore(ZT_M5_MS);
  readonly h1Store = new CandleStore(ZT_H1_MS);
  readonly h4Store = new CandleStore(ZT_H4_MS, ZT_H4_CAPACITY);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: ZtOutput) => void,
  ) {}

  /** Daily candles for the step size (the average range of the last 8 completed days). */
  setDailyCandles(candles: Candle[]) {
    this.dailyCandles = candles;
  }

  getDailyCandles(): Candle[] {
    return this.dailyCandles;
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.dailySpeed === null || trade.breakevenStep === null) {
      console.error(`[zona-troyka] Open trade ${trade.id} has no step — not restored`);
      return;
    }
    const timeframe: ZtTimeframe = trade.timeframe === '1h' ? 'H1' : 'M5';
    const signalTime = trade.movementStartTime - (timeframe === 'H1' ? 1 : 0);
    const position: ZtPosition = {
      signalId: `${timeframe}-${signalTime}-${trade.direction}`,
      timeframe,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
      stage: trade.stage,
      step: trade.breakevenStep,
      dailySpeed: trade.dailySpeed,
      signalTime,
      confirmationTime: trade.confirmationTime,
      zoneTop: trade.highDemand,
      zoneBottom: trade.lowDemand,
    };
    if (this.state.positions.some((p) => p.signalId === position.signalId)) return;
    this.openSignals.set(position.signalId, trade.signalId);
    this.state = { ...this.state, positions: [...this.state.positions, position] };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[zona-troyka] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    this.h1Store.applyTick({ time: currentTime, price: currentPrice });
    this.h4Store.applyTick({ time: currentTime, price: currentPrice });
    const speed = computeSpeedometer(this.dailyCandles, currentTime);
    const result = stepZonaTroyka(this.state, {
      currentPrice,
      currentTime,
      m5: this.candleStore.getCandles(),
      h1: this.h1Store.getCandles(),
      h4: this.h4Store.getCandles(),
      dailySpeed: speed?.dailySpeed ?? null,
      newsBlocked: newsBlackout(currentTime) !== null,
      unit: this.config.unit,
    });
    let state = result.state;
    let output = result.output;

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    const opened = new Map<string, string>();
    const unowned: string[] = [];
    const closes: Array<PendingClose & { engineId: string }> = [];
    const dbIdOf = (engineId: string) => opened.get(engineId) ?? this.openSignals.get(engineId);
    try {
      for (const event of output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          const p = event.position;
          const dbId = buildSignalId(this.config.strategy, this.config.symbol, dbStart(p.timeframe, p.signalTime), p.direction);
          // A Troika that was already traded (and closed) before a restart is not opened twice.
          if ((await countTradesForSignal(dbId)) > 0 && !this.openSignals.has(event.signalId)) {
            unowned.push(event.signalId);
            continue;
          }
          await this.persistSignal(p, currentTime);
          // Nobody received it (everyone paused): don't keep an unowned position.
          if ((await countOpenTradesForSignal(dbId)) === 0) unowned.push(event.signalId);
          else opened.set(event.signalId, dbId);
        } else if (event.type === 'STOP_LOSS_MOVED') {
          const dbId = dbIdOf(event.signalId);
          if (dbId) await moveStopLoss(dbId, event.stopLoss, event.stage);
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL') {
          const dbId = dbIdOf(event.signalId);
          if (dbId) closes.push({ engineId: event.signalId, signalId: dbId, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
        }
      }
    } catch (err) {
      console.error('[zona-troyka] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    if (unowned.length > 0) {
      state = { ...state, positions: state.positions.filter((p) => !unowned.includes(p.signalId)) };
      output = { ...output, positions: state.positions, state, pnlPoints: state.positions.length > 0 ? state.positions.reduce((sum, p) => sum + ztPnl(p, currentPrice), 0) : null };
    }
    for (const [engineId, dbId] of opened) {
      if (state.positions.some((p) => p.signalId === engineId)) this.openSignals.set(engineId, dbId);
    }
    for (const { engineId, ...close } of closes) {
      this.pendingCloses.push(close);
      this.openSignals.delete(engineId);
    }

    this.state = state;
    this.lastPrice = currentPrice;
    this.latest = output;
    await this.flushPendingCloses();
    this.onUpdate(output);
  }

  private async persistSignal(position: ZtPosition, currentTime: number) {
    const sign = position.direction === 'BUY' ? 1 : -1;
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: position.zoneTop,
      lowDemand: position.zoneBottom,
      rangePoints: position.step,
      upperLevel: position.zoneTop,
      lowerLevel: position.zoneBottom,
    };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: position.timeframe === 'H1' ? '1h' : '5m',
        sessionId: session.id,
        direction: position.direction,
        ...range,
        movementStartTime: dbStart(position.timeframe, position.signalTime),
        movementStartPrice: position.entryPrice,
        confirmationTime: position.confirmationTime,
        entryPrice: position.entryPrice,
        stopLoss: position.stopLoss,
        longTerm: {
          dailySpeed: position.dailySpeed,
          breakevenStep: position.step,
          takeProfit1: position.entryPrice + sign * position.step,
          takeProfit2: position.entryPrice + sign * 2 * position.step,
          takeProfit3: position.entryPrice + sign * 3 * position.step,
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
        console.error('[zona-troyka] Failed to record position close, will retry on next tick:', err);
        return;
      }
      this.pendingCloses.shift();
    }
  }

  /** «Закрыть позицию» for one account: its open Troikas (one by DB signal id, or all) at the current price. */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number, onlySignalId?: string) {
    return this.enqueue(async () => {
      let pnlPoints = 0;
      let closedAny = false;
      const released: string[] = [];
      for (const position of this.state.positions) {
        const dbId = this.openSignals.get(position.signalId);
        if (!dbId || (onlySignalId && dbId !== onlySignalId)) continue;
        const pnl = ztPnl(position, currentPrice);
        if (!(await closeTradeManually(dbId, accountId, currentPrice, currentTime, pnl))) continue;
        closedAny = true;
        pnlPoints += pnl;
        if ((await countOpenTradesForSignal(dbId)) === 0) released.push(position.signalId);
      }
      if (!closedAny) return null;

      for (const id of released) {
        this.state = closeZtPosition(this.state, id, currentPrice, currentTime).state;
        this.openSignals.delete(id);
      }
      if (released.length > 0 && this.latest) {
        this.latest = {
          ...this.latest,
          positions: this.state.positions,
          pnlPoints: this.state.positions.length > 0 ? this.state.positions.reduce((sum, p) => sum + ztPnl(p, currentPrice), 0) : null,
          events: [],
          state: this.state,
          analysis: analyzeZt({ currentPrice, currentTime, m5: this.candleStore.getCandles(), h1: this.h1Store.getCandles(), h4: this.h4Store.getCandles() }),
        };
        this.onUpdate(this.latest);
      }
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  getLatest() {
    return this.latest;
  }

  getLastPrice() {
    return this.lastPrice;
  }
}
