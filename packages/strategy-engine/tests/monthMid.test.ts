import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { closeMmPosition, createMmState, MM_H1_MS, mmLevels, mmStateWith, mmTrailingStop, mmZoneAt, stepMonthMid, type MmLevels, type MmPosition, type MmState } from '../src/monthMid';

const H = MM_H1_MS;
const T0 = Date.UTC(2026, 4, 1); // 1 May 2026, 00:00 UTC

const candle = (time: number, open: number, close: number, high = Math.max(open, close) + 1, low = Math.min(open, close) - 1): Candle => ({ time, open, high, low, close });

/** A month of flat 1-hour candles around 2000 with two clear peaks and two clear troughs. */
function monthCandles(): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < 15 * 24; i++) {
    const time = T0 + i * H;
    let high = 2002;
    let low = 1998;
    if (i === 3 * 24 + 5) high = 2100; // max1, 3 May 05:00
    if (i === 9 * 24 + 5) high = 2080; // max2, 9 May 05:00 (more than 24 h away)
    if (i === 4 * 24 + 2) high = 2090; // next to max1 (within 24 h of it): must be ignored as a second maximum
    if (i === 6 * 24 + 12) low = 1900; // min1
    if (i === 12 * 24 + 12) low = 1920; // min2
    if (i === 6 * 24 + 15) low = 1910; // within 24 h of min1: ignored
    out.push({ time, open: 2000, close: 2000.5, high, low });
  }
  return out;
}

describe('mmLevels', () => {
  const now = Date.UTC(2026, 4, 16, 3);
  const lv = mmLevels(monthCandles(), now) as MmLevels;

  it('finds the first and second extremes (the second one is a separate peak)', () => {
    expect(lv.max1).toBe(2100);
    expect(lv.min1).toBe(1900);
    expect(lv.max2).toBe(2080);
    expect(lv.min2).toBe(1920);
  });

  it('builds the two midpoints and the demand levels', () => {
    expect(lv.half).toBe(2000);
    expect(lv.quarter).toBe((2100 + 2080 + 1900 + 1920) / 4);
    expect(lv.range).toBe(200);
    expect(lv.price).toBe(2000.5);
    expect(lv.upper).toBe(2200.5);
    expect(lv.lower).toBe(1800.5);
  });

  it('does not exist before the end of the analysis day', () => {
    expect(mmLevels(monthCandles(), Date.UTC(2026, 4, 15, 20))).toBeNull();
  });

  it('is null when the candles do not reach the 1st of the month', () => {
    expect(mmLevels(monthCandles().filter((c) => c.time >= T0 + 10 * 24 * H), now)).toBeNull();
  });

  it('knows the zone a run stands at', () => {
    expect(mmZoneAt(lv, 1995, 2003)).toBe('HALF');
    expect(mmZoneAt(lv, 2050, 2060)).toBeNull();
    expect(mmZoneAt(lv, 2196, 2198)).toBe('UPPER');
  });
});

describe('mmTrailingStop', () => {
  const buy = { direction: 'BUY' as const, entryPrice: 100 };
  it('steps 10 → breakeven, 20 → +10, 30 → +20', () => {
    expect(mmTrailingStop(buy, 109.9)).toBeNull();
    expect(mmTrailingStop(buy, 110)).toBe(100);
    expect(mmTrailingStop(buy, 125)).toBe(110);
    expect(mmTrailingStop(buy, 131)).toBe(120);
  });
  it('mirrors for SELL', () => {
    const sell = { direction: 'SELL' as const, entryPrice: 100 };
    expect(mmTrailingStop(sell, 90)).toBe(100);
    expect(mmTrailingStop(sell, 79)).toBe(90);
    expect(mmTrailingStop(sell, 69)).toBe(80);
  });
});

