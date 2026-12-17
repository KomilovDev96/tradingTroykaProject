/**
 * «Fibo QM» — QM + FIBO + OB + IMB. XAUUSD, 30-minute candles (H1, H4 and M5 variants run the same rules on their own candles). Pure like the other engines: no I/O,
 * no clocks; the caller carries FiboQmState between ticks. Shares nothing with the other strategies.
 *
 * Rules (as explained by the project owner; BUY, SELL is the exact mirror):
 *  1. There is a downtrend. Take its LAST swing high (not the highest point of the chart) and the minimum.
 *  2. One candle breaks that high — its shadow is enough — and the trend turns up.
 *  3. Fibonacci from the minimum (level 0) to the tip of the breaking candle's shadow, its high (level 1).
 *  4. Entries: 1) main = level 1; 2) 0.5; 3) 0.618; 4) the imbalance (IMB) that appears after the hammer
 *     candle from the minimum zone; 5) the order block in the same zone: from the upper shadow to the
 *     lower edge of the body of the signal candle there (the hammer).
 *     Without BOTH the IMB and the OB there is no entry at all.
 *  5. Stop Loss = level 0. TP1 = 1.618 closes half, TP2 = 2.618 closes the rest.
 *  6. After TP1 the stop of the remaining half moves to breakeven (the entry price, level 1).
 * No stop buffer, no other management.
 *
 * How the code reads the words the rules leave open:
 *  - swing high/low = fractal pivot of FIBO_QM_SWING_STRENGTH candles on each side;
 *  - downtrend = that last swing high is lower than the swing high before it, and the minimum after it is
 *    lower than the swing low before it;
 *  - hammer = lower shadow at least twice the body and twice the upper shadow, found on the minimum
 *    candle or the FIBO_QM_HAMMER_WINDOW candles after it (no hammer = no OB and no IMB = no setup);
 *  - the IMB may complete up to two candles after the breaking one: the setup is armed then, unless price
 *    already reached level 0 or level 1 in between;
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
export const FIBO_QM_SIGNAL_WINDOW = 48;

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
  /** The swing high before the broken one and the swing low before the minimum (the «LOW»): the downtrend lines. */
  priorHigh: { price: number; time: number };
  priorLow: { price: number; time: number };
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
  /** 1 once TP1 was reached: half of the position is booked there, the rest runs to TP2. */
  targetsHit: number;
}

export interface FiboQmState {
  phase: FiboQmPhase;
  /** A setup waiting for price to reach the main entry. */
  pending: FiboQmSetup | null;
  activePosition: FiboQmPosition | null;
  lastClosedCandleTime: number | null;
}

export type FiboQmStructure = 'BULLISH' | 'BEARISH' | 'RANGE';

/** How close the next entry is, in rule order: [downtrend, new low, hammer, break, IMB + OB, price at level 1]. */
export interface FiboQmProgress {
  direction: 'BUY' | 'SELL';
  done: boolean[];
  /** Before the break: the swing that has to be broken. After it: the main entry (level 1). */
  level: number;
}

export interface FiboQmAnalysis {
  progress: FiboQmProgress | null;
  structure: FiboQmStructure;
  lastSwingHigh: FiboQmSwing | null;
  lastSwingLow: FiboQmSwing | null;
  /** The newest setup among the latest closed candles. */
  setup: FiboQmSetup | null;
  /** Price reached level 0 before the main entry: the setup is dead. */
  invalidated: boolean;
  /** Open time of the candle that first reached each entry: [main, 0.5, 0.618, IMB, OB]. */
  entryTimes: (number | null)[] | null;
  /** Candle that reached TP1 after the main entry (half closed there). */
  tp1Time: number | null;
  /** Where the position ended: TP2, the stop before TP1, or breakeven after it. */
  exit: { time: number; price: number; reason: 'TAKE_PROFIT' | 'STOP_LOSS' | 'BREAKEVEN' } | null;
}

export type FiboQmEvent =
  /** `recovered`: the entry was reached while the system was not watching; `position.confirmationTime` is that candle. */
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: FiboQmPosition; recovered?: boolean }
  | { type: 'TARGET_HIT'; signalId: string; target: 1; stopLoss: number }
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
  /** Candles of the strategy's timeframe, ascending, open times aligned to it (the last one may still be forming). */
  candles: Candle[];
  /** Candle length in ms; 30 minutes when absent. */
  timeframeMs?: number;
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
  priorHigh: FiboQmSwing;
  priorLow: FiboQmSwing;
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
    return { oldLevel: old, priorHigh: highs[h - 1], priorLow, bottomIndex, hammerIndex, imb };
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
    priorHigh: { price: buy ? found.priorHigh.price : -found.priorHigh.price, time: found.priorHigh.time },
    priorLow: { price: buy ? found.priorLow.price : -found.priorLow.price, time: found.priorLow.time },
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

