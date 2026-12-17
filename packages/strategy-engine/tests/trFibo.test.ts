import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { trTrendFibo, TR_FIBO_TP } from '../src/trFibo';

const bar = (i: number, close: number, high = close + 1, low = close - 1): Candle => ({ time: i * 60_000, open: close, close, high, low });

/** Flat around 90 with a high of 110 at candle 5 and a lower high of 105 at candle 12: a falling line, 5/7 down per candle. Closes jump above it at `breakAt`. */
function falling(breakAt: number, count = breakAt + 4): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    let close = 90;
    let high = 91;
    if (i === 5) high = 110;
    if (i === 12) high = 105;
    if (i >= breakAt) {
      close = 100;
      high = 101;
    }
    out.push(bar(i, close, high));
  }
  return out;
}

describe('trTrendFibo', () => {
  it('draws the falling line through the two lower highs and keeps it until it is broken', () => {
    const r = trTrendFibo(falling(200, 20), 2);
    expect(r.bearLine).not.toBeNull();
    expect(r.bearLine!.index).toBe(5);
    expect(r.bearLine!.price).toBe(110);
    expect(r.bearLine!.slope).toBeCloseTo(-5 / 7, 9);
    expect(r.signals).toEqual([]);
  });

  it('a close above the falling line is a BUY mark, and the line is gone', () => {
    const candles = falling(21, 23);
    const r = trTrendFibo(candles, 2);
    expect(r.signals).toHaveLength(1);
    expect(r.signals[0]).toMatchObject({ direction: 'BUY', index: 21, price: 100 });
    // on the candle of the breakout the line is gone (it comes back later only if the same two pivots still allow it, as in the original)
    expect(trTrendFibo(falling(21, 22), 2).bearLine).toBeNull();
  });

  it('the Fibonacci: stop at the lowest low of the recent swing, 0.618, and targets from the stop', () => {
    const r = trTrendFibo(falling(21, 23), 2);
    const t = r.trade!;
    expect(t.direction).toBe('BUY');
    expect(t.entry).toBe(100);
    expect(t.stop).toBe(89); // the lowest low of the 16 candles back to the older high (candle 5)
    const range = 11;
    expect(t.fibo618).toBeCloseTo(89 + range * 0.618, 9);
    expect(t.tp1).toBeCloseTo(89 + range * TR_FIBO_TP[0], 9);
    expect(t.tp2).toBeCloseTo(89 + range * TR_FIBO_TP[1], 9);
    expect(t.tp3).toBeCloseTo(89 + range * TR_FIBO_TP[2], 9);
  });

  it('a close below the rising line is a SELL mark (the mirror), stop at the highest high', () => {
    const mirrored = falling(21, 23).map((c) => ({ ...c, open: 200 - c.open, close: 200 - c.close, high: 200 - c.low, low: 200 - c.high }));
    const r = trTrendFibo(mirrored, 2);
    expect(r.signals).toHaveLength(1);
    expect(r.signals[0]).toMatchObject({ direction: 'SELL', index: 21, price: 100 });
    expect(r.trade!.stop).toBe(111);
    expect(r.trade!.tp1).toBeLessThan(r.trade!.entry);
    expect(trTrendFibo(mirrored.slice(0, 22), 2).bullLine).toBeNull();
  });

  it('no signal while the price stays under the line', () => {
    expect(trTrendFibo(falling(200, 25), 2).signals).toEqual([]);
  });

  it('too few candles give nothing', () => {
    const r = trTrendFibo([bar(0, 10)], 7);
    expect(r).toEqual({ bearLine: null, bullLine: null, signals: [], trade: null });
  });
});
