import { describe, expect, it } from 'vitest';
import {
  analysisDay,
  buildT30Grid,
  createT30State,
  dayAnalytics,
  entryLevel,
  findExtremes,
  findReference,
  referenceDay,
  stepTroika30,
  T30_TIMEFRAME_MS,
  trailT30,
  type T30Position,
  type T30State,
} from '../src/troika30';
import type { Candle } from '../src/types';

const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
/** Tashkent wall time. */
const tk = (s: string) => Date.parse(`${s}+05:00`);
const candle = (time: number, low: number, high: number, open = low): Candle => ({ time, open, high, low, close: open });

describe('reference day', () => {
  it('is three days back, or the Friday before a weekend', () => {
    expect(referenceDay(day('2026-12-21'))).toBe(day('2026-12-18')); // Monday → Friday
    expect(referenceDay(day('2026-12-22'))).toBe(day('2026-12-18')); // Tuesday: Saturday → Friday
    expect(referenceDay(day('2026-12-23'))).toBe(day('2026-12-18')); // Wednesday: Sunday → Friday
    expect(referenceDay(day('2026-12-24'))).toBe(day('2026-12-21'));
  });

  it('starts at 08:00 Tashkent', () => {
    expect(analysisDay(tk('2026-12-22T07:59:00'))).toBe(day('2026-12-21'));
    expect(analysisDay(tk('2026-12-22T08:00:00'))).toBe(day('2026-12-22'));
  });

  it('takes the 12:00 candle and falls back over a missing one', () => {
    const h1 = [candle(tk('2026-12-17T12:00:00'), 100, 107), candle(tk('2026-12-18T12:00:00'), 100, 109)];
    expect(findReference(h1, day('2026-12-22'))?.range).toBe(9);
    expect(findReference(h1.slice(0, 1), day('2026-12-22'))?.range).toBe(7);
  });
});

describe('formulas', () => {
  it('levels: price ± range, then a third of the difference further', () => {
    const g = buildT30Grid(2000, { time: 0, high: 0, low: 0, range: 15 }, 'd', 0);
    expect([g.upper1, g.lower1, g.upper2, g.lower2]).toEqual([2015, 1985, 2025, 1975]);
  });

  it('BUY divides by 2.98, SELL by 3', () => {
    const three = [{ time: 0, price: 100 }, { time: 1, price: 101 }, { time: 2, price: 102 }];
    expect(entryLevel('BUY', three)).toBeCloseTo(303 / 2.98, 10);
    expect(entryLevel('SELL', three)).toBe(101);
  });

  it('finds the three newest formed lows of closed candles', () => {
    const lows = [10, 9, 5, 9, 10, 9, 6, 9, 10, 9, 7, 9, 10, 1];
    const m30 = lows.map((low, i) => candle(i * T30_TIMEFRAME_MS, low, low + 1));
    // The last candle is still forming.
    expect(findExtremes(m30, 'BUY', 13 * T30_TIMEFRAME_MS + 1).map((e) => e.price)).toEqual([7, 6, 5]);
  });

  it('analytics of the day', () => {
    const h1 = [candle(tk('2026-12-22T09:00:00'), 90, 110)];
    expect(dayAnalytics(h1, 100, tk('2026-12-22T10:00:00'))).toEqual({ max: 110, min: 90, mean: 100, range: 20, upperBound: 120, lowerBound: 80 });
  });
});

describe('trailing stop', () => {
  const position = { direction: 'SELL', entryPrice: 2000, stopLoss: 2005, pip: 1, stage: 0 } as T30Position;

  it('+10 → entry, +20 → +10, never back', () => {
    expect(trailT30(position, 1991)).toBe(position);
    const one = trailT30(position, 1990);
    expect(one.stopLoss).toBe(2000);
    const two = trailT30(one, 1979);
    expect(two.stopLoss).toBe(1990);
    expect(trailT30(two, 1995)).toBe(two);
  });
});

describe('stepTroika30', () => {
  const h1 = [candle(tk('2026-12-18T12:00:00'), 2000, 2015), candle(tk('2026-12-22T08:00:00'), 1999, 2001, 2000)];
  // Three formed lows 1990, 1991, 1992.
  const lows = [2000, 1999, 1992, 1999, 2000, 1999, 1991, 1999, 2000, 1999, 1990, 1999, 2000];
  const start = tk('2026-12-22T00:00:00');
  const m30 = lows.map((low, i) => candle(start + i * T30_TIMEFRAME_MS, low, low + 2));
  const run = (state: T30State, price: number, time: string) => stepTroika30(state, { currentPrice: price, currentTime: tk(time), h1, m30, pip: 1 });

  it('fixes 08:00, records level 1, arms BUY and recalculates at level 2', () => {
    let r = run(createT30State(), 2000, '2026-12-22T09:00:00');
    expect(r.output.grid?.lower2).toBe(1975);

    r = run(r.state, 1984, '2026-12-22T09:01:00');
    r = run(r.state, 1983, '2026-12-22T09:02:00');
    expect(r.output.history.filter((h) => h.kind === 'LEVEL1_LOWER')).toHaveLength(1);
    expect(r.output.grid?.fixedPrice).toBe(2000);

    r = run(r.state, 1975, '2026-12-22T09:03:00');
    expect(r.output.setup?.direction).toBe('BUY');
    expect(r.output.setup?.level).toBeCloseTo(5973 / 2.98, 6);
    expect(r.output.grid?.fixedPrice).toBe(1975);
    expect(r.output.position).toBeNull();

  });

  it('opens at the BUY level with a 5-pip stop and books the stop', () => {
    let r = run(createT30State(), 2000, '2026-12-22T09:00:00');
    r = run(r.state, 1975, '2026-12-22T09:03:00');
    const state: T30State = { ...r.state, setup: { ...r.state.setup!, level: 1980 } };
    r = run(state, 1981, '2026-12-22T09:04:00');
    expect(r.output.position).toMatchObject({ direction: 'BUY', entryPrice: 1981, stopLoss: 1976 });
    r = run(r.state, 1976, '2026-12-22T09:05:00');
    expect(r.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', pnlPoints: -5 });
  });

  it('drops the setup at the next 08:00', () => {
    let r = run(createT30State(), 2000, '2026-12-22T09:00:00');
    r = run(r.state, 1975, '2026-12-22T09:03:00');
    r = stepTroika30(r.state, { currentPrice: 1975, currentTime: tk('2026-12-23T08:00:00'), h1, m30, pip: 1 });
    expect(r.output.setup).toBeNull();
    expect(r.output.grid?.day).toBe('2026-12-23');
  });
});
