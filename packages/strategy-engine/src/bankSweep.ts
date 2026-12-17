/**
 * «Bank manipulyatsiyasi» (Bank Sweep, author Shoh ake) — a liquidity sweep with a displacement candle, on 15-minute candles.
 * Pure like the other engines: no I/O, no clocks; the caller carries BsState between ticks. A port of the TradingView
 * indicator «Shoh Ake Bank Strategy v1 Pro» (the ATR stop mode):
 *  1. swing high / low = a pivot of the last 7 candles on each side (known 7 candles later); the newest ones are «the liquidity»;
 *  2. sweep: a candle's shadow goes beyond the swing level but the candle CLOSES back inside (a false break);
 *  3. displacement: a strong candle the other way — body above the average body of the last 10, closing beyond the
 *     previous candle's extreme. It may be the sweep candle itself or come within 3 candles after the sweep candle;
 *  4. entry on the close of that candle. Stop = 1.5 × ATR(14); targets at 1:1, 1:2 and 1:3 of the stop distance;
 *  5. repeats: at least 6 candles between signals, and never two signals in the same direction in a row.
 * The indicator advises closing half at TP1 and moving the stop to breakeven; the app keeps one position, so TP1 moves the stop to
 * the entry, TP2 moves it to TP1, and TP3 closes the whole position.
 * The indicator's optional filters (EMA 200, «fixed pips» stop, «swing extremum» stop) are not used.
 * SELL is the exact mirror.
 */
import type { Candle } from './types';

export const BS_TIMEFRAME_MS = 15 * 60 * 1000;
export const BS_SWING_LENGTH = 7;
export const BS_ATR_PERIOD = 14;
export const BS_ATR_MULT = 1.5;
export const BS_TP_RATIOS = [1, 2, 3] as const;
/** A sweep keeps working for this many candles after the sweep candle (the indicator's «bars since sweep ≤ 3»). */
export const BS_SWEEP_MEMORY = 3;
/** Signals are at least this many candles apart. */
export const BS_SIGNAL_GAP = 5;
const AVG_BODY_PERIOD = 10;
/** The order is filled a moment after the candle closes; a signal older than this is not entered. */
const FRESH_MS = 60_000;
/** Candles needed before the first signal can exist (two swing windows and the average). */
export const BS_MIN_CANDLES = BS_SWING_LENGTH * 2 + 3;

export type BsDirection = 'BUY' | 'SELL';

export interface BsSweep {
  /** BUY: the low was swept. SELL: the high was swept. */
  direction: BsDirection;
  /** Open time of the sweep candle. */
  time: number;
  /** The swing level that was swept. */
  level: number;
  /** The extreme of the sweep candle's shadow. */
  extreme: number;
}

export interface BsSwing {
  time: number;
  price: number;
}

export interface BsPosition {
  signalId: string;
  direction: BsDirection;
  entryPrice: number;
  stopLoss: number;
  initialStopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  /** 0 = stop at the start, 1 = TP1 reached (stop at the entry), 2 = TP2 reached (stop at TP1). */
  stage: 0 | 1 | 2;
  /** Open time of the displacement candle. */
  signalTime: number;
  confirmationTime: number;
  /** The swept swing level and the shadow's extreme (unknown after a restart: then the entry stands in for them). */
  level: number;
  sweepExtreme: number;
}

export interface BsState {
  activePosition: BsPosition | null;
  lastClosedCandleTime: number | null;
  /** The last signal: for the gap and the «not twice in a row» rules. Time = open time of its candle. */
  lastSignal: { time: number; direction: BsDirection } | null;
}

export type BsPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

/** How close an entry is: [a swing level exists, it was swept at most 3 candles ago, a displacement candle has closed]. */
export interface BsWatch {
  direction: BsDirection | null;
  done: [boolean, boolean, boolean];
}

export interface BsAnalysis {
  swingHigh: BsSwing | null;
  swingLow: BsSwing | null;
  atr: number | null;
  /** The newest sweep that is still alive (within 3 candles). */
  sweep: BsSweep | null;
  watch: BsWatch;
}

export type BsEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: BsPosition }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; stopLoss: number; stage: 1 | 2 }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: BsDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface BsInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute candles, ascending, open times aligned to the quarter hour (the last one may still be forming). */
  candles: Candle[];
  paused?: boolean;
  /** Important news is due or just out: no new entry. */
  newsBlocked?: boolean;
}

export interface BsOutput {
  currentPrice: number;
  phase: BsPhase;
  signal: 'WAIT' | BsDirection;
  newsBlocked: boolean;
  analysis: BsAnalysis;
  position: BsPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: BsEvent[];
  state: BsState;
}

