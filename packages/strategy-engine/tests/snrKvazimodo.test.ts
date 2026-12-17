import { describe, expect, it } from 'vitest';
import {
  SNR_D1_MS,
  SNR_H1_MS,
  SNR_H4_MS,
  SNR_M15_MS,
  analyzeSnr,
  closeSnrPosition,
  createSnrState,
  stepSnr,
  snrSwings,
  trendOf,
  type SnrInput,
  type SnrState,
} from '../src/snrKvazimodo';
import type { Candle } from '../src/types';

const T = Date.UTC(2026, 0, 6, 12, 0); // close of the last 15-minute candle

const bar = (time: number, open: number, high: number, low: number, close: number): Candle => ({ time, open, high, low, close });

/** A rising zig-zag (higher highs and higher lows), `n` candles ending just before `end`. */
function trend(n: number, ms: number, end: number, down = false): Candle[] {
  const wave = [0, 3, 6, 6, 3, 3];
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const mid = 100 + Math.floor(i / 6) + wave[i % 6];
    const m = down ? 200 - mid : mid;
    out.push(bar(end - (n - i) * ms, m, m + 0.5, m - 0.5, m));
  }
  return out;
}

/** One-hour candles: a fall to a support at 90 (swing low), a rise to a resistance at 106, then a drift down to ~95. */
function hours(patch: (c: Candle[]) => void = () => undefined): Candle[] {
  const mids = [100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 91, 93, 95, 97, 99, 101, 105, 103, 102, 101, 100, 99.5, 99, 98.5, 98, 97.5, 97, 96.5, 96, 95.5];
  const end = Math.floor(T / SNR_H1_MS) * SNR_H1_MS;
  const out = mids.map((m, i) => bar(end - (mids.length - i) * SNR_H1_MS, m, m + 1, m - 1, m));
  out[10] = bar(out[10].time, 91, 92, 90, 91.5); // the support: low 90
  patch(out);
  return out;
}

/** 15-minute candles: a drift down, the order block, the sweep under 90, a return, a pull-back and the rejection (the last one). */
function minutes(lastOverride: Partial<Candle> = {}, sweepLow = 89.5): Candle[] {
  const out: Candle[] = [];
  const n = 31;
  const at = (i: number) => T - (n - i) * SNR_M15_MS;
  for (let i = 0; i < 26; i++) {
    const open = 97 - i * 0.17;
    out.push(bar(at(i), open, open + 0.3, open - 0.5, open - 0.17));
  }
  out.push(bar(at(26), 91.5, 91.6, 90.2, 90.4)); // order block: middle 90.9
  out.push(bar(at(27), 90.4, 91.1, sweepLow, 91.0)); // sweep under 90 and back above it
  out.push(bar(at(28), 91.0, 91.7, 90.95, 91.6));
  out.push(bar(at(29), 91.6, 91.7, 90.9, 91.0));
  out.push({ ...bar(at(30), 91.0, 92.4, 90.7, 92.2), ...lastOverride }); // rejection of the middle
  return out;
}

const flip = (c: Candle): Candle => ({ time: c.time, open: 200 - c.open, high: 200 - c.low, low: 200 - c.high, close: 200 - c.close });

function scene(opts: { h1?: Candle[]; m15?: Candle[]; down?: boolean } = {}) {
  const m15 = opts.m15 ?? minutes();
  const h1 = opts.h1 ?? hours();
  const down = opts.down ?? false;
  return {
    m15,
    h1,
    h4: trend(40, SNR_H4_MS, Math.floor(T / SNR_H4_MS) * SNR_H4_MS, down),
    d1: trend(40, SNR_D1_MS, Math.floor(T / SNR_D1_MS) * SNR_D1_MS, down),
    last: m15[m15.length - 1],
  };
}

type Scene = ReturnType<typeof scene>;

function run(sc: Scene, extra: Partial<SnrInput> = {}, state: SnrState = createSnrState(), price = 92.2) {
  const base = { m15: sc.m15, h1: sc.h1, h4: sc.h4, d1: sc.d1, currentPrice: price, ...extra };
  const first = stepSnr(state, { ...base, currentTime: sc.last.time + 60_000 });
  return stepSnr(first.state, { ...base, currentTime: sc.last.time + SNR_M15_MS + 1000 });
}

