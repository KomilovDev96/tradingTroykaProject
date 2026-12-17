import { BS_TIMEFRAME_MS, bsPnl, closeBsPosition, createBsState, stepBankSweep, type BsOutput, type BsPosition, type BsState } from '@troyka/strategy-engine';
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

interface PendingClose {
  signalId: string;
  reason: 'STOP_LOSS' | 'TAKE_PROFIT';
  exitPrice: number;
  exitTime: number;
  pnlPoints: number;
}

/**
 * «Bank manipulyatsiyasi» (Bank Sweep, 15m candles, author Shoh ake) — same lifecycle as the other rule strategies: one shared
 * signal, one Trade row per account that switched it ON. Targets TP1/TP2/TP3 at 1:1, 1:2 and 1:3; TP1 moves the stop to the
 * entry, TP2 to TP1, TP3 closes the position. Postgres is the source of truth.
 *
 * Trade columns reuse (no schema change): movementStartTime = the displacement candle, high/lowDemand = the swept swing level and
 * the shadow's extreme, rangePoints = the stop distance, takeProfit1/2/3 = the three targets, stage = 0/1/2 as the stop moves.
 */
export class BankSweepRunner {
  private state: BsState = createBsState();
  private latest: BsOutput | null = null;
  private openTradeSignalId: string | null = null;
  private pendingCloses: PendingClose[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  readonly candleStore = new CandleStore(BS_TIMEFRAME_MS);

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly onUpdate: (output: BsOutput) => void,
  ) {}

  hydrateFromOpenTrade(trade: TradeDTO) {
    if (trade.takeProfit1 === null || trade.takeProfit2 === null || trade.takeProfit3 === null) {
      console.error(`[bank-sweep] Open trade ${trade.id} has no targets — not restored`);
      return;
    }
    this.openTradeSignalId = trade.signalId;
    const buy = trade.direction === 'BUY';
    // The stage is read from where the stop stands: at TP1 or beyond = 2, at the entry or beyond = 1.
    const past = (level: number) => (buy ? trade.stopLoss >= level - 1e-9 : trade.stopLoss <= level + 1e-9);
    const position: BsPosition = {
      signalId: `${trade.movementStartTime}-${trade.direction}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
      takeProfit1: trade.takeProfit1,
      takeProfit2: trade.takeProfit2,
      takeProfit3: trade.takeProfit3,
      stage: past(trade.takeProfit1) ? 2 : past(trade.entryPrice) ? 1 : 0,
      signalTime: trade.movementStartTime,
      confirmationTime: trade.confirmationTime,
      level: trade.highDemand,
      sweepExtreme: trade.lowDemand,
    };
    this.state = { ...createBsState(), activePosition: position, lastSignal: { time: trade.movementStartTime, direction: trade.direction } };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  tick(currentPrice: number, currentTime: number): Promise<void> {
    return this.enqueue(() => this.processTick(currentPrice, currentTime)).catch((err) => {
      console.error('[bank-sweep] Tick processing failed:', err);
    });
  }

  private async processTick(currentPrice: number, currentTime: number) {
    await this.flushPendingCloses();

    this.candleStore.applyTick({ time: currentTime, price: currentPrice });
    const result = stepBankSweep(this.state, { currentPrice, currentTime, candles: this.candleStore.getCandles(), newsBlocked: newsBlackout(currentTime) !== null });

    // Any failed write drops the whole step: the next tick recomputes the same events and retries.
    try {
      for (const event of result.output.events) {
        if (event.type === 'SIGNAL_CONFIRMED') {
          await this.persistSignal(event.position, currentTime);
          this.openTradeSignalId = buildSignalId(this.config.strategy, this.config.symbol, event.position.signalTime, event.position.direction);
          if ((await countOpenTradesForSignal(this.openTradeSignalId)) === 0) {
            // Nobody has the strategy ON: don't let an unowned position block the next setup.
            result.state = closeBsPosition(result.state, currentPrice, currentTime).state;
            result.output = { ...result.output, phase: 'WAITING', signal: 'WAIT', position: null, pnlPoints: null, riskReward: null, state: result.state };
            this.openTradeSignalId = null;
          }
        } else if (event.type === 'STOP_LOSS_MOVED' && this.openTradeSignalId) {
          await moveStopLoss(this.openTradeSignalId, event.stopLoss, event.stage);
        } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && this.openTradeSignalId) {
          this.pendingCloses.push({ signalId: this.openTradeSignalId, reason: event.reason, exitPrice: event.exitPrice, exitTime: event.exitTime, pnlPoints: event.pnlPoints });
          this.openTradeSignalId = null;
        }
      }
    } catch (err) {
      console.error('[bank-sweep] Failed to persist engine events, will retry on next tick:', err);
      return;
    }

    this.state = result.state;
    this.latest = result.output;
    await this.flushPendingCloses();
    this.onUpdate(result.output);
  }

  private async persistSignal(position: BsPosition, currentTime: number) {
    const buy = position.direction === 'BUY';
    const distance = Math.abs(position.entryPrice - position.stopLoss);
    const range = {
      rangeStart: position.signalTime,
      rangeEnd: currentTime,
      highDemand: position.level,
      lowDemand: position.sweepExtreme,
      rangePoints: distance,
      upperLevel: buy ? position.takeProfit3 : position.stopLoss,
      lowerLevel: buy ? position.stopLoss : position.takeProfit3,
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
          dailySpeed: distance,
          breakevenStep: distance,
          takeProfit1: position.takeProfit1,
          takeProfit2: position.takeProfit2,
          takeProfit3: position.takeProfit3,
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
        console.error('[bank-sweep] Failed to record position close, will retry on next tick:', err);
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

      const pnlPoints = bsPnl(position, currentPrice);
      const closed = await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints);
      if (!closed) return null;

      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.state = closeBsPosition(this.state, currentPrice, currentTime).state;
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
