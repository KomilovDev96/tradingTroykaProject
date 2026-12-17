/**
 * «Fibonacci Sequence Swing» — an indicator, not a strategy: no signals, no trades. A port of the TradingView indicator of the same
 * name (ZigZag + Fibonacci-sequence levels + a retest counter). Pure: candles in, drawing data out.
 *  - ZigZag: a candle is a HIGH when its high is the highest of the last `depth` candles (itself included), a LOW likewise for lows.
 *    The last extreme of each kind is remembered; the current leg runs from the last low to the last high (up) or the other way (down).
 *  - Levels: the leg is cut into 21 equal steps; the levels sit at 0, 1, 2, 3, 5, 8, 13 and 21 steps (the Fibonacci sequence).
 *    Up leg: counted from the low upwards; down leg: from the high downwards.
 *  - Retests: for each level, how many candles since the start of the leg crossed it (high above it and low below it).
 */
import type { Candle } from './types';

export const FIB_SEQ_DEPTH = 150;
export const FIB_SEQ_RETEST_LIMIT = 30;
export const FIB_SEQ_STEPS = 21;
/** The Fibonacci sequence without the repeated 1: the number of steps from the leg's start. */
export const FIB_SEQ_NUMBERS = [0, 1, 2, 3, 5, 8, 13, 21] as const;

export interface FibSeqPoint {
  /** Index in the candle array. */
  index: number;
  time: number;
  price: number;
  kind: 'HIGH' | 'LOW';
}

export interface FibSeqLevel {
  /** Steps from the start of the leg (0, 1, 2, 3, 5, 8, 13, 21). */
  n: number;
  price: number;
  /** How many candles of the leg crossed this level. */
  retests: number;
}

export interface FibSeqResult {
  /** The zigzag: alternating highs and lows, oldest first. */
  points: FibSeqPoint[];
  /** Direction of the current leg: UP = it started at a low, DOWN = at a high. null until both a high and a low exist. */
  direction: 'UP' | 'DOWN' | null;
  /** Start and end of the current leg (the last low and the last high, in the order of the leg). */
  from: FibSeqPoint | null;
  to: FibSeqPoint | null;
  levels: FibSeqLevel[];
}

export function fibSeqSwing(candles: Candle[], depth = FIB_SEQ_DEPTH): FibSeqResult {
  const points: FibSeqPoint[] = [];
  let dir = 0;
  for (let i = 0; i < candles.length; i++) {
    const from = Math.max(0, i - depth + 1);
    let highest = -Infinity;
    let lowest = Infinity;
    for (let k = from; k <= i; k++) {
      if (candles[k].high > highest) highest = candles[k].high;
      if (candles[k].low < lowest) lowest = candles[k].low;
    }
    // A candle that is both a new high and a new low is taken high first, then low (as the indicator does).
    if (candles[i].high === highest) {
      const point: FibSeqPoint = { index: i, time: candles[i].time, price: candles[i].high, kind: 'HIGH' };
      if (dir === 1) points[points.length - 1] = point;
      else points.push(point);
      dir = 1;
    }
    if (candles[i].low === lowest) {
      const point: FibSeqPoint = { index: i, time: candles[i].time, price: candles[i].low, kind: 'LOW' };
      if (dir === -1) points[points.length - 1] = point;
      else points.push(point);
      dir = -1;
    }
  }

  // The very first candle is both a high and a low of its own window: a leg of zero length, not a leg.
  while (points.length >= 2 && points[0].index === points[1].index) points.shift();
  if (points.length < 2) return { points, direction: null, from: null, to: null, levels: [] };
  const to = points[points.length - 1];
  const from = points[points.length - 2];
  const up = to.kind === 'HIGH';
  const low = up ? from.price : to.price;
  const high = up ? to.price : from.price;
  const step = (high - low) / FIB_SEQ_STEPS;
  const levels: FibSeqLevel[] = FIB_SEQ_NUMBERS.map((n) => {
    const price = up ? low + step * n : high - step * n;
    let retests = 0;
    for (let k = from.index; k < candles.length; k++) if (candles[k].high > price && candles[k].low < price) retests++;
    return { n, price, retests };
  });
  return { points, direction: up ? 'UP' : 'DOWN', from, to, levels };
}