/** Only a setup that has both the imbalance and the order block is entered (and shown). */
export function isCompleteFiboQmSetup(setup: FiboQmSetup | null): setup is FiboQmSetup {
  return !!setup && setup.entries.imb !== null && setup.entries.ob !== null;
}

/** The newest complete setup among the last `window` closed candles. */
export function latestFiboQmSetup(closed: Candle[], window = FIBO_QM_SIGNAL_WINDOW): FiboQmSetup | null {
  for (let i = closed.length - 1; i >= Math.max(0, closed.length - window); i--) {
    const setup = detectFiboQmSetup(closed, i);
    if (isCompleteFiboQmSetup(setup)) return setup;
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

/** BUY-space: the best not-yet-broken swing high and how far its downtrend has developed. */
function formingBuy(candles: Candle[]): { done: boolean[]; level: number; index: number } | null {
  const last = candles.length - 1;
  const highs = swingPoints(candles, last, 'high');
  const lows = swingPoints(candles, last, 'low');
  let best: { done: boolean[]; level: number; index: number; score: number } | null = null;
  for (let h = highs.length - 1; h >= 1; h--) {
    const old = highs[h];
    if (last - old.index > FIBO_QM_MAX_OLD_LEVEL_AGE) break;
    let bottomIndex = old.index + 1;
    let broken = false;
    for (let m = old.index + 1; m <= last; m++) {
      if (candles[m].high > old.price) broken = true;
      if (candles[m].low < candles[bottomIndex].low) bottomIndex = m;
    }
    if (broken || highs.some((s) => s.index > old.index && s.index < bottomIndex)) continue;
    const trend = highs[h - 1].price > old.price;
    const priorLow = [...lows].reverse().find((l) => l.index < old.index);
    const lowerLow = trend && !!priorLow && candles[bottomIndex].low < priorLow.price;
    const hammer = lowerLow && candles.slice(bottomIndex, bottomIndex + FIBO_QM_HAMMER_WINDOW + 1).some(isHammer);
    const done = [trend, lowerLow, hammer, false, false, false];
    const score = done.filter(Boolean).length;
    if (score > 0 && (!best || score > best.score)) best = { done, level: old.price, index: old.index, score };
  }
  return best && { done: best.done, level: best.level, index: best.index };
}

function progressOf(closed: Candle[], setup: FiboQmSetup | null, live: boolean, entered: boolean): FiboQmProgress | null {
  if (setup && live) return { direction: setup.direction, done: [true, true, true, true, true, entered], level: setup.entries.main };
  // Just broken, with the hammer, but the imbalance has not formed yet.
  for (let j = closed.length - 1; j >= Math.max(0, closed.length - 2); j--) {
    const early = detectFiboQmSetup(closed, j);
    if (early?.hammer && early.entries.imb === null) return { direction: early.direction, done: [true, true, true, true, false, false], level: early.entries.main };
  }
  const buy = formingBuy(closed);
  const sell = formingBuy(mirror(closed));
  const count = (f: { done: boolean[] } | null) => (f ? f.done.filter(Boolean).length : 0);
  if (!buy && !sell) return null;
  // Equally ready on both sides: the newer level wins, so neither direction is preferred.
  const sellFirst = count(sell) > count(buy) || (!!sell && !!buy && count(sell) === count(buy) && sell.index > buy.index);
  return sellFirst
    ? { direction: 'SELL', done: sell!.done, level: -sell!.level }
    : { direction: 'BUY', done: buy!.done, level: buy!.level };
}

/** How close the NEXT setup is, leaving out the newest one: for when that one is already finished for the viewer. */
export function fiboQmNextProgress(candles: Candle[], currentTime: number, tf = FIBO_QM_TIMEFRAME_MS): FiboQmProgress | null {
  return progressOf(candles.filter((c) => c.time + tf <= currentTime), null, false, false);
}

/** Analysis section: structure, last swings, the newest setup and which entries were reached. */
export function analyzeFiboQm(candles: Candle[], currentTime: number, tf = FIBO_QM_TIMEFRAME_MS): FiboQmAnalysis {
  const closed = candles.filter((c) => c.time + tf <= currentTime);
  const highs = swingPoints(closed, closed.length - 1, 'high');
  const lows = swingPoints(closed, closed.length - 1, 'low');
  const setup = latestFiboQmSetup(closed);
  let invalidated = false;
  let entryTimes: FiboQmAnalysis['entryTimes'] = null;
  let tp1Time: number | null = null;
  let exit: FiboQmAnalysis['exit'] = null;
  if (setup) {
    const buy = setup.direction === 'BUY';
    const after = candles.filter((c) => c.time > setup.signalCandle.time);
    // Entry 1 is reached by moving WITH the break (back to level 1), entries 2–5 by retracing against it.
    const broke = (c: Candle, price: number) => (buy ? c.high >= price : c.low <= price);
    const retraced = (c: Candle, price: number) => (buy ? c.low <= price : c.high >= price);
    const edge = (z: FiboQmZone | null) => (z ? (buy ? z.top : z.bottom) : null);
    const firstRetrace = (price: number | null) => (price === null ? null : (after.find((c) => retraced(c, price))?.time ?? null));
    const mainIndex = after.findIndex((c) => broke(c, setup.entries.main));
    const stopIndex = after.findIndex((c) => retraced(c, setup.stopLoss));
    invalidated = stopIndex >= 0 && (mainIndex < 0 || stopIndex < mainIndex);
    const main = mainIndex >= 0 && !invalidated ? after[mainIndex].time : null;
    entryTimes = [main, firstRetrace(setup.entries.fib50), firstRetrace(setup.entries.fib618), firstRetrace(edge(setup.entries.imb)), firstRetrace(edge(setup.entries.ob))];
    if (main !== null) {
      // Before TP1 a candle that spans both level 0 and a target counts as the stop: the order inside it is unknown.
      // In the TP1 candle itself, a wick back to the entry may have come before TP1, so breakeven counts only if
      // that candle CLOSED back at the entry (certainly after TP1). From the next candle on, any touch counts.
      const breakeven = setup.entries.main;
      for (const c of after.slice(mainIndex)) {
        const half: boolean = tp1Time !== null;
        if (!half && retraced(c, setup.stopLoss)) exit = { time: c.time, price: setup.stopLoss, reason: 'STOP_LOSS' };
        else if (half && retraced(c, breakeven)) exit = { time: c.time, price: breakeven, reason: 'BREAKEVEN' };
        else {
          if (!half && broke(c, setup.takeProfit1)) tp1Time = c.time;
          if (broke(c, setup.takeProfit2)) exit = { time: c.time, price: setup.takeProfit2, reason: 'TAKE_PROFIT' };
          else if (tp1Time === c.time && (buy ? c.close <= breakeven : c.close >= breakeven)) exit = { time: c.time, price: breakeven, reason: 'BREAKEVEN' };
        }
        if (exit) break;
      }
    }
    // No entry after TP1, the exit or invalidation: a later touch of the same price does not count.
    const end = tp1Time ?? (exit ? exit.time : invalidated ? after[stopIndex].time : null);
    if (end !== null) entryTimes = entryTimes.map((t) => (t !== null && t <= end ? t : null));
  }
  const progress = progressOf(closed, setup, !!setup && !invalidated && !exit && tp1Time === null, !!entryTimes?.[0]);
  return { progress, structure: structureOf(highs, lows), lastSwingHigh: highs[highs.length - 1] ?? null, lastSwingLow: lows[lows.length - 1] ?? null, setup, invalidated, entryTimes, tp1Time, exit };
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
    targetsHit: 0,
  };
}

/**
 * Profit of the whole position in price points if what is still open leaves at `price`.
 * After TP1 one half is already booked at the TP1 level, so each half weighs 50%.
 */
export function fiboQmPnl(position: Pick<FiboQmPosition, 'direction' | 'entryPrice' | 'takeProfit1' | 'targetsHit'>, price: number): number {
  const move = (to: number) => (position.direction === 'BUY' ? to - position.entryPrice : position.entryPrice - to);
  return position.targetsHit >= 1 ? (move(position.takeProfit1) + move(price)) / 2 : move(price);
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
    pnlPoints: fiboQmPnl(position, price),
  };
}

