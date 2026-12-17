/**
 * «TR Trend Fibo» as a strategy (author: the anonymous one) — the entries and exits of the TradingView indicator of the same name,
 * on 15-minute candles. Pure like the other engines: no I/O, no clocks; the caller carries TrfState between ticks.
 *  1. Trend lines and breakouts exactly as in the indicator (`trTrendFibo`): a close above the falling line through two lower highs is
 *     a BUY, a close below the rising line through two higher lows is a SELL;
 *  2. entry right after that candle closes. Stop = Fibo 0 (the lowest low / highest high of the recent swing, or 1.5 ATR if that
 *     is on the wrong side); targets at 1.618, 2.618 and 4.236 of the stop-to-entry distance, counted from the stop;
 *  3. the position is managed like «Bank manipulyatsiyasi»: TP1 moves the stop to the entry, TP2 moves it to TP1, TP3 closes it.
 * One position at a time. SELL is the exact mirror.
 */
import type { Candle } from './types';
import { trTrendFibo, type TrTrade } from './trFibo';

export const TRF_TIMEFRAME_MS = 15 * 60 * 1000;
/** The order is filled a moment after the candle closes; a signal older than this is not entered. */
const FRESH_MS = 60_000;
/** Candles needed before the first signal can exist (two swing windows and some history). */
export const TRF_MIN_CANDLES = 40;
/** The indicator is run over this many of the newest closed candles. */
const WINDOW = 500;

export type TrfDirection = 'BUY' | 'SELL';

export interface TrfPosition {
  signalId: string;
  direction: TrfDirection;
  entryPrice: number;
  stopLoss: number;
  initialStopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  /** 0 = stop at the start, 1 = TP1 reached (stop at the entry), 2 = TP2 reached (stop at TP1). */
  stage: 0 | 1 | 2;
  /** Open time of the breakout candle. */
  signalTime: number;
  confirmationTime: number;
  /** Fibo 0.618 of the signal (display only). */
  fibo618: number;
  /** The close of the breakout candle (the indicator's «entry», Fibo 1). */
  signalPrice: number;
}

export interface TrfState {
  activePosition: TrfPosition | null;
  lastClosedCandleTime: number | null;
  /** The last breakout seen (open time of its candle). */
  lastSignalTime: number | null;
}

export type TrfPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface TrfAnalysis {
  /** Where the live falling / rising trend line stands now (null when there is none). */
  bearLine: number | null;
  bullLine: number | null;
  /** The newest breakout of the indicator (it may be old). */
  lastMark: { direction: TrfDirection; time: number; price: number } | null;
}

export type TrfEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: TrfPosition }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; stopLoss: number; stage: 1 | 2 }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: TrfDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface TrfInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute candles, ascending, open times aligned to the quarter hour (the last one may still be forming). */
  candles: Candle[];
  paused?: boolean;
  /** Important news is due or just out: no new entry. */
  newsBlocked?: boolean;
}

export interface TrfOutput {
  currentPrice: number;
  phase: TrfPhase;
  signal: 'WAIT' | TrfDirection;
  newsBlocked: boolean;
  analysis: TrfAnalysis;
  position: TrfPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: TrfEvent[];
  state: TrfState;
}

export function createTrfState(): TrfState {
  return { activePosition: null, lastClosedCandleTime: null, lastSignalTime: null };
}

/* ---------- detection ---------- */

export interface TrfSetup {
  direction: TrfDirection;
  /** Open time of the breakout candle. */
  candleTime: number;
  trade: TrTrade;
}

/** The entry the newest closed candle gives, if any. */
export function detectTrfSetup(closed: Candle[]): TrfSetup | null {
  if (closed.length < TRF_MIN_CANDLES) return null;
  const window = closed.slice(-WINDOW);
  const result = trTrendFibo(window);
  const trade = result.trade;
  if (!trade || trade.index !== window.length - 1) return null;
  return { direction: trade.direction, candleTime: trade.time, trade };
}

/** What the screens show: the live trend lines and the last mark. */
export function analyzeTrf(candles: Candle[], currentTime: number): TrfAnalysis {
  const closed = candles.filter((c) => c.time + TRF_TIMEFRAME_MS <= currentTime).slice(-WINDOW);
  if (closed.length < TRF_MIN_CANDLES) return { bearLine: null, bullLine: null, lastMark: null };
  const result = trTrendFibo(closed);
  const at = closed.length - 1;
  const last = result.signals.at(-1) ?? null;
  return {
    bearLine: result.bearLine ? result.bearLine.price + result.bearLine.slope * (at - result.bearLine.index) : null,
    bullLine: result.bullLine ? result.bullLine.price + result.bullLine.slope * (at - result.bullLine.index) : null,
    lastMark: last ? { direction: last.direction, time: last.time, price: last.price } : null,
  };
}

