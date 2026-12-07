/**
 * «Fibo QM» — QM + FIBO + OB + IMB. XAUUSD, 30-minute candles. Pure like the other engines: no I/O,
 * no clocks; the caller carries FiboQmState between ticks. Shares nothing with the other strategies.
 *
 * Rules (as explained by the project owner; BUY, SELL is the exact mirror):
 *  1. There is a downtrend. Take its LAST swing high (not the highest point of the chart) and the minimum.
 *  2. One candle breaks that high — its shadow is enough — and the trend turns up.
 *  3. Fibonacci from the minimum (level 0) to the tip of the breaking candle's shadow, its high (level 1).
 *  4. Entries: 1) main = level 1; 2) 0.5; 3) 0.618; 4) the imbalance (IMB) that appears after the hammer
 *     candle from the minimum zone; 5) the order block in the same zone: from the upper shadow to the
 *     lower edge of the body of the signal candle there (the hammer).
 *  5. Stop Loss = level 0. TP1 = 1.618 (guaranteed target, the position closes there), TP2 = 2.618.
 * No breakeven, no stop buffer, no other management.
 *
 * How the code reads the words the rules leave open:
 *  - swing high/low = fractal pivot of FIBO_QM_SWING_STRENGTH candles on each side;
 *  - downtrend = that last swing high is lower than the swing high before it, and the minimum after it is
 *    lower than the swing low before it;
 *  - hammer = lower shadow at least twice the body and twice the upper shadow, found on the minimum
 *    candle or the FIBO_QM_HAMMER_WINDOW candles after it; without one there are no entries 4 and 5;
 *  - the main entry is an order at level 1: the tracked position opens when price reaches it, and the
 *    setup is dropped if price reaches level 0 first. Entries 2–5 are levels on the chart, not tracked.
 */
import type { Candle } from './types';

export const FIBO_QM_TIMEFRAME_MS = 30 * 60 * 1000;
export const FIBO_QM_SWING_STRENGTH = 2;
/** The broken swing high must be this recent (candles). */
export const FIBO_QM_MAX_OLD_LEVEL_AGE = 80;
export const FIBO_QM_HAMMER_WINDOW = 3;
/** How many of the latest closed candles are searched for a setup to display. */
export const FIBO_QM_SIGNAL_WINDOW = 12;

/** Level 0 = the minimum (BUY) / maximum (SELL), level 1 = the tip of the breaking candle's shadow. */
export const FIBO_QM_LEVELS = { golden50: 0.5, golden618: 0.618, tp1: 1.618, tp2: 2.618 } as const;

export type FiboQmPhase = 'WAITING' | 'PENDING_ENTRY' | 'BUY_ACTIVE' | 'SELL_ACTIVE' | 'STOP_LOSS_HIT' | 'TAKE_PROFIT_HIT' | 'CLOSED';

export interface FiboQmSwing {
  index: number;
  time: number;
  price: number;
}

export interface FiboQmZone {
  top: number;
  bottom: number;
}

export interface FiboQmFib {
  l0: number;
  l50: number;
  l618: number;
  l1: number;
  tp1: number;
  tp2: number;
}

export function fiboQmLevels(zero: number, one: number): FiboQmFib {
  const level = (x: number) => zero + x * (one - zero);
  return { l0: zero, l50: level(FIBO_QM_LEVELS.golden50), l618: level(FIBO_QM_LEVELS.golden618), l1: one, tp1: level(FIBO_QM_LEVELS.tp1), tp2: level(FIBO_QM_LEVELS.tp2) };
}

