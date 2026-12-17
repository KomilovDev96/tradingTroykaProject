import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KB_CONFIG,
  KB_D1_MS,
  KB_H1_MS,
  KB_M15_MS,
  analyzeKunlikBias,
  closeKbPosition,
  createKunlikBiasState,
  kbBias,
  stepKunlikBias,
  type KbConfig,
  type KunlikBiasInput,
  type KunlikBiasState,
} from '../src/kunlikBias';
import type { Candle } from '../src/types';

const DAY = Date.UTC(2026, 0, 6);

/** One 15-minute candle from the previous close to a new close; the wicks are 0.2 unless given. */
function m15Candle(index: number, open: number, close: number, wick: { high?: number; low?: number } = {}): Candle {
  return { time: DAY + index * KB_M15_MS, open, close, high: wick.high ?? Math.max(open, close) + 0.2, low: wick.low ?? Math.min(open, close) - 0.2 };
}

/** The path of closes after a start price; each candle opens where the last one closed. */
function path(from: number, closes: number[], firstIndex: number): Candle[] {
  const out: Candle[] = [];
  let last = from;
  closes.forEach((close, i) => {
    out.push(m15Candle(firstIndex + i, last, close));
    last = close;
  });
  return out;
}

const hours = (m15: Candle[]): Candle[] => {
  const out: Candle[] = [];
  for (let i = 0; i + 4 <= m15.length; i += 4) {
    const g = m15.slice(i, i + 4);
    out.push({ time: g[0].time - (g[0].time % KB_H1_MS), open: g[0].open, close: g[3].close, high: Math.max(...g.map((c) => c.high)), low: Math.min(...g.map((c) => c.low)) });
  }
  return out;
};

/** Sixteen quiet days (range ~25) and the previous day: bearish, 125 → 100 low, closing 105. */
function dailies(prev: Partial<Candle> = {}): Candle[] {
  const out: Candle[] = [];
  for (let k = 17; k >= 2; k--) out.push({ time: DAY - k * KB_D1_MS, open: 110, high: 122, low: 98, close: 112 });
  out.push({ time: DAY - KB_D1_MS, open: 120, high: 125, low: 100, close: 105, ...prev });
  return out;
}

/**
 * BUY day. Hours 0–1: a drop under the previous low (the extreme 95 is made by the candle 7, the POI, its body top 97.2);
 * hours 2–3: a rise to 112 (above EQ = 110); then four falling candles and a bullish candle that touches the POI.
 * `last` is the candle that has just closed (index 20).
 */
function scene(last: Partial<Candle> = {}, rise = 112) {
  const drop = [...path(105, [103, 101, 99.5, 98.5, 98, 97.5, 97.2], 0), m15Candle(7, 97.2, 96.6, { low: 95, high: 97.4 })];
  const up = path(96.6, [99, 101.5, 104, 106, 107, 108, 109.5, rise], 8);
  const down = path(rise, [rise - 4, rise - 8, rise - 11, 98.5], 16);
  const candle: Candle = { ...m15Candle(20, 98.5, 101, { low: 96.5, high: 101.2 }), ...last };
  const m15 = [...drop, ...up, ...down, candle];
  return { m15, d1: dailies(), candle };
}

const flip = (c: Candle): Candle => ({ time: c.time, open: 200 - c.open, high: 200 - c.low, low: 200 - c.high, close: 200 - c.close });

const closeOf = (candle: Candle) => candle.time + KB_M15_MS;

/** Two ticks: one while the last candle still forms (so the engine knows where it is), one just after it closed. */
function run(input: { m15: Candle[]; d1: Candle[]; candle: Candle }, extra: Partial<KunlikBiasInput> = {}, state: KunlikBiasState = createKunlikBiasState(), price = 101) {
  const base = { m15: input.m15, h1: hours(input.m15), d1: input.d1, currentPrice: price, ...extra };
  const first = stepKunlikBias(state, { ...base, currentTime: input.candle.time + 60_000 });
  return stepKunlikBias(first.state, { ...base, currentTime: closeOf(input.candle) + 1000 });
}