/**
 * An entry the system missed (it was down, or had no history) and whose outcome is still open: level 1 was reached
 * by a candle that started after the setup was already complete, and neither the stop nor TP1 was reached since.
 * A finished or half-finished trade is never taken afterwards: its result would already be known.
 */
function missedEntry(candles: Candle[], currentPrice: number, currentTime: number, tf: number): { setup: FiboQmSetup; time: number } | null {
  const { setup, invalidated, entryTimes, tp1Time, exit } = analyzeFiboQm(candles, currentTime, tf);
  const time = entryTimes?.[0] ?? null;
  if (!setup || invalidated || time === null || tp1Time !== null || exit) return null;
  const buy = setup.direction === 'BUY';
  const live = buy ? currentPrice > setup.stopLoss && currentPrice < setup.takeProfit1 : currentPrice < setup.stopLoss && currentPrice > setup.takeProfit1;
  if (!live) return null;
  // The order must have been there when price came: IMB and OB were known before the entry candle opened.
  const before = candles.filter((c) => c.time + tf <= time);
  const index = before.findIndex((c) => c.time === setup.signalCandle.time);
  return index >= 0 && isCompleteFiboQmSetup(detectFiboQmSetup(before, index)) ? { setup, time } : null;
}

/** The setup that became complete with the last candle of `closed`: its breaking candle is that one or one of the two before. */
function setupCompletedAt(closed: Candle[]): FiboQmSetup | null {
  const last = closed.length - 1;
  for (let j = last; j >= Math.max(0, last - 2); j--) {
    const setup = detectFiboQmSetup(closed, j);
    if (!isCompleteFiboQmSetup(setup)) continue;
    if (j === last) return setup;
    if (isCompleteFiboQmSetup(detectFiboQmSetup(closed.slice(0, last), j))) continue; // armed earlier already
    const buy = setup.direction === 'BUY';
    // Price already went to level 0 or level 1 while the imbalance was forming: missed.
    const missed = closed.slice(j + 1).some((c) => (buy ? c.low <= setup.stopLoss || c.high >= setup.entries.main : c.high >= setup.stopLoss || c.low <= setup.entries.main));
    if (!missed) return setup;
  }
  return null;
}

