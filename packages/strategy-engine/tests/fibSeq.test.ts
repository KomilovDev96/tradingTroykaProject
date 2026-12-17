import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { fibSeqSwing } from '../src/fibSeq';

const bar = (i: number, high: number, low: number): Candle => ({ time: i * 60_000, open: (high + low) / 2, close: (high + low) / 2, high, low });

/** A fall from 200 to 100 (candles 0..9), then a rise to 210 (candles 10..19), then a small pull-back. */
function series(): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < 10; i++) out.push(bar(i, 200 - i * 10, 190 - i * 10)); // lows fall to 100 at i=9
  for (let i = 10; i < 20; i++) out.push(bar(i, 110 + (i - 9) * 10, 100 + (i - 9) * 10)); // highs rise to 210 at i=19
  out.push(bar(20, 205, 195));
  return out;
}

describe('fibSeqSwing', () => {
  const r = fibSeqSwing(series(), 10);

  it('builds an alternating zigzag ending at the last extremes', () => {
    for (let i = 1; i < r.points.length; i++) expect(r.points[i].kind).not.toBe(r.points[i - 1].kind);
    expect(r.to?.kind).toBe('HIGH');
    expect(r.to?.price).toBe(210);
    expect(r.from?.kind).toBe('LOW');
    expect(r.from?.price).toBe(100);
    expect(r.direction).toBe('UP');
  });

  it('cuts the leg into 21 steps and puts the levels on the Fibonacci numbers', () => {
    const step = (210 - 100) / 21;
    expect(r.levels.map((l) => l.n)).toEqual([0, 1, 2, 3, 5, 8, 13, 21]);
    expect(r.levels[0].price).toBeCloseTo(100, 9);
    expect(r.levels[4].price).toBeCloseTo(100 + 5 * step, 9);
    expect(r.levels[7].price).toBeCloseTo(210, 9);
  });

  it('counts the candles of the leg that crossed each level', () => {
    // The level at 13 steps is 100 + 13 * 110/21 = 168.1; candles from the low (index 9) up to the end that span it:
    const level = r.levels[6];
    const candles = series();
    const expected = candles.slice(9).filter((c) => c.high > level.price && c.low < level.price).length;
    expect(level.retests).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it('a down leg counts from the high downwards', () => {
    const down = fibSeqSwing([...series(), ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => bar(21 + i, 200 - i * 12, 190 - i * 12))], 10);
    expect(down.direction).toBe('DOWN');
    expect(down.levels[0].price).toBeCloseTo(down.from!.price, 9);
    expect(down.levels[7].price).toBeCloseTo(down.to!.price, 9);
    expect(down.levels[1].price).toBeLessThan(down.levels[0].price);
  });

  it('too few candles give no leg', () => {
    const r2 = fibSeqSwing([bar(0, 10, 9)], 5);
    expect(r2.direction).toBeNull();
    expect(r2.levels).toEqual([]);
  });
});