/* ---------- position ---------- */

export const trfPnl = (position: Pick<TrfPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: TrfPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): TrfEvent {
  return {
    type: 'POSITION_CLOSED',
    signalId: position.signalId,
    reason,
    direction: position.direction,
    entryPrice: position.entryPrice,
    stopLoss: position.stopLoss,
    exitPrice: price,
    exitTime: time,
    pnlPoints: trfPnl(position, price),
  };
}

/** The position for an entry at `price`: the indicator's stop and targets. Null when the price already left the stop-to-TP1 corridor. */
export function buildTrfPosition(setup: TrfSetup, price: number, time: number): TrfPosition | null {
  const t = setup.trade;
  const buy = setup.direction === 'BUY';
  const inside = buy ? price > t.stop && price < t.tp1 : price < t.stop && price > t.tp1;
  if (!inside || !(Math.abs(price - t.stop) > 0)) return null;
  return {
    signalId: `${setup.candleTime}-${setup.direction}`,
    direction: setup.direction,
    entryPrice: price,
    stopLoss: t.stop,
    initialStopLoss: t.stop,
    takeProfit1: t.tp1,
    takeProfit2: t.tp2,
    takeProfit3: t.tp3,
    stage: 0,
    signalTime: setup.candleTime,
    confirmationTime: time,
    fibo618: t.fibo618,
    signalPrice: t.entry,
  };
}

export function stepTrFibo(state: TrfState, input: TrfInput): { state: TrfState; output: TrfOutput } {
  const { currentPrice, currentTime, candles } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const events: TrfEvent[] = [];
  let { activePosition, lastClosedCandleTime, lastSignalTime } = state;
  let closedThisTick = false;

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    const beyond = (level: number) => (buy ? currentPrice >= level : currentPrice <= level);
    const stopped = buy ? currentPrice <= activePosition.stopLoss : currentPrice >= activePosition.stopLoss;
    if (stopped) {
      events.push(closedEvent(activePosition, 'STOP_LOSS', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    } else if (beyond(activePosition.takeProfit3)) {
      events.push(closedEvent(activePosition, 'TAKE_PROFIT', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    } else if (activePosition.stage < 2 && beyond(activePosition.takeProfit2)) {
      activePosition = { ...activePosition, stage: 2, stopLoss: activePosition.takeProfit1 };
      events.push({ type: 'STOP_LOSS_MOVED', signalId: activePosition.signalId, stopLoss: activePosition.stopLoss, stage: 2 });
    } else if (activePosition.stage < 1 && beyond(activePosition.takeProfit1)) {
      activePosition = { ...activePosition, stage: 1, stopLoss: activePosition.entryPrice };
      events.push({ type: 'STOP_LOSS_MOVED', signalId: activePosition.signalId, stopLoss: activePosition.stopLoss, stage: 1 });
    }
  }

  const closed = candles.filter((c) => c.time + TRF_TIMEFRAME_MS <= currentTime);
  const newest = closed.at(-1)?.time ?? null;
  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const fresh = lastClosedCandleTime !== null && newest !== null && newest > lastClosedCandleTime;
  if (newest !== null) lastClosedCandleTime = newest;
  if (fresh && !activePosition && !closedThisTick && !input.paused && !newsBlocked && currentTime - (newest! + TRF_TIMEFRAME_MS) < FRESH_MS) {
    const setup = detectTrfSetup(closed);
    if (setup && setup.candleTime !== lastSignalTime) {
      // The signal is spent whether or not it could be entered (the indicator draws it once).
      lastSignalTime = setup.candleTime;
      const position = buildTrfPosition(setup, currentPrice, currentTime);
      if (position) {
        activePosition = position;
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: position.signalId, position });
      }
    }
  }

  const nextState: TrfState = { activePosition, lastClosedCandleTime, lastSignalTime };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.initialStopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis: analyzeTrf(candles, currentTime),
      position: activePosition,
      pnlPoints: activePosition ? trfPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit3 - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeTrfPosition(state: TrfState, currentPrice: number, currentTime: number): { state: TrfState; event: TrfEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