export interface FiboQmSetup {
  signalId: string;
  direction: 'BUY' | 'SELL';
  /** The last swing high of the downtrend (BUY) / swing low of the uptrend (SELL) that was broken. */
  oldLevel: number;
  oldLevelTime: number;
  /** The breaking candle. */
  signalCandle: Candle;
  /** Fib 0 = the minimum (BUY) / maximum (SELL), fib 1 = the breaking candle's high (BUY) / low (SELL). */
  fibZero: number;
  fibZeroTime: number;
  fibOne: number;
  levels: FiboQmFib;
  /** The hammer (BUY) / shooting star (SELL) in the minimum zone, if there is one. */
  hammer: Candle | null;
  entries: {
    /** 1) main entry = level 1. */
    main: number;
    /** 2) 0.5 */
    fib50: number;
    /** 3) 0.618 */
    fib618: number;
    /** 4) imbalance after the hammer; null until it exists. */
    imb: FiboQmZone | null;
    /** 5) order block of the hammer candle. */
    ob: FiboQmZone | null;
  };
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
}

export interface FiboQmPosition {
  signalId: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  /** Open time of the breaking candle. */
  signalTime: number;
  oldLevel: number;
  fibZero: number;
  fibOne: number;
  confirmationTime: number;
}

export interface FiboQmState {
  phase: FiboQmPhase;
  /** A setup waiting for price to reach the main entry. */
  pending: FiboQmSetup | null;
  activePosition: FiboQmPosition | null;
  lastClosedCandleTime: number | null;
}

export type FiboQmStructure = 'BULLISH' | 'BEARISH' | 'RANGE';

export interface FiboQmAnalysis {
  structure: FiboQmStructure;
  lastSwingHigh: FiboQmSwing | null;
  lastSwingLow: FiboQmSwing | null;
  /** The newest setup among the latest closed candles. */
  setup: FiboQmSetup | null;
  /** Price reached level 0 after the breaking candle: the setup is dead. */
  invalidated: boolean;
  /** Which entries price reached after the breaking candle: [main, 0.5, 0.618, IMB, OB]. */
  entriesTouched: [boolean, boolean, boolean, boolean, boolean] | null;
}

export type FiboQmEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: FiboQmPosition }
  | {
      type: 'POSITION_CLOSED';
      signalId: string;
      reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL';
      direction: 'BUY' | 'SELL';
      entryPrice: number;
      stopLoss: number;
      exitPrice: number;
      exitTime: number;
      pnlPoints: number;
    };

export interface FiboQmInput {
  currentPrice: number;
  currentTime: number;
  /** 30-minute candles, ascending, open times aligned to the half hour (the last one may still be forming). */
  candles: Candle[];
  paused?: boolean;
}

export interface FiboQmOutput {
  currentPrice: number;
  phase: FiboQmPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  paused: boolean;
  analysis: FiboQmAnalysis;
  pending: FiboQmSetup | null;
  position: FiboQmPosition | null;
  pnlPoints: number | null;
  /** Reward:risk of TP1 from the stop. */
  riskReward: number | null;
  events: FiboQmEvent[];
  state: FiboQmState;
}

export function createFiboQmState(): FiboQmState {
  return { phase: 'WAITING', pending: null, activePosition: null, lastClosedCandleTime: null };
}

/* ---------- swings ---------- */

/** Fractal pivots: a candle whose high (low) beats `strength` candles on both sides. Only pivots confirmed by `lastIndex`. */
function swingPoints(candles: Candle[], lastIndex: number, kind: 'high' | 'low', strength = FIBO_QM_SWING_STRENGTH): FiboQmSwing[] {
  const out: FiboQmSwing[] = [];
  for (let j = strength; j + strength <= lastIndex; j++) {
    const v = candles[j][kind];
    let pivot = true;
    for (let m = 1; m <= strength && pivot; m++) {
      if (kind === 'high' ? !(v > candles[j - m].high && v > candles[j + m].high) : !(v < candles[j - m].low && v < candles[j + m].low)) pivot = false;
    }
    if (pivot) out.push({ index: j, time: candles[j].time, price: v });
  }
  return out;
}