describe('Kunlik Bias: floor 1 and 2 (the bias and the equilibrium)', () => {
  it('finds the bias: bearish previous day, its low taken by the shadow, price back above it', () => {
    const { m15, d1 } = scene();
    const bias = kbBias(d1, m15, hours(m15), 101, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG);
    expect(bias).not.toBeNull();
    expect(bias!.direction).toBe('BUY');
    expect(bias!.sweepLevel).toBe(100);
    expect(bias!.extreme).toBe(95);
    expect(bias!.structure).toBe(125);
    expect(bias!.eq).toBe(110);
    expect(bias!.shadow).toBe(5);
    expect(bias!.shadowOk).toBe(true);
    expect(bias!.shadowDone).toBe(true);
    expect(bias!.exhausted).toBe(false);
    expect(bias!.poi).toMatchObject({ time: m15[7].time, extreme: 95, edge: 97.2 });
  });

  it('has no bias when today did not take the previous low', () => {
    const { m15 } = scene();
    expect(kbBias(dailies({ low: 90 }), m15, hours(m15), 101, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG)).toBeNull();
  });

  it('has no bias while the price is still under the swept low', () => {
    const { m15, d1 } = scene();
    expect(kbBias(d1, m15, hours(m15), 99, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG)).toBeNull();
  });

  it('a bullish previous day gives the SELL bias (the mirror)', () => {
    const { m15, d1 } = scene();
    const bias = kbBias(d1.map(flip), m15.map(flip), hours(m15).map(flip), 99, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG);
    expect(bias).toMatchObject({ direction: 'SELL', sweepLevel: 100, extreme: 105, structure: 75, eq: 90, shadowOk: true, shadowDone: true });
  });

  it('a shadow deeper than the limit is flagged: the move is used up', () => {
    const { m15, d1 } = scene();
    const bias = kbBias(d1, m15, hours(m15), 101, closeOf(m15[20]) + 1000, { ...DEFAULT_KB_CONFIG, maxShadowAtr: 0.1 });
    expect(bias!.shadowOk).toBe(false);
  });

  it('the shadow is not done while the last closed hour is under EQ', () => {
    const { m15, d1 } = scene({}, 108);
    const bias = kbBias(d1, m15, hours(m15), 101, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG);
    expect(bias!.shadowDone).toBe(false);
  });

  it('the setup is exhausted when the price already reached the structure', () => {
    const { m15, d1 } = scene();
    const bias = kbBias(d1, m15, hours(m15), 126, closeOf(m15[20]) + 1000, DEFAULT_KB_CONFIG);
    expect(bias!.exhausted).toBe(true);
  });
});