const mirror = (sc: Scene): Scene => ({ m15: sc.m15.map(flip), h1: sc.h1.map(flip), h4: sc.h4.map(flip), d1: sc.d1.map(flip), last: flip(sc.last) });

describe('SNR-Kvazimodo: swings and trend', () => {
  it('finds swing lows and highs', () => {
    const lows = snrSwings(hours(), 'low');
    expect(lows.map((s) => s.price)).toContain(90);
    expect(snrSwings(hours(), 'high').map((s) => s.price)).toContain(106);
  });

  it('tells an up trend, a down trend and no trend', () => {
    expect(trendOf(trend(40, SNR_H4_MS, T))).toBe('UP');
    expect(trendOf(trend(40, SNR_H4_MS, T, true))).toBe('DOWN');
    expect(trendOf(hours().slice(0, 8))).toBeNull();
  });
});

describe('SNR-Kvazimodo: the entry', () => {
  it('buys: higher timeframes up, fresh support, sweep and return, order block middle rejected', () => {
    const sc = scene();
    const { output } = run(sc);
    expect(output.events).toHaveLength(1);
    const e = output.events[0];
    expect(e.type).toBe('SIGNAL_CONFIRMED');
    if (e.type !== 'SIGNAL_CONFIRMED') return;
    expect(e.position.direction).toBe('BUY');
    expect(e.position.entryPrice).toBe(92.2);
    expect(e.position.takeProfit).toBe(106);
    expect(e.position.stopLoss).toBeLessThan(89.5);
    expect(e.position.stopLoss).toBeGreaterThan(88.5);
    expect(e.position.signalTime).toBe(sc.last.time);
    expect(output.analysis.watch.done).toEqual([true, true, true, true, true, true]);
    expect(output.analysis.candidate).toMatchObject({ level: 90, sweepExtreme: 89.5, stage: 5 });
  });

  it('sells on the mirrored market', () => {
    const { output } = run(mirror(scene()), {}, createSnrState(), 200 - 92.2);
    const e = output.events[0];
    expect(e?.type).toBe('SIGNAL_CONFIRMED');
    if (e?.type !== 'SIGNAL_CONFIRMED') return;
    expect(e.position).toMatchObject({ direction: 'SELL', takeProfit: 94 });
    expect(e.position.stopLoss).toBeGreaterThan(110.5);
  });

  it('does nothing when the daily and 4-hour trends disagree', () => {
    const sc = scene();
    const { output } = run({ ...sc, d1: trend(40, SNR_D1_MS, Math.floor(T / SNR_D1_MS) * SNR_D1_MS, true) });
    expect(output.events).toHaveLength(0);
    expect(output.analysis.bias).toBeNull();
    expect(output.analysis.watch.done[0]).toBe(false);
  });

  it('does nothing against the higher timeframe direction', () => {
    const { output } = run(scene({ down: true }));
    expect(output.events).toHaveLength(0);
    expect(output.analysis.bias).toBe('SELL');
  });

  it('a level that a body closed under is dead', () => {
    const { output } = run(scene({ h1: hours((c) => { c[20] = bar(c[20].time, 98, 98.5, 88, 89); }) }));
    expect(output.events).toHaveLength(0);
    expect(output.analysis.candidate?.level).not.toBe(90);
  });

  it('a level touched too many times is not fresh', () => {
    const touched = hours((c) => {
      for (const i of [24, 25, 26, 27]) c[i] = bar(c[i].time, 95, 96, 90.05, 94);
    });
    const { output } = run(scene({ h1: touched }));
    expect(output.events).toHaveLength(0);
  });

  it('needs a sweep: a wick that never went under the level gives no entry', () => {
    const { output } = run(scene({ m15: minutes({}, 90.3) }));
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[2]).toBe(false);
  });

  it('needs the rejection candle to be bullish and to close over the middle', () => {
    expect(run(scene({ m15: minutes({ open: 92.2, close: 91.0, high: 92.4, low: 90.7 }) })).output.events).toHaveLength(0);
    expect(run(scene({ m15: minutes({ low: 91.6, open: 91.7, close: 92.2 }) })).output.events).toHaveLength(0);
  });

  it('is refused when the reward is under minRr', () => {
    const { output } = run(scene(), { config: { minRr: 50 } });
    expect(output.events).toHaveLength(0);
    expect(output.analysis.watch.done[5]).toBe(false);
  });

  it('does not enter on a candle that closed before the app was watching', () => {
    const sc = scene();
    const out = stepSnr(createSnrState(), { m15: sc.m15, h1: sc.h1, h4: sc.h4, d1: sc.d1, currentPrice: 92.2, currentTime: sc.last.time + SNR_M15_MS + 1000 });
    expect(out.output.events).toHaveLength(0);
  });

  it('does not enter while news is due or paused, and not twice at the same level', () => {
    expect(run(scene(), { newsBlocked: true }).output.events).toHaveLength(0);
    expect(run(scene(), { paused: true }).output.events).toHaveLength(0);
    const sc = scene();
    const state: SnrState = { ...createSnrState(), lastEntry: { direction: 'BUY', levelTime: snrSwings(sc.h1, 'low').find((w) => w.price === 90)!.time, time: sc.last.time } };
    expect(run(sc, {}, state).output.events).toHaveLength(0);
  });
});