/** Mirror a candle series (prices negated, high/low swapped) so SELL is detected by the BUY code. */
function mirror(candles: Candle[]): Candle[] {
  return candles.map((c) => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close }));
}

function isHammer(c: Candle): boolean {
  const body = Math.abs(c.close - c.open);
  const lower = Math.min(c.open, c.close) - c.low;
  const upper = c.high - Math.max(c.open, c.close);
  return lower > 0 && lower >= 2 * body && lower >= 2 * upper;
}

interface BuyBreak {
  oldLevel: FiboQmSwing;
  bottomIndex: number;
  hammerIndex: number | null;
  imb: FiboQmZone | null;
}

/** BUY-space detection: is candle `i` the first to break the last swing high of a downtrend? */
function findBuyBreak(candles: Candle[], i: number): BuyBreak | null {
  const highs = swingPoints(candles, i - 1, 'high');
  const lows = swingPoints(candles, i - 1, 'low');
  const breaking = candles[i];
  for (let h = highs.length - 1; h >= 1; h--) {
    const old = highs[h];
    if (i - old.index > FIBO_QM_MAX_OLD_LEVEL_AGE) break;
    if (!(breaking.high > old.price)) continue;
    // Candle i must be the first one whose shadow goes above it.
    let first = true;
    for (let m = old.index + 1; m < i; m++) if (candles[m].high > old.price) first = false;
    if (!first) continue;
    let bottomIndex = old.index + 1;
    for (let m = old.index + 2; m <= i; m++) if (candles[m].low < candles[bottomIndex].low) bottomIndex = m;
    // `old` must be the LAST swing high before the minimum.
    if (highs.some((s) => s.index > old.index && s.index < bottomIndex)) continue;
    // Downtrend: a lower high, then a lower low.
    const priorLow = [...lows].reverse().find((l) => l.index < old.index);
    if (!(highs[h - 1].price > old.price) || !priorLow || !(candles[bottomIndex].low < priorLow.price)) continue;

    let hammerIndex: number | null = null;
    for (let m = bottomIndex; m <= Math.min(i, bottomIndex + FIBO_QM_HAMMER_WINDOW) && hammerIndex === null; m++) {
      if (isHammer(candles[m])) hammerIndex = m;
    }
    let imb: FiboQmZone | null = null;
    if (hammerIndex !== null) {
      // The first 3-candle gap that starts at the hammer or later (up to the breaking candle).
      for (let s = hammerIndex; s <= i && s + 2 < candles.length && !imb; s++) {
        if (candles[s + 2].low > candles[s].high) imb = { top: candles[s + 2].low, bottom: candles[s].high };
      }
    }
    return { oldLevel: old, bottomIndex, hammerIndex, imb };
  }
  return null;
}

/** Setup whose breaking candle is `i` of CLOSED `candles` (later closed candles only feed the imbalance), or null. */
export function detectFiboQmSetup(candles: Candle[], i: number): FiboQmSetup | null {
  const breaking = candles[i];
  if (!breaking) return null;
  let direction: 'BUY' | 'SELL' = 'BUY';
  let found = findBuyBreak(candles, i);
  if (!found) {
    direction = 'SELL';
    found = findBuyBreak(mirror(candles), i);
    if (!found) return null;
  }
  const buy = direction === 'BUY';
  const unmirror = (z: FiboQmZone | null): FiboQmZone | null => (!z || buy ? z : { top: -z.bottom, bottom: -z.top });

  const bottom = candles[found.bottomIndex];
  const fibZero = buy ? bottom.low : bottom.high;
  const fibOne = buy ? breaking.high : breaking.low;
  const levels = fiboQmLevels(fibZero, fibOne);
  const hammer = found.hammerIndex === null ? null : candles[found.hammerIndex];
  const ob = hammer
    ? buy
      ? { top: hammer.high, bottom: Math.min(hammer.open, hammer.close) }
      : { top: Math.max(hammer.open, hammer.close), bottom: hammer.low }
    : null;

  return {
    signalId: `${breaking.time}-${direction}`,
    direction,
    oldLevel: buy ? found.oldLevel.price : -found.oldLevel.price,
    oldLevelTime: found.oldLevel.time,
    signalCandle: breaking,
    fibZero,
    fibZeroTime: bottom.time,
    fibOne,
    levels,
    hammer,
    entries: { main: levels.l1, fib50: levels.l50, fib618: levels.l618, imb: unmirror(found.imb), ob },
    stopLoss: levels.l0,
    takeProfit1: levels.tp1,
    takeProfit2: levels.tp2,
  };
}