describe('Kunlik Bias: floor 3 (the entry)', () => {
  it('buys: a falling series, a touch of the POI, a bullish candle closed above it', () => {
    const scn = scene();
    const { output } = run(scn);
    expect(output.events).toHaveLength(1);
    const e = output.events[0];
    expect(e.type).toBe('SIGNAL_CONFIRMED');
    if (e.type !== 'SIGNAL_CONFIRMED') return;
    expect(e.position.direction).toBe('BUY');
    expect(e.position.entryPrice).toBe(101);
    expect(e.position.takeProfit).toBe(125);
    expect(e.position.stopLoss).toBeLessThan(95);
    expect(e.position.stopLoss).toBeGreaterThan(92);
    expect(e.position.signalTime).toBe(scn.candle.time);
    expect(e.signalId).toBe(`${scn.candle.time}-BUY`);
    expect(output.phase).toBe('BUY_ACTIVE');
    expect(output.analysis.watch.done).toEqual([true, true, true, true, true]);
  });

  it('sells on the mirrored day', () => {
    const scn = scene();
    const mirrored = { m15: scn.m15.map(flip), d1: scn.d1.map(flip), candle: flip(scn.candle) };
    const { output } = run(mirrored, {}, createKunlikBiasState(), 99);
    const e = output.events[0];
    expect(e?.type).toBe('SIGNAL_CONFIRMED');
    if (e?.type !== 'SIGNAL_CONFIRMED') return;
    expect(e.position).toMatchObject({ direction: 'SELL', entryPrice: 99, takeProfit: 75 });
    expect(e.position.stopLoss).toBeGreaterThan(105);
  });

  it('does not enter when the hour has not closed above EQ', () => {
    const { output } = run(scene({}, 108));
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[1]).toBe(false);
  });

  it('does not enter on a bearish candle', () => {
    const { output } = run(scene({ open: 101, close: 98.5, high: 101.2, low: 96.5 }));
    expect(output.events).toHaveLength(0);
  });

  it('does not enter when the candle closes back inside the POI', () => {
    const { output } = run(scene({ open: 98.5, close: 96.8, high: 99, low: 96.5 }));
    expect(output.events).toHaveLength(0);
  });

  it('does not enter when the candle never reached the POI', () => {
    const { output } = run(scene({ open: 98.5, close: 101, high: 101.2, low: 98.4 }));
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[2]).toBe(false);
  });

  it('a new low under the POI makes that candle the new POI: no entry on it', () => {
    const { output } = run(scene({ low: 94, open: 98.5, close: 101 }));
    expect(output.events).toHaveLength(0);
  });

  it('does not enter without a falling series before the candle', () => {
    const scn = scene();
    // The four candles before the entry candle rise instead of falling.
    const calm = [...scn.m15.slice(0, 16), ...path(112, [112.5, 113, 113.4, 98.5], 16), scn.candle];
    const { output } = run({ ...scn, m15: calm });
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[2]).toBe(false);
  });

  it('does not enter when the reward is under minRr', () => {
    const { output } = run(scene(), { config: { minRr: 10 } as Partial<KbConfig> });
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[4]).toBe(false);
  });

  it('does not enter on a candle that closed before the app was watching', () => {
    const scn = scene();
    const base = { m15: scn.m15, h1: hours(scn.m15), d1: scn.d1, currentPrice: 101, currentTime: closeOf(scn.candle) + 1000 };
    expect(stepKunlikBias(createKunlikBiasState(), base).output.events).toHaveLength(0);
  });

  it('does not enter while news is due or the strategy is paused', () => {
    expect(run(scene(), { newsBlocked: true }).output.events).toHaveLength(0);
    expect(run(scene(), { paused: true }).output.events).toHaveLength(0);
  });

  it('one entry per direction per day', () => {
    const scn = scene();
    const day = Math.floor(scn.candle.time / KB_D1_MS) * KB_D1_MS;
    const state: KunlikBiasState = { ...createKunlikBiasState(), lastEntry: { direction: 'BUY', day } };
    expect(run(scn, {}, state).output.events).toHaveLength(0);
  });

  it('one position at a time', () => {
    const first = run(scene()).state;
    const scn = scene();
    const again = stepKunlikBias(first, { m15: scn.m15, h1: hours(scn.m15), d1: scn.d1, currentPrice: 102, currentTime: closeOf(scn.candle) + 2000 });
    expect(again.output.events).toHaveLength(0);
    expect(again.output.position).not.toBeNull();
  });
});

describe('Kunlik Bias: the position', () => {
  const open = () => run(scene());

  it('closes at the target', () => {
    const scn = scene();
    const { state } = open();
    const { output } = stepKunlikBias(state, { m15: scn.m15, h1: hours(scn.m15), d1: scn.d1, currentPrice: 125.5, currentTime: closeOf(scn.candle) + 60_000 });
    const e = output.events[0];
    expect(e).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT', direction: 'BUY' });
    expect(output.position).toBeNull();
  });

  it('closes at the stop', () => {
    const scn = scene();
    const { state } = open();
    const { output } = stepKunlikBias(state, { m15: scn.m15, h1: hours(scn.m15), d1: scn.d1, currentPrice: 90, currentTime: closeOf(scn.candle) + 60_000 });
    expect(output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
  });

  it('can be closed by hand at the current price', () => {
    const { state } = open();
    const { state: next, event } = closeKbPosition(state, 103, 1);
    expect(next.activePosition).toBeNull();
    expect(event).toMatchObject({ type: 'POSITION_CLOSED', reason: 'MANUAL', pnlPoints: 2 });
  });

  it('analysis alone does not change anything and reports the bias', () => {
    const scn = scene();
    const a = analyzeKunlikBias({ m15: scn.m15, h1: hours(scn.m15), d1: scn.d1, currentPrice: 101, currentTime: closeOf(scn.candle) + 1000 });
    expect(a.bias?.direction).toBe('BUY');
    expect(a.watch.direction).toBe('BUY');
  });
});