describe('SNR-Kvazimodo: the position', () => {
  it('closes at the target, at the stop, and by hand', () => {
    const sc = scene();
    const { state } = run(sc);
    const input = { m15: sc.m15, h1: sc.h1, h4: sc.h4, d1: sc.d1, currentTime: sc.last.time + 60_000 + SNR_M15_MS };
    expect(stepSnr(state, { ...input, currentPrice: 106.5 }).output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT' });
    expect(stepSnr(state, { ...input, currentPrice: 88 }).output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
    const { state: next, event } = closeSnrPosition(state, 93.2, 1);
    expect(next.activePosition).toBeNull();
    expect(event).toMatchObject({ reason: 'MANUAL', pnlPoints: 1 });
  });

  it('analysis alone reports the bias', () => {
    const sc = scene();
    const a = analyzeSnr({ m15: sc.m15, h1: sc.h1, h4: sc.h4, d1: sc.d1, currentPrice: 92.2, currentTime: sc.last.time + SNR_M15_MS + 1000 });
    expect(a.bias).toBe('BUY');
    expect(a.d1).toBe('UP');
    expect(a.h4).toBe('UP');
  });
});

describe('Bias-SNR: the Daily Bias gives the direction', () => {
  /** The previous day is bearish and made its low at 91; today's sweep went to 89.5 and the price is back above 91. */
  const withBias = (sc: Scene, prev: Partial<Candle> = {}): Scene => {
    const d1 = sc.d1.slice(0, -1);
    d1.push({ ...bar(Math.floor(T / SNR_D1_MS) * SNR_D1_MS - SNR_D1_MS, 100, 108, 91, 93), ...prev });
    return { ...sc, d1 };
  };

  it('enters on the SNR setup in the direction of the daily bias, whatever the trends say', () => {
    const sc = withBias(scene({ down: true }));
    const { output } = run(sc, { mode: 'BIAS_SNR' });
    expect(output.events).toHaveLength(1);
    expect(output.events[0]).toMatchObject({ type: 'SIGNAL_CONFIRMED', position: { direction: 'BUY', takeProfit: 106 } });
    expect(output.analysis.daily?.direction).toBe('BUY');
  });

  it('plain SNR on the same market does not trade (trends disagree with the setup)', () => {
    expect(run(withBias(scene({ down: true }))).output.events).toHaveLength(0);
  });

  it('takes no SNR setup against the daily bias', () => {
    // A bullish previous day whose high was taken gives SELL: the BUY setup is ignored.
    const sc = withBias(scene(), { open: 91, close: 108, high: 108, low: 90.9 });
    const { output } = run(sc, { mode: 'BIAS_SNR' });
    expect(output.events).toHaveLength(0);
    expect(output.analysis.bias).not.toBe('BUY');
  });

  it('has no direction without a daily bias', () => {
    const { output } = run(withBias(scene(), { low: 80 }), { mode: 'BIAS_SNR' });
    expect(output.analysis.bias).toBeNull();
    expect(output.events).toHaveLength(0);
  });
});
