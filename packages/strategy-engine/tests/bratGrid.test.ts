import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { BG_TIMEFRAME_MS, buildGrid, calcPositionSize, calcSlDistance, createBgState, detectPattern, stepBratGrid, touchedLevel, updateGrid, BG_DEFAULT_CONFIG } from '../src/bratGrid';

const F = BG_TIMEFRAME_MS;
const T0 = Date.UTC(2026, 4, 5, 8); // 08:00 UTC, a half-hour boundary
const at = (i: number) => T0 + i * F;
const bar = (i: number, open: number, close: number, high: number, low: number): Candle => ({ time: at(i), open, close, high, low });
const cfg = { stepMode: 'manual' as const, step: 10, divisions: 4, extension: 1 };

describe('buildGrid', () => {
  it('cuts 2·step into equal parts and extends beyond the borders', () => {
    const g = buildGrid(2000, 10, 4, 1);
    expect(g.lower).toBe(1990);
    expect(g.upper).toBe(2010);
    expect(g.levels).toEqual([1985, 1990, 1995, 2000, 2005, 2010, 2015]);
  });
  it('divisions and extension are free parameters', () => {
    const g = buildGrid(100, 6, 3, 2);
    expect(g.levels).toHaveLength(3 + 1 + 4);
    expect(g.levels[2]).toBeCloseTo(94);
    expect(g.levels.at(-3)).toBeCloseTo(106);
  });
});

describe('updateGrid', () => {
  const flat = Array.from({ length: 8 }, (_, i) => bar(i, 2000, 2000, 2001, 1999));
  it('builds the grid from the close at the half-hour boundary and keeps it until the next one', () => {
    const now = at(8); // 10:00
    const g = updateGrid(null, flat, 2000, now, { ...BG_DEFAULT_CONFIG, ...cfg })!;
    expect(g.center).toBe(2000);
    expect(updateGrid(g, flat, 2001, now + 5 * 60_000, { ...BG_DEFAULT_CONFIG, ...cfg })).toBe(g);
    expect(updateGrid(g, flat, 2001, now + 31 * 60_000, { ...BG_DEFAULT_CONFIG, ...cfg })).not.toBe(g);
  });
  it('rebuilds at once when the price runs beyond the outer level', () => {
    const now = at(8);
    const g = updateGrid(null, flat, 2000, now, { ...BG_DEFAULT_CONFIG, ...cfg })!;
    expect(updateGrid(g, flat, 2030, now + 60_000, { ...BG_DEFAULT_CONFIG, ...cfg })).not.toBe(g);
  });
});

describe('patterns and levels', () => {
  const grid = buildGrid(2000, 10, 4, 1);
  it('hammer below the centre touches the lower border', () => {
    const candles = [bar(0, 1996, 1994, 1997, 1993), bar(1, 1992, 1993.5, 1993.8, 1988)];
    expect(detectPattern(candles, 1, 'BUY')).toBe('HAMMER');
    expect(touchedLevel(grid, candles[1], 'BUY')).toBe(1990);
  });
  it('bullish engulfing', () => {
    const candles = [bar(0, 1995, 1992, 1995.5, 1991.5), bar(1, 1991.5, 1996, 1996.5, 1991)];
    expect(detectPattern(candles, 1, 'BUY')).toBe('ENGULFING');
  });
  it('shooting star above the centre (mirror)', () => {
    const candles = [bar(0, 2004, 2006, 2006.5, 2003), bar(1, 2008, 2007, 2013, 2006.8)];
    expect(detectPattern(candles, 1, 'SELL')).toBe('SHOOTING_STAR');
    expect(touchedLevel(grid, candles[1], 'SELL')).toBe(2010);
  });
  it('no level on the wrong side of the centre', () => {
    expect(touchedLevel(grid, bar(0, 2004, 2003, 2012, 2002), 'BUY')).toBeNull();
  });
});

describe('stepBratGrid', () => {
  /** 8 flat candles at 2000, then a hammer that wicks through 1990 and closes above it, a tick right after it closed. */
  const scene = () => {
    const candles = Array.from({ length: 8 }, (_, i) => bar(i, 2000, 2000, 2001, 1999));
    candles.push(bar(8, 1993, 1994, 1994.4, 1988));
    return candles;
  };
  it('takes a BUY at the lower border: target = centre, stop beyond the lower border', () => {
    const candles = scene();
    let state = createBgState();
    // The first tick only remembers where the candles are.
    state = stepBratGrid(state, { currentPrice: 2000, currentTime: at(8) + 1000, candles: candles.slice(0, 8), config: cfg }).state;
    const r = stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 1000, candles, config: cfg });
    const p = r.output.position!;
    expect(p.direction).toBe('BUY');
    expect(p.level).toBe(1990);
    expect(p.takeProfit).toBe(2000);
    expect(p.stopLoss).toBeCloseTo(1990 - 1.5, 6);
    expect(p.pattern).toBe('HAMMER');
  });
  it('closes on the target', () => {
    const candles = scene();
    let state = stepBratGrid(createBgState(), { currentPrice: 2000, currentTime: at(8) + 1000, candles: candles.slice(0, 8), config: cfg }).state;
    state = stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 1000, candles, config: cfg }).state;
    const r = stepBratGrid(state, { currentPrice: 2000.5, currentTime: at(9) + 60_000 * 5, candles, config: cfg });
    expect(r.output.events.some((e) => e.type === 'POSITION_CLOSED' && e.reason === 'TAKE_PROFIT')).toBe(true);
  });
  it('news block and a stale candle give no entry', () => {
    const candles = scene();
    const state = stepBratGrid(createBgState(), { currentPrice: 2000, currentTime: at(8) + 1000, candles: candles.slice(0, 8), config: cfg }).state;
    expect(stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 1000, candles, config: cfg, newsBlocked: true }).output.position).toBeNull();
    expect(stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 5 * 60_000, candles, config: cfg }).output.position).toBeNull();
  });
  it('the order book filter blocks an entry without data', () => {
    const candles = scene();
    const state = stepBratGrid(createBgState(), { currentPrice: 2000, currentTime: at(8) + 1000, candles: candles.slice(0, 8), config: cfg }).state;
    const blocked = stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 1000, candles, config: { ...cfg, requireOrderbookConfirmation: true } });
    expect(blocked.output.position).toBeNull();
    const ok = stepBratGrid(state, { currentPrice: 1994, currentTime: at(9) + 1000, candles, config: { ...cfg, requireOrderbookConfirmation: true }, orderBook: { bidVolumeNear: 90, askVolumeNear: 10 } });
    expect(ok.output.position?.direction).toBe('BUY');
  });
});

describe('risk maths', () => {
  it('stop distance is a share of the step: wide > tight', () => {
    expect(calcSlDistance(10, 'tight')).toBeCloseTo(1.5);
    expect(calcSlDistance(10, 'wide')).toBeCloseTo(3.5);
  });
  it('position size loses exactly riskPct at the stop', () => {
    const size = calcPositionSize(10_000, 2, 5, 100);
    expect(size).toBeCloseTo(0.4);
    expect(size * 5 * 100).toBeCloseTo(200);
  });
  it('no size for bad input', () => {
    expect(calcPositionSize(0, 2, 5, 100)).toBe(0);
    expect(calcPositionSize(10_000, 2, 0, 100)).toBe(0);
  });
});