/** The newest setup among the last `window` closed candles. */
export function latestFiboQmSetup(closed: Candle[], window = FIBO_QM_SIGNAL_WINDOW): FiboQmSetup | null {
  for (let i = closed.length - 1; i >= Math.max(0, closed.length - window); i--) {
    const setup = detectFiboQmSetup(closed, i);
    if (setup) return setup;
  }
  return null;
}

function structureOf(highs: FiboQmSwing[], lows: FiboQmSwing[]): FiboQmStructure {
  if (highs.length < 2 || lows.length < 2) return 'RANGE';
  const [h1, h2] = highs.slice(-2);
  const [l1, l2] = lows.slice(-2);
  if (h2.price > h1.price && l2.price > l1.price) return 'BULLISH';
  if (h2.price < h1.price && l2.price < l1.price) return 'BEARISH';
  return 'RANGE';
}

/** Analysis section: structure, last swings, the newest setup and which entries were reached. */
export function analyzeFiboQm(candles: Candle[], currentTime: number): FiboQmAnalysis {
  const closed = candles.filter((c) => c.time + FIBO_QM_TIMEFRAME_MS <= currentTime);
  const highs = swingPoints(closed, closed.length - 1, 'high');
  const lows = swingPoints(closed, closed.length - 1, 'low');
  const setup = latestFiboQmSetup(closed);
  let invalidated = false;
  let entriesTouched: FiboQmAnalysis['entriesTouched'] = null;
  if (setup) {
    const buy = setup.direction === 'BUY';
    const after = candles.filter((c) => c.time > setup.signalCandle.time);
    // Entry 1 is reached by moving WITH the break (back to level 1), entries 2–5 by retracing against it.
    const broke = (price: number) => after.some((c) => (buy ? c.high >= price : c.low <= price));
    const retraced = (price: number) => after.some((c) => (buy ? c.low <= price : c.high >= price));
    const edge = (z: FiboQmZone | null) => (z ? (buy ? z.top : z.bottom) : null);
    const reached = (price: number | null) => price !== null && retraced(price);
    invalidated = retraced(setup.stopLoss);
    entriesTouched = [broke(setup.entries.main), retraced(setup.entries.fib50), retraced(setup.entries.fib618), reached(edge(setup.entries.imb)), reached(edge(setup.entries.ob))];
  }
  return { structure: structureOf(highs, lows), lastSwingHigh: highs[highs.length - 1] ?? null, lastSwingLow: lows[lows.length - 1] ?? null, setup, invalidated, entriesTouched };
}

/* ---------- position ---------- */

export function buildFiboQmPosition(setup: FiboQmSetup, confirmationTime: number): FiboQmPosition {
  return {
    signalId: setup.signalId,
    direction: setup.direction,
    entryPrice: setup.entries.main,
    stopLoss: setup.stopLoss,
    takeProfit1: setup.takeProfit1,
    takeProfit2: setup.takeProfit2,
    signalTime: setup.signalCandle.time,
    oldLevel: setup.oldLevel,
    fibZero: setup.fibZero,
    fibOne: setup.fibOne,
    confirmationTime,
  };
}

function pnlOf(position: Pick<FiboQmPosition, 'direction' | 'entryPrice'>, price: number) {
  return position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price;
}

