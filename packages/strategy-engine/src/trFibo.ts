/**
 * «TR Trend Fibo» — an indicator, not a strategy: it draws and marks, nothing is traded. A port of the TradingView indicator of the
 * same name. Pure: candles in, drawing data out.
 *  - Swings: a pivot high / low over `swing` candles on each side (known `swing` candles later). The last two highs and the last two lows
 *    are remembered.
 *  - Trend lines: two falling highs (the older one higher) give a falling resistance line, two rising lows a rising support line,
 *    each through its two pivots and continued to the right.
 *  - Breakout: a close above the falling line (the candle before was not above it) is a BUY mark, a close below the rising line a SELL
 *    mark. A broken line is gone until new pivots draw it again.
 *  - Fibonacci of the last mark: Fibo 0 (the stop) is the lowest low (BUY) / highest high (SELL) of the recent swing — between 5 and
 *    60 candles back, as far as the older pivot of the broken line; the entry is the close = Fibo 1; 0.618 is a retracement level;
 *    the targets lie at 1.618, 2.618 and 4.236 of the stop-to-entry distance, counted from the stop.
 * Differences from the original: ATR (the fallback stop) is a plain mean of 14 true ranges, not Wilder's RMA.
 */
import type { Candle } from './types';

export const TR_FIBO_SWING = 7;
export const TR_FIBO_TP = [1.618, 2.618, 4.236] as const;
const ATR_PERIOD = 14;
const LOOKBACK_MIN = 5;
const LOOKBACK_MAX = 60;
const LOOKBACK_DEFAULT = 20;
const FALLBACK_ATR = 1.5;

/** A trend line through two pivots: price at candle `i` is `price + slope * (i - index)`. */
export interface TrLine {
  /** Candle index of the older pivot (the line starts here). */
  index: number;
  price: number;
  slope: number;
}

export interface TrSignal {
  direction: 'BUY' | 'SELL';
  index: number;
  time: number;
  price: number;
}

export interface TrTrade {
  direction: 'BUY' | 'SELL';
  index: number;
  time: number;
  entry: number;
  /** Fibo 0.0: the stop. */
  stop: number;
  fibo618: number;
  tp1: number;
  tp2: number;
  tp3: number;
}

export interface TrFiboResult {
  /** The falling resistance line that is alive now (not broken yet), if any. */
  bearLine: TrLine | null;
  /** The rising support line that is alive now, if any. */
  bullLine: TrLine | null;
  signals: TrSignal[];
  /** The Fibonacci of the last signal. */
  trade: TrTrade | null;
}

interface Pivot {
  index: number;
  price: number;
}

function atr(candles: Candle[], end: number, period = ATR_PERIOD): number {
  const from = Math.max(1, end - period + 1);
  let sum = 0;
  for (let i = from; i <= end; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return end >= from ? sum / (end - from + 1) : 0;
}

export function trTrendFibo(candles: Candle[], swing = TR_FIBO_SWING): TrFiboResult {
  let h1: Pivot | null = null;
  let h2: Pivot | null = null;
  let l1: Pivot | null = null;
  let l2: Pivot | null = null;
  let bearLive = false;
  let bullLive = false;
  let bearLine: TrLine | null = null;
  let bullLine: TrLine | null = null;
  let prevBear: number | null = null;
  let prevBull: number | null = null;
  const signals: TrSignal[] = [];
  let trade: TrTrade | null = null;

  for (let i = 0; i < candles.length; i++) {
    const p = i - swing;
    if (p >= swing) {
      let isHigh = true;
      let isLow = true;
      for (let m = 1; m <= swing && (isHigh || isLow); m++) {
        if (!(candles[p].high > candles[p - m].high && candles[p].high >= candles[p + m].high)) isHigh = false;
        if (!(candles[p].low < candles[p - m].low && candles[p].low <= candles[p + m].low)) isLow = false;
      }
      if (isHigh) {
        h2 = h1;
        h1 = { index: p, price: candles[p].high };
      }
      if (isLow) {
        l2 = l1;
        l1 = { index: p, price: candles[p].low };
      }
    }

    // A falling line needs a lower newer high, a rising line a higher newer low; it is (re)drawn on every candle while that holds.
    if (h1 && h2 && h2.price > h1.price && h1.index > h2.index) {
      bearLine = { index: h2.index, price: h2.price, slope: (h1.price - h2.price) / (h1.index - h2.index) };
      bearLive = true;
    }
    if (l1 && l2 && l1.price > l2.price && l1.index > l2.index) {
      bullLine = { index: l2.index, price: l2.price, slope: (l1.price - l2.price) / (l1.index - l2.index) };
      bullLive = true;
    }

    const bearNow = bearLive && bearLine && h1 && h2 && h1.index > h2.index ? bearLine.price + bearLine.slope * (i - bearLine.index) : null;
    const bullNow = bullLive && bullLine && l1 && l2 && l1.index > l2.index ? bullLine.price + bullLine.slope * (i - bullLine.index) : null;

    const close = candles[i].close;
    let buy = false;
    let sell = false;
    if (bearLive && bearNow !== null && close > bearNow && (prevBear === null || candles[i - 1].close <= prevBear)) {
      buy = true;
      bearLive = false;
      bearLine = null;
    }
    if (bullLive && bullNow !== null && close < bullNow && (prevBull === null || candles[i - 1].close >= prevBull)) {
      sell = true;
      bullLive = false;
      bullLine = null;
    }
    prevBear = bearNow;
    prevBull = bullNow;

    // The original takes the BUY when both appear on one candle (its trade fields are then overwritten by the SELL; here the last one wins as well).
    for (const direction of ['BUY', 'SELL'] as const) {
      if (!(direction === 'BUY' ? buy : sell)) continue;
      const entry = close;
      const older = direction === 'BUY' ? h2 : l2;
      const lookback = older ? Math.min(Math.max(i - older.index, LOOKBACK_MIN), LOOKBACK_MAX) : LOOKBACK_DEFAULT;
      const from = Math.max(0, i - lookback + 1);
      let extreme = direction === 'BUY' ? Infinity : -Infinity;
      for (let k = from; k <= i; k++) extreme = direction === 'BUY' ? Math.min(extreme, candles[k].low) : Math.max(extreme, candles[k].high);
      const beyond = direction === 'BUY' ? extreme < entry : extreme > entry;
      const a = atr(candles, i);
      const stop = beyond ? extreme : direction === 'BUY' ? entry - a * FALLBACK_ATR : entry + a * FALLBACK_ATR;
      const range = Math.abs(entry - stop);
      const sign = direction === 'BUY' ? 1 : -1;
      const [m1, m2, m3] = TR_FIBO_TP;
      signals.push({ direction, index: i, time: candles[i].time, price: entry });
      trade = {
        direction,
        index: i,
        time: candles[i].time,
        entry,
        stop,
        fibo618: stop + sign * range * 0.618,
        tp1: stop + sign * range * m1,
        tp2: stop + sign * range * m2,
        tp3: stop + sign * range * m3,
      };
    }
  }

  return { bearLine: bearLive ? bearLine : null, bullLine: bullLive ? bullLine : null, signals, trade };
}