export function stepFiboQm(state: FiboQmState, input: FiboQmInput): { state: FiboQmState; output: FiboQmOutput } {
  const { currentPrice, currentTime, candles } = input;
  const tf = input.timeframeMs ?? FIBO_QM_TIMEFRAME_MS;
  const paused = input.paused ?? false;
  const events: FiboQmEvent[] = [];

  let { phase, pending, activePosition, lastClosedCandleTime } = state;
  let closedThisTick = false;

  // The stop starts at level 0. TP1 books half and pulls the stop to the entry; TP2 or that stop closes the rest.
  const manage = () => {
    if (!activePosition) return;
    const buy = activePosition.direction === 'BUY';
    const reached = (level: number) => (buy ? currentPrice >= level : currentPrice <= level);
    const stopped = buy ? currentPrice <= activePosition.stopLoss : currentPrice >= activePosition.stopLoss;
    if (!stopped && activePosition.targetsHit === 0 && reached(activePosition.takeProfit1)) {
      activePosition = { ...activePosition, targetsHit: 1, stopLoss: activePosition.entryPrice };
      events.push({ type: 'TARGET_HIT', signalId: activePosition.signalId, target: 1, stopLoss: activePosition.stopLoss });
    }
    const reason = stopped ? 'STOP_LOSS' : activePosition.targetsHit >= 1 && reached(activePosition.takeProfit2) ? 'TAKE_PROFIT' : null;
    if (!reason) return;
    events.push(closedEvent(activePosition, reason, currentPrice, currentTime));
    activePosition = null;
    phase = reason === 'STOP_LOSS' ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT';
    closedThisTick = true;
  };
  manage();

  const closed = candles.filter((c) => c.time + tf <= currentTime);
  if (lastClosedCandleTime === null) {
    // First tick: start from the latest closed candle instead of replaying history into trades.
    lastClosedCandleTime = closed.length > 0 ? closed[closed.length - 1].time : null;
    // A restart forgets the order waiting at level 1: take it back while price has reached neither level 1 nor level 0.
    if (!activePosition && !paused) {
      const { setup, invalidated, entryTimes } = analyzeFiboQm(candles, currentTime, tf);
      const waiting = setup && (setup.direction === 'BUY' ? currentPrice < setup.entries.main : currentPrice > setup.entries.main);
      if (waiting && !invalidated && entryTimes?.[0] === null) pending = setup;
      const missed = missedEntry(candles, currentPrice, currentTime, tf);
      if (missed) {
        activePosition = buildFiboQmPosition(missed.setup, missed.time);
        pending = null;
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition, recovered: true });
      }
    }
  } else {
    for (let i = 0; i < closed.length; i++) {
      if (closed[i].time <= lastClosedCandleTime) continue;
      lastClosedCandleTime = closed[i].time;
      // Single active trade: no new setup while a position is open or on the tick it closed.
      if (activePosition || closedThisTick || paused) continue;
      const setup = setupCompletedAt(closed.slice(0, i + 1));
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
    analysis: analyzeFiboQm(candles, currentTime, tf),
    pending,
    position: activePosition,
    pnlPoints: activePosition ? fiboQmPnl(activePosition, currentPrice) : null,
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