export function createBsState(): BsState {
  return { activePosition: null, lastClosedCandleTime: null, lastSignal: null };
}

/* ---------- building blocks ---------- */

/** Average true range over the last `period` candles (a plain mean). */
export function bsAtr(candles: Candle[], period = BS_ATR_PERIOD): number {
  const from = Math.max(1, candles.length - period);
  let sum = 0;
  for (let i = from; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return candles.length > from ? sum / (candles.length - from) : 0;
}

/** What the newest swings were while each candle was forming (a pivot is known `BS_SWING_LENGTH` candles after it). */
interface Scan {
  swingHigh: Array<BsSwing | null>;
  swingLow: Array<BsSwing | null>;
  sweepLow: boolean[];
  sweepHigh: boolean[];
}

function scan(candles: Candle[]): Scan {
  const n = candles.length;
  const L = BS_SWING_LENGTH;
  const swingHigh: Array<BsSwing | null> = new Array(n).fill(null);
  const swingLow: Array<BsSwing | null> = new Array(n).fill(null);
  const sweepLow: boolean[] = new Array(n).fill(false);
  const sweepHigh: boolean[] = new Array(n).fill(false);
  let high: BsSwing | null = null;
  let low: BsSwing | null = null;
  for (let i = 0; i < n; i++) {
    const p = i - L;
    if (p >= L) {
      let isHigh = true;
      let isLow = true;
      for (let m = 1; m <= L && (isHigh || isLow); m++) {
        if (!(candles[p].high > candles[p - m].high && candles[p].high >= candles[p + m].high)) isHigh = false;
        if (!(candles[p].low < candles[p - m].low && candles[p].low <= candles[p + m].low)) isLow = false;
      }
      if (isHigh) high = { time: candles[p].time, price: candles[p].high };
      if (isLow) low = { time: candles[p].time, price: candles[p].low };
    }
    swingHigh[i] = high;
    swingLow[i] = low;
    sweepHigh[i] = !!high && candles[i].high > high.price && candles[i].close < high.price;
    sweepLow[i] = !!low && candles[i].low < low.price && candles[i].close > low.price;
  }
  return { swingHigh, swingLow, sweepLow, sweepHigh };
}

/** Is candle `i` a displacement candle (strong, closing beyond the previous candle's extreme)? */
function displacement(candles: Candle[], i: number, direction: BsDirection): boolean {
  if (i < 1) return false;
  const from = Math.max(0, i - AVG_BODY_PERIOD + 1);
  let sum = 0;
  for (let k = from; k <= i; k++) sum += Math.abs(candles[k].close - candles[k].open);
  const average = sum / (i - from + 1);
  const c = candles[i];
  const body = Math.abs(c.close - c.open);
  return direction === 'BUY' ? c.close > c.open && body > average && c.close > candles[i - 1].high : c.close < c.open && body > average && c.close < candles[i - 1].low;
}

/** The sweep (of the side that gives `direction`) within the last 3 candles before `i` (or at `i`), newer than `lastSignalTime` if given. */
function liveSweep(candles: Candle[], s: Scan, i: number, direction: BsDirection, lastSignalTime: number | null): BsSweep | null {
  const flags = direction === 'BUY' ? s.sweepLow : s.sweepHigh;
  for (let j = i; j >= Math.max(0, i - BS_SWEEP_MEMORY); j--) {
    if (!flags[j]) continue;
    // A sweep that already gave a signal in this direction is used up.
    if (lastSignalTime !== null && candles[j].time <= lastSignalTime) return null;
    const swing = direction === 'BUY' ? s.swingLow[j] : s.swingHigh[j];
    if (!swing) return null;
    return { direction, time: candles[j].time, level: swing.price, extreme: direction === 'BUY' ? candles[j].low : candles[j].high };
  }
  return null;
}

export interface BsSetup {
  direction: BsDirection;
  /** Open time of the displacement candle. */
  candleTime: number;
  sweep: BsSweep;
}

/** The entry the newest closed candle gives, if any. `lastSignal` carries the repeat rules. */
export function detectBsSetup(closed: Candle[], lastSignal: BsState['lastSignal']): BsSetup | null {
  const i = closed.length - 1;
  if (i < BS_MIN_CANDLES) return null;
  const s = scan(closed);
  for (const direction of ['BUY', 'SELL'] as const) {
    if (lastSignal && lastSignal.direction === direction) continue;
    if (lastSignal && closed[i].time - lastSignal.time <= BS_SIGNAL_GAP * BS_TIMEFRAME_MS) continue;
    const sweep = liveSweep(closed, s, i, direction, null);
    if (sweep && displacement(closed, i, direction)) return { direction, candleTime: closed[i].time, sweep };
  }
  return null;
}

/** What the screens show: the live swing levels, the live sweep and how close the entry is. */
export function analyzeBs(candles: Candle[], currentTime: number, lastSignal: BsState['lastSignal']): BsAnalysis {
  const closed = candles.filter((c) => c.time + BS_TIMEFRAME_MS <= currentTime);
  const empty: BsAnalysis = { swingHigh: null, swingLow: null, atr: null, sweep: null, watch: { direction: null, done: [false, false, false] } };
  if (closed.length < BS_MIN_CANDLES) return empty;
  const s = scan(closed);
  const i = closed.length - 1;
  const swingHigh = s.swingHigh[i];
  const swingLow = s.swingLow[i];
  // Never two signals in the same direction in a row: that side is not watched until the other one has fired.
  const buy = lastSignal?.direction === 'BUY' ? null : liveSweep(closed, s, i, 'BUY', null);
  const sell = lastSignal?.direction === 'SELL' ? null : liveSweep(closed, s, i, 'SELL', null);
  // The newer sweep is the one being watched.
  const sweep = buy && sell ? (buy.time >= sell.time ? buy : sell) : (buy ?? sell);
  const direction = sweep?.direction ?? null;
  return {
    swingHigh,
    swingLow,
    atr: bsAtr(closed),
    sweep,
    watch: { direction, done: [!!(swingHigh && swingLow), !!sweep, !!sweep && displacement(closed, i, sweep.direction)] },
  };
}

/* ---------- position ---------- */

export const bsPnl = (position: Pick<BsPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: BsPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): BsEvent {
  return {
    type: 'POSITION_CLOSED',
    signalId: position.signalId,
    reason,
    direction: position.direction,
    entryPrice: position.entryPrice,
    stopLoss: position.stopLoss,
    exitPrice: price,
    exitTime: time,
    pnlPoints: bsPnl(position, price),
  };
}

/** The position for an entry at `price`: stop 1.5 ATR away, targets 1, 2 and 3 stop distances away. */
export function buildBsPosition(setup: BsSetup, price: number, atr: number, time: number): BsPosition | null {
  const distance = atr * BS_ATR_MULT;
  if (!(distance > 0)) return null;
  const sign = setup.direction === 'BUY' ? 1 : -1;
  const [r1, r2, r3] = BS_TP_RATIOS;
  const stop = price - sign * distance;
  return {
    signalId: `${setup.candleTime}-${setup.direction}`,
    direction: setup.direction,
    entryPrice: price,
    stopLoss: stop,
    initialStopLoss: stop,
    takeProfit1: price + sign * distance * r1,
    takeProfit2: price + sign * distance * r2,
    takeProfit3: price + sign * distance * r3,
    stage: 0,
    signalTime: setup.candleTime,
    confirmationTime: time,
    level: setup.sweep.level,
    sweepExtreme: setup.sweep.extreme,
  };
}

export function stepBankSweep(state: BsState, input: BsInput): { state: BsState; output: BsOutput } {
  const { currentPrice, currentTime, candles } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const events: BsEvent[] = [];
  let { activePosition, lastClosedCandleTime, lastSignal } = state;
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

  const closed = candles.filter((c) => c.time + BS_TIMEFRAME_MS <= currentTime);
  const newest = closed.at(-1)?.time ?? null;
  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const fresh = lastClosedCandleTime !== null && newest !== null && newest > lastClosedCandleTime;
  if (newest !== null) lastClosedCandleTime = newest;
  if (fresh && !activePosition && !closedThisTick && !input.paused && !newsBlocked && currentTime - (newest! + BS_TIMEFRAME_MS) < FRESH_MS) {
    const setup = detectBsSetup(closed, lastSignal);
    if (setup) {
      // The signal is spent whether or not it could be entered (like the indicator, which draws it once).
      lastSignal = { time: setup.candleTime, direction: setup.direction };
      const position = buildBsPosition(setup, currentPrice, bsAtr(closed), currentTime);
      if (position) {
        activePosition = position;
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: position.signalId, position });
      }
    }
  }

  const nextState: BsState = { activePosition, lastClosedCandleTime, lastSignal };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.initialStopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis: analyzeBs(candles, currentTime, lastSignal),
      position: activePosition,
      pnlPoints: activePosition ? bsPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit3 - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeBsPosition(state: BsState, currentPrice: number, currentTime: number): { state: BsState; event: BsEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
