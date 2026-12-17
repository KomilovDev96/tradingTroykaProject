import { beforeEach, describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { clearZtCache, closeZtPosition, createZtState, h4Structure, stepZonaTroyka, troikaAt, ZT_H1_MS, ZT_H4_MS, ZT_M5_MS, ZT_PIVOT, ztStopAt, type ZtInput } from '../src/zonaTroyka';

const bar = (time: number, open: number, close: number, high = Math.max(open, close) + 0.5, low = Math.min(open, close) - 0.5): Candle => ({ time, open, close, high, low });

/** 4-hour candles: a calm 100 range with a high pivot (120, lower than the earlier 140) and a low pivot (80, lower than the earlier 90): a down trend. */
function h4Down(): Candle[] {
  const out: Candle[] = [];
  const n = 150;
  for (let i = 0; i < n; i++) {
    let high = 102;
    let low = 98;
    if (i === 30) { high = 140; }
    if (i === 40) { low = 90; }
    if (i === 80) { high = 120; }
    if (i === 90) { low = 80; }
    out.push({ time: i * ZT_H4_MS, open: 100, close: 100, high, low });
  }
  return out;
}

beforeEach(() => clearZtCache());

describe('4-hour structure', () => {
  it('finds the pivots, the zones and a down trend', () => {
    const s = h4Structure(h4Down());
    expect(s.trend).toBe('DOWN');
    expect(s.zones.filter((z) => z.kind === 'HIGH').map((z) => z.top)).toEqual([140, 120]);
    expect(s.zones.filter((z) => z.kind === 'LOW').map((z) => z.bottom)).toEqual([90, 80]);
    const z = s.zones.find((x) => x.top === 120)!;
    expect(z.bottom).toBeLessThan(120);
  });

  it('no trend when the highs fall but the lows rise', () => {
    clearZtCache();
    const c = h4Down().map((x, i) => (i === 90 ? { ...x, low: 95 } : x));
    expect(h4Structure(c).trend).toBeNull();
  });
});

describe('troika', () => {
  it('exactly three candles of one colour, the first of the run', () => {
    const t = (o: number, c: number, i: number) => bar(i * ZT_M5_MS, o, c);
    const down = [t(10, 11, 0), t(11, 10, 1), t(10, 9, 2), t(9, 8, 3)];
    expect(troikaAt(down)).toMatchObject({ direction: 'SELL', startTime: ZT_M5_MS });
    expect(troikaAt([...down, t(8, 7, 4)])).toBeNull();
    expect(troikaAt(down.slice(0, 3))).toBeNull();
  });
});

describe('Zona + Troyka', () => {
  const h4 = h4Down();
  const now0 = 150 * ZT_H4_MS; // after all 4-hour candles
  /** 5-minute candles: a down run of three starting at 119 (inside the zone 120 - w .. 120) closing at the minute `now`. */
  function m5Run(startOpen: number, down = true): Candle[] {
    const out: Candle[] = [];
    for (let i = 0; i < 6; i++) out.push(bar(now0 - (9 - i) * ZT_M5_MS, startOpen, startOpen)); // flat
    const sign = down ? -1 : 1;
    for (let i = 0; i < 3; i++) out.push(bar(now0 - (3 - i) * ZT_M5_MS, startOpen + sign * i, startOpen + sign * (i + 1)));
    return out;
  }
  const input = (m5: Candle[], extra: Partial<ZtInput> = {}): ZtInput => ({ currentPrice: 116, currentTime: now0 + 5000, m5, h1: [], h4, dailySpeed: 30, ...extra });
  const warm = (m5: Candle[]) => stepZonaTroyka(createZtState(), input(m5.slice(0, 8), { currentTime: now0 - ZT_M5_MS + 5000 }));

  it('sells a down troika that starts in a zone, with the stop above the first candle and the step of a third of the daily range', () => {
    const m5 = m5Run(119.5);
    const r = stepZonaTroyka(warm(m5).state, input(m5));
    expect(r.output.positions).toHaveLength(1);
    const p = r.output.positions[0];
    expect(p).toMatchObject({ direction: 'SELL', timeframe: 'M5', entryPrice: 116, step: 10 });
    expect(p.stopLoss).toBeCloseTo(m5[6].high + 1, 9);
    expect(r.output.events[0]).toMatchObject({ type: 'SIGNAL_CONFIRMED' });
  });

  it('does nothing against the trend, outside a zone, with news, paused or on the first tick', () => {
    const up = m5Run(119.5, false);
    expect(stepZonaTroyka(warm(up).state, input(up)).output.positions).toHaveLength(0);
    const away = m5Run(110);
    expect(stepZonaTroyka(warm(away).state, input(away, { currentPrice: 107 })).output.positions).toHaveLength(0);
    const m5 = m5Run(119.5);
    expect(stepZonaTroyka(warm(m5).state, input(m5, { newsBlocked: true })).output.positions).toHaveLength(0);
    expect(stepZonaTroyka(warm(m5).state, input(m5, { paused: true })).output.positions).toHaveLength(0);
    expect(stepZonaTroyka(createZtState(), input(m5)).output.positions).toHaveLength(0);
  });

  it('the stop follows the steps and the position closes only by the stop', () => {
    const m5 = m5Run(119.5);
    let r = stepZonaTroyka(warm(m5).state, input(m5));
    const p = r.output.positions[0];
    const at = (price: number, k: number) => ({ ...input(m5), currentPrice: price, currentTime: now0 + 5000 + k * 1000 });
    r = stepZonaTroyka(r.state, at(116 - 10.5, 1)); // step 1
    expect(r.output.events[0]).toMatchObject({ type: 'STOP_LOSS_MOVED', stage: 1, stopLoss: 116 });
    r = stepZonaTroyka(r.state, at(116 - 20.5, 2)); // step 2: the stop goes to the price of step 1
    expect(r.output.positions[0].stopLoss).toBe(106);
    r = stepZonaTroyka(r.state, at(116 - 30.5, 3)); // step 3: the stop goes to the price of step 2
    expect(r.output.positions[0].stopLoss).toBe(96);
    expect(ztStopAt(p, 3)).toBe(96);
    r = stepZonaTroyka(r.state, at(120, 4)); // far beyond the targets of other strategies: no take profit, only the stop
    expect(r.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
    expect(r.output.events[0]).toMatchObject({ pnlPoints: -4 + 0 });
    expect(r.output.positions).toHaveLength(0);
  });

  it('manual close frees one position or all', () => {
    const m5 = m5Run(119.5);
    const r = stepZonaTroyka(warm(m5).state, input(m5));
    const one = closeZtPosition(r.state, r.output.positions[0].signalId, 115, now0 + 9000);
    expect(one.state.positions).toHaveLength(0);
    expect(one.events[0]).toMatchObject({ reason: 'MANUAL', pnlPoints: 1 });
  });

  it('H1 troika works the same way', () => {
    const m5 = m5Run(119.5);
    const h1: Candle[] = [];
    for (let i = 0; i < 3; i++) h1.push(bar(now0 - (3 - i) * ZT_H1_MS, 119.5 - i, 118.5 - i));
    const prime = stepZonaTroyka(createZtState(), { ...input(m5), h1: h1.slice(0, 2), currentTime: now0 - 60_000 });
    const r = stepZonaTroyka(prime.state, input(m5.slice(0, 5), { h1 }));
    expect(r.output.positions.map((p) => p.timeframe)).toEqual(['H1']);
    expect(ZT_PIVOT).toBe(20);
  });
});
