import type { Candle, MmEvent, MmOutput, MmPosition, MmState } from '@troyka/strategy-engine';
import { closeMmPosition, createMmState, MM_H1_MS, MM_TRAIL_STEP, mmPnl, mmStateWith, mmStateWithout, stepMonthMid } from '@troyka/strategy-engine';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeByTakeProfit,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { newsBlackout } from '../marketdata/calendar';
import { CandleStore } from '../marketdata/candleStore';
import type { EngineRunnerConfig } from './runner';

const TRADE_TIMEFRAME = '1h';
/** The month so far, weekends included: the 1-hour candles must reach back to the 1st of the month. */
export const MM_CANDLE_CAPACITY = 1200;
/** How many of them go to the screens (the whole month is not needed to draw the chart). */
const CHART_CANDLES = 300;

interface PendingClose {
  /** DB signalId. */
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «Month Mid» («Месячная середина», author: the Troika team): the same lifecycle as the other rule strategies — one shared signal,
 * one Trade row per account that switched it ON — but several positions may be open at once (like the two Troika strategies),
 * each with its own trailing stop and its own target. Postgres is the source of truth.
 *
 * Trade columns reuse (no schema change): rangeStart / rangeEnd = the month and the analysis day, highDemand / lowDemand = max1 / min1,
 * rangePoints = their difference, upperLevel / lowerLevel = the demand levels, takeProfit1/2/3 = the target (absent when none).
 */
export class MonthMidRunner {
  private state: MmState = createMmState();
  private latest: MmOutput | null = null;
  private lastInput: { currentPrice: number; currentTime: number } | null = null;
  /** Engine signal id → DB signalId of every open position. */
  private openSignals = new Map<string, string>();
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  /** The 1-hour candles of the month so far (the forming one is built from ticks). */
  readonly candleStore = new CandleStore(MM_H1_MS, MM_CANDLE_CAPACITY);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: MmOutput) => void,
  ) {}

  /** Candles for the screens: the tail of the month. */
  chartCandles(): Candle[] {
    return this.candleStore.getCandles().slice(-CHART_CANDLES);
  }

  hydrateFromOpenTrade(trade: TradeDTO) {
    const position: MmPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
      takeProfit: trade.takeProfit1,
      signalTime: trade.movementStartTime,
      confirmationTime: trade.confirmationTime,
      zone: null,
    };
    this.openSignals.set(position.signalId, trade.signalId ?? buildSignalId(trade.strategy, trade.symbol, trade.movementStartTime, trade.direction));
    this.state = mmStateWith(this.state, position);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[month-mid] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    const input = { currentPrice, currentTime, h1: this.candleStore.getCandles(), newsBlocked: newsBlackout(currentTime) !== null, unit: this.config.unit };
    const result = stepMonthMid(this.state, input);
    let state = result.state;
    let output = result.output;

    // Nothing below is kept until every write has succeeded: a failure drops the whole step and the next tick computes the
    // same events again (every write is idempotent per signal and account).
    const opened = new Map<string, string>();
    const unowned: string[] = [];
    const closes: Array<PendingClose & { engineId: string }> = [];
    try {
      for (const event of output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          const stored = await this.persistSignal(event);
          const dbId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          // Nobody has the strategy ON: do not keep an unowned position.
          if (!stored || (await countOpenTradesForSignal(dbId)) === 0) unowned.push(event.signalId);
          else opened.set(event.signalId, dbId);
        } else if (event.type === 'STOP_LOSS_MOVED') {
          const dbId = this.openSignals.get(event.signalId);
          if (dbId) await moveStopLoss(dbId, event.stopLoss);
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL') {
          const dbId = this.openSignals.get(event.signalId);
          if (dbId) closes.push({ engineId: event.signalId, signalId: dbId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
        }
      }
    } catch (err) {
      console.error('[month-mid] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    if (unowned.length > 0) {
      state = mmStateWithout(state, unowned);
      output = { ...output, openPositions: state.positions.length, position: output.position && unowned.includes(output.position.signalId) ? null : output.position };
      if (!output.position) output = { ...output, phase: 'WAITING', signal: 'WAIT', pnlPoints: null };
    }
    for (const [engineId, dbId] of opened) this.openSignals.set(engineId, dbId);
    for (const { engineId, ...close } of closes) {
      this.pendingCloses.push(close);
      this.openSignals.delete(engineId);
    }

    this.state = { ...state };
    this.lastInput = { currentPrice, currentTime };
    this.latest = { ...output, state };
    await this.flushPendingCloses();
    this.onUpdate(this.latest);
  }

  /** False when nobody has the strategy ON for this pair: nothing is written. */
  private async persistSignal(event: Extract<MmEvent, { type: 'SIGNAL_CONFIRMED' }>): Promise<boolean> {
    const accountIds = await listRecipientIds(this.config.strategy, this.config.symbol);
    if (accountIds.length === 0) return false;
    const { position, levels } = event;
    const range = {
      rangeStart: levels.monthStart,
      rangeEnd: levels.analysisEnd,
      highDemand: levels.max1,
      lowDemand: levels.min1,
      rangePoints: levels.range,
      upperLevel: levels.upper,
      lowerLevel: levels.lower,
    };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const tp = position.takeProfit;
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
        movementStartPrice: position.initialStopLoss,
        confirmationTime: position.confirmationTime,
        entryPrice: position.entryPrice,
        stopLoss: position.stopLoss,
        ...(tp !== null
          ? { longTerm: { dailySpeed: levels.range, breakevenStep: MM_TRAIL_STEP * (this.config.unit ?? 1), takeProfit1: tp, takeProfit2: tp, takeProfit3: tp, stage: 0, targetsHit: 0 } }
          : {}),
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
        console.error('[month-mid] Failed to record position close, will retry on next tick:', err);
        return;
      }
      this.pendingCloses.shift();
    }
  }

  /** «Закрыть позицию» for one account: all of its positions, or only `onlySignalId`; a position nobody holds is released. */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number, onlySignalId?: string) {
    return this.enqueue(async () => {
      let pnlPoints = 0;
      let closedAny = false;
      const released: string[] = [];
      for (const position of this.state.positions) {
        const dbId = this.openSignals.get(position.signalId);
        if (!dbId || (onlySignalId && dbId !== onlySignalId)) continue;
        const pnl = mmPnl(position, currentPrice);
        if (!(await closeTradeManually(dbId, accountId, currentPrice, currentTime, pnl))) continue;
        closedAny = true;
        pnlPoints += pnl;
        if ((await countOpenTradesForSignal(dbId)) === 0) released.push(position.signalId);
      }
      if (!closedAny) return null;

      for (const id of released) {
        this.state = closeMmPosition(this.state, id, currentPrice, currentTime).state;
        this.openSignals.delete(id);
      }
      if (released.length > 0 && this.latest) {
        const rest = this.state.positions;
        const primary = rest.reduce<MmPosition | null>((best, p) => (best === null || p.confirmationTime >= best.confirmationTime ? p : best), null);
        this.latest = {
          ...this.latest,
          events: [],
          openPositions: rest.length,
          position: primary,
          phase: primary ? (primary.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
          signal: primary ? primary.direction : 'WAIT',
          pnlPoints: primary && this.lastInput ? mmPnl(primary, this.lastInput.currentPrice) : null,
          state: this.state,
        };
        this.onUpdate(this.latest);
      }
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  getLatest() {
    return this.latest;
  }
}