describe('stepMonthMid', () => {
  // Levels from the month above; the three candles are built at the HALF zone (2000).
  const base = monthCandles();
  const day16 = Date.UTC(2026, 4, 16);
  const tripleAt = (open: number, dir: 1 | -1, start: number): Candle[] =>
    [0, 1, 2].map((i) => {
      const o = open + dir * i * 2;
      return candle(start + i * H, o, o + dir * 2, o + dir * 2.5, o - dir * 0.5 - (dir === 1 ? 0 : -1));
    });
  const run = (candles: Candle[], upTo: number, price: number, state: MmState = createMmState()) => {
    // First tick before the triple: remembers where it is; then the tick after the third candle closes.
    const first = stepMonthMid(state, { currentPrice: price, currentTime: upTo - 3 * H - 60_000, h1: candles });
    return stepMonthMid(first.state, { currentPrice: price, currentTime: upTo + 5_000, h1: candles });
  };

  it('three bullish candles at a zone open a BUY with the stop under the first candle and the target at the upper level', () => {
    const start = day16 + 2 * H;
    const triple = [candle(start, 1998, 2000, 2000.5, 1997), candle(start + H, 2000, 2002, 2002.5, 1999.5), candle(start + 2 * H, 2002, 2004, 2004.5, 2001.5)];
    const candles = [...base, ...triple];
    const { output } = run(candles, start + 3 * H, 2004);
    const signal = output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
    expect(signal).toBeDefined();
    const p = output.position as MmPosition;
    expect(p.direction).toBe('BUY');
    expect(p.entryPrice).toBe(2004);
    expect(p.stopLoss).toBe(1997);
    expect(p.takeProfit).toBe(2200.5);
    expect(p.zone).toBe('HALF');
    expect(output.openPositions).toBe(1);
  });

  it('three bearish candles at a zone open a SELL with the stop over the first candle and the target at the lower level', () => {
    const start = day16 + 2 * H;
    const triple = [candle(start, 2004, 2002, 2004.5, 2001.5), candle(start + H, 2002, 2000, 2002.5, 1999.5), candle(start + 2 * H, 2000, 1998, 2000.5, 1997.5)];
    const { output } = run([...base, ...triple], start + 3 * H, 1998);
    const p = output.position as MmPosition;
    expect(p.direction).toBe('SELL');
    expect(p.stopLoss).toBe(2004.5);
    expect(p.takeProfit).toBe(1800.5);
  });

  it('a triple away from every zone is ignored', () => {
    const start = day16 + 2 * H;
    const triple = [candle(start, 2050, 2052), candle(start + H, 2052, 2054), candle(start + 2 * H, 2054, 2056)];
    const { output } = run([...base, ...triple], start + 3 * H, 2056);
    expect(output.openPositions).toBe(0);
  });

  it('does nothing before the analysis day is over', () => {
    const start = Date.UTC(2026, 4, 14, 2);
    const triple = [candle(start, 1998, 2000), candle(start + H, 2000, 2002), candle(start + 2 * H, 2002, 2004)];
    const { output } = run([...base.filter((c) => c.time < start), ...triple], start + 3 * H, 2004);
    expect(output.levels).toBeNull();
    expect(output.openPositions).toBe(0);
  });

  it('a late triple (the service was down) is not entered', () => {
    const start = day16 + 2 * H;
    const triple = [candle(start, 1998, 2000), candle(start + H, 2000, 2002), candle(start + 2 * H, 2002, 2004)];
    const candles = [...base, ...triple];
    const first = stepMonthMid(createMmState(), { currentPrice: 2004, currentTime: start + 3 * H - 60_000, h1: candles });
    const late = stepMonthMid(first.state, { currentPrice: 2004, currentTime: start + 3 * H + 30 * 60_000, h1: candles });
    expect(late.output.openPositions).toBe(0);
  });

  it('four bullish candles in a row are one signal, a second triple opens another position while the first runs', () => {
    const start = day16 + 2 * H;
    const six = Array.from({ length: 6 }, (_, i) => candle(start + i * H, 1998 + i * 0.5, 1998.5 + i * 0.5, 2000 + i * 0.5, 1997 + i * 0.5));
    const candles = [...base, ...six];
    let state = stepMonthMid(createMmState(), { currentPrice: 1998, currentTime: start + 1, h1: candles.slice(0, base.length) }).state;
    let signals = 0;
    for (let n = 1; n <= 6; n++) {
      const r = stepMonthMid(state, { currentPrice: 2000, currentTime: start + n * H + 5_000, h1: candles });
      state = r.state;
      signals += r.output.events.filter((e) => e.type === 'SIGNAL_CONFIRMED').length;
    }
    expect(signals).toBe(2);
    expect(state.positions).toHaveLength(2);
  });

  it('trails the stop and closes by the stop or by the target', () => {
    const pos: MmPosition = { signalId: 's', direction: 'BUY', entryPrice: 2000, stopLoss: 1990, initialStopLoss: 1990, takeProfit: 2100, signalTime: 0, confirmationTime: 0, zone: 'HALF' };
    const state = mmStateWith(createMmState(), pos);
    const input = { currentTime: day16 + 10 * H, h1: base };
    const up = stepMonthMid(state, { ...input, currentPrice: 2012 });
    expect(up.output.events[0]).toMatchObject({ type: 'STOP_LOSS_MOVED', stopLoss: 2000 });
    const stopped = stepMonthMid(up.state, { ...input, currentPrice: 1999 });
    expect(stopped.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
    expect(stopped.state.positions).toHaveLength(0);
    const hit = stepMonthMid(state, { ...input, currentPrice: 2100 });
    expect(hit.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT', pnlPoints: 100 });
  });

  it('a manual close removes only that position', () => {
    const a: MmPosition = { signalId: 'a', direction: 'BUY', entryPrice: 2000, stopLoss: 1990, initialStopLoss: 1990, takeProfit: null, signalTime: 0, confirmationTime: 0, zone: 'HALF' };
    const b = { ...a, signalId: 'b' };
    const state = mmStateWith(mmStateWith(createMmState(), a), b);
    const { state: next, event } = closeMmPosition(state, 'a', 2005, 1);
    expect(next.positions.map((p) => p.signalId)).toEqual(['b']);
    expect(event).toMatchObject({ reason: 'MANUAL', pnlPoints: 5 });
  });
});