function closedEvent(position: FiboQmPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): FiboQmEvent {
  return {
    type: 'POSITION_CLOSED',
    signalId: position.signalId,
    reason,
    direction: position.direction,
    entryPrice: position.entryPrice,
    stopLoss: position.stopLoss,
    exitPrice: price,
    exitTime: time,
    pnlPoints: pnlOf(position, price),
  };
}

/** Level 0 is the stop, TP1 closes the position. Returns the close reason, or null while it stays open. */
function exitReason(position: FiboQmPosition, price: number): 'STOP_LOSS' | 'TAKE_PROFIT' | null {
  const buy = position.direction === 'BUY';
  if (buy ? price <= position.stopLoss : price >= position.stopLoss) return 'STOP_LOSS';
  if (buy ? price >= position.takeProfit1 : price <= position.takeProfit1) return 'TAKE_PROFIT';
  return null;
}

export function stepFiboQm(state: FiboQmState, input: FiboQmInput): { state: FiboQmState; output: FiboQmOutput } {
  const { currentPrice, currentTime, candles } = input;
  const paused = input.paused ?? false;
  const events: FiboQmEvent[] = [];

  let { phase, pending, activePosition, lastClosedCandleTime } = state;
  let closedThisTick = false;

  const manage = () => {
    if (!activePosition) return;
    const reason = exitReason(activePosition, currentPrice);
    if (!reason) return;
    events.push(closedEvent(activePosition, reason, currentPrice, currentTime));
    activePosition = null;
    phase = reason === 'STOP_LOSS' ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT';
    closedThisTick = true;
  };
  manage();

  const closed = candles.filter((c) => c.time + FIBO_QM_TIMEFRAME_MS <= currentTime);
  if (lastClosedCandleTime === null) {
    // First tick: start from the latest closed candle instead of replaying history into trades.
    lastClosedCandleTime = closed.length > 0 ? closed[closed.length - 1].time : null;
  } else {
    for (let i = 0; i < closed.length; i++) {
      if (closed[i].time <= lastClosedCandleTime) continue;
      lastClosedCandleTime = closed[i].time;
      // Single active trade: no new setup while a position is open or on the tick it closed.
      if (activePosition || closedThisTick || paused) continue;
      const setup = detectFiboQmSetup(closed.slice(0, i + 1), i);
      if (setup) pending = setup; // the newest setup replaces an older unfilled one
    }
  }

  if (pending && !activePosition && !paused) {
    const buy = pending.direction === 'BUY';
    if (buy ? currentPrice <= pending.stopLoss : currentPrice >= pending.stopLoss) {
      pending = null;
    } else if (buy ? currentPrice >= pending.entries.main : currentPrice <= pending.entries.main) {
      activePosition = buildFiboQmPosition(pending, currentTime);
      pending = null;
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
      manage();
    }
  }

  if (activePosition) phase = activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE';
  else if (pending) phase = 'PENDING_ENTRY';
  else if (!closedThisTick && phase !== 'CLOSED' && phase !== 'STOP_LOSS_HIT' && phase !== 'TAKE_PROFIT_HIT') phase = 'WAITING';

  const nextState: FiboQmState = { phase, pending, activePosition, lastClosedCandleTime };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.stopLoss) : 0;
  const output: FiboQmOutput = {
    currentPrice,
    phase,
    signal: activePosition ? activePosition.direction : 'WAIT',
    paused,
    analysis: analyzeFiboQm(candles, currentTime),
    pending,
    position: activePosition,
    pnlPoints: activePosition ? pnlOf(activePosition, currentPrice) : null,
    riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit1 - activePosition.entryPrice) / risk : null,
    events,
    state: nextState,
  };
  return { state: nextState, output };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeFiboQmPosition(state: FiboQmState, currentPrice: number, currentTime: number): { state: FiboQmState; event: FiboQmEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, phase: 'CLOSED', activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
