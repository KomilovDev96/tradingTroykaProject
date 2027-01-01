/**
 * The MetaTrader robots must find the same entries as the site: their calculation files (mt5/include/core) are
 * run here against the engine on the same candles. MQL5 works in seconds, the engine in milliseconds.
 */
import { describe, expect, it } from 'vitest';
import {
  BG_DEFAULT_CONFIG,
  Candle,
  DEFAULT_KB_CONFIG,
  DEFAULT_SNR_CONFIG,
  buildBgPosition,
  buildGrid,
  buildTrfPosition,
  createInitialState,
  createLongTermState,
  createMmState,
  createT30State,
  detectSfSetup,
  createTrendFiboState,
  detectBgSetup,
  detectBsSetup,
  detectKbSetup,
  detectSrSetup,
  detectTrfSetup,
  detectZtEntry,
  evaluate,
  findZsTrend,
  findZsZones,
  h4Structure,
  kbBias,
  mmLevels,
  mmTrailingStop,
  step,
  stepLongTerm,
  stepMonthMid,
  stepTrendFibo,
  stepTroika30,
  trailingStopLoss,
  trendOf,
  updateGrid,
} from '../src';
import { loadMql } from './mt5/transpile';

const M5 = 300_000;
const M15 = 900_000;
const M30 = 1_800_000;
const H1 = 3_600_000;
const H4 = 4 * H1;
const D1 = 24 * H1;
const START = Date.UTC(2026, 0, 5);

const mq = loadMql(
  ['BkSetup.mqh', 'core/Common.mqh', 'core/Troika.mqh', 'core/Sr.mqh', 'core/Kb.mqh', 'core/Snr.mqh', 'core/Mm.mqh', 'core/Bs.mqh', 'core/TrFibo.mqh', 'core/Zt.mqh', 'core/Brat.mqh', 'core/T30.mqh', 'core/Zs.mqh', 'core/TrendFibo.mqh', 'core/Sf.mqh'],
  [
    'BkBar__new', 'BkSetup__new', 'BkLocked', 'BkStreak__new', 'BkTroikaCandle', 'BkTroikaH1', 'SrDetect', 'KbConfig__new', 'KbDefault', 'KbFind', 'KbDetect',
    'SnrConfig__new', 'SnrDefault', 'SnrTrend', 'SnrEvaluate', 'MmFindLevels', 'MmStreak__new', 'MmCandle', 'MmEntry', 'BsDetect', 'TrfDetect', 'TrfBuild',
    'ZtZone__new', 'ZtBuild', 'ZtDetect', 'BgConfig__new', 'BgDefault', 'BgGrid__new', 'BgUpdate', 'BgDetect', 'T30Grid__new', 'T30Setup__new', 'T30Step',
    'BkZone__new', 'ZsFindZones', 'ZsTrend', 'TfCtx__new', 'TfLine__new', 'TfDetect', 'SfLevel__new', 'SfDetect',
  ],
);

/** MQL5 candles (seconds, short field names) from engine candles. */
function bars(candles: Candle[]) {
  const a = mq.__arr(mq.BkBar__new);
  for (const c of candles) a.push({ t: c.time / 1000, o: c.open, h: c.high, l: c.low, c: c.close });
  return a;
}

/** Trending and ranging stretches with spikes: enough turns for every pattern to appear. */
function market(seed: number, days: number, wave = 0, period = 1, start = 2400): Candle[] {
  let s = seed;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Candle[] = [];
  let price = start;
  let drift = 0;
  let size = 1.2;
  for (let time = START; out.length < days * 288; time += M5) {
    const weekday = new Date(time).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    if (rnd() < 0.006) drift = (rnd() - 0.5) * 0.9;
    if (rnd() < 0.01) size = 0.5 + rnd() * 2.5;
    const open = price;
    const spike = rnd() < 0.015 ? 3 : 1;
    const swing = wave * Math.cos((2 * Math.PI * out.length) / period); // a slow wave: deep pullbacks within a day
    const close = +(open + drift + swing + (rnd() - 0.5) * 2 * size * spike + (start - open) * 0.0004).toFixed(2);
    const high = +(Math.max(open, close) + rnd() * size * (rnd() < 0.08 ? 3 : 0.8)).toFixed(2);
    const low = +(Math.min(open, close) - rnd() * size * (rnd() < 0.08 ? 3 : 0.8)).toFixed(2);
    out.push({ time, open, high, low, close });
    price = close;
  }
  return out;
}

function group(candles: Candle[], ms: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const time = c.time - (c.time % ms);
    const last = out[out.length - 1];
    if (last && last.time === time) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
    } else out.push({ ...c, time });
  }
  return out;
}

/** Candles closed by `now`, the newest `count`. */
function closedBy(candles: Candle[], ms: number, now: number, count: number): Candle[] {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time + ms <= now) lo = mid + 1;
    else hi = mid;
  }
  return candles.slice(Math.max(0, lo - count), lo);
}

const setup = () => mq.BkSetup__new();
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('MetaTrader robots find the same entries as the site', () => {
  it('Troika 5M', () => {
    const m5 = market(1, 20);
    const streak = mq.BkStreak__new();
    let state = createInitialState();
    let signals = 0;
    for (let i = 0; i < m5.length; i++) {
      const c = m5[i];
      const now = c.time + M5 + 1000;
      const result = step(state, { currentPrice: c.close, currentTime: now, candles: m5.slice(Math.max(0, i - 40), i + 1) });
      const found = result.output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
      state = { ...result.state, activePosition: null, phase: 'WAITING' };
      if (i === 0) continue; // the engine only remembers the first candle
      const out = setup();
      mq.BkTroikaCandle(streak, bars([c])[0], c.close, 1, out);
      expect(out.valid).toBe(!!found);
      if (found && found.type === 'SIGNAL_CONFIRMED') {
        signals++;
        expect(out.dir).toBe(found.direction === 'BUY' ? 1 : -1);
        near(out.sl, found.stopLoss);
      }
    }
    expect(signals).toBeGreaterThan(100);
  });

  it('steps the stop the way the site does', () => {
    for (let profit = -5; profit <= 60; profit += 0.25) {
      const position = { direction: 'BUY' as const, entryPrice: 1000 };
      const lockedTroika = mq.BkLocked(1, 4, 2, 2, profit);
      const troika = trailingStopLoss(position, 1000 + profit, 1);
      expect(lockedTroika < 0 ? null : 1000 + lockedTroika).toBe(troika);
      const lockedMonth = mq.BkLocked(1, 10, 10, 0, profit);
      expect(lockedMonth < 0 ? null : 1000 + lockedMonth).toBe(mmTrailingStop(position, 1000 + profit, 1));
      expect(mq.BkLocked(2, 10, 20, 10, profit)).toBe(profit >= 20 ? 10 : profit >= 10 ? 0 : -1);
    }
  });

  it('Long-term and hourly Troika', () => {
    const h1 = group(market(2, 90), H1);
    let state = createLongTermState();
    const speed = { lookbackDays: 8, dailySpeed: 30, hourlySpeed: 1.25, step: 10 };
    let signals = 0;
    for (let i = 3; i < h1.length - 1; i++) {
      const next = h1[i + 1];
      const forming = { time: next.time, open: next.open, high: next.open, low: next.open, close: next.open };
      const result = stepLongTerm(state, { currentPrice: next.open, currentTime: next.time + 1000, candles: [...h1.slice(Math.max(0, i - 10), i + 1), forming], speedometer: speed });
      const found = result.output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
      const first = state.lastClosedCandleTime === null;
      state = { ...result.state, activePosition: null, phase: 'WAITING' };
      if (first) continue;
      const out = setup();
      mq.BkTroikaH1(bars(h1.slice(i - 3, i + 1)), next.open, speed.dailySpeed, 1, out);
      expect(out.valid).toBe(!!found);
      if (found && found.type === 'SIGNAL_CONFIRMED') {
        signals++;
        near(out.sl, found.position.stopLoss);
        near(out.tp, found.position.takeProfit3);
      }
    }
    expect(signals).toBeGreaterThan(30);
  });

  it('Classic zones (SR)', () => {
    let signals = 0;
    for (const seed of [3, 4, 5, 6]) {
      const m15 = group(market(seed, 40), M15);
      for (let i = 700; i < m15.length; i++) {
        const closed = m15.slice(i - 600, i);
        const found = detectSrSetup(closed);
        const out = setup();
        mq.SrDetect(bars(closed), out);
        expect(out.valid).toBe(!!found);
        if (found) {
          signals++;
          expect(out.dir).toBe(found.direction === 'BUY' ? 1 : -1);
          near(out.sl, found.stopLoss);
          near(out.tp, found.takeProfit);
        }
      }
    }
    expect(signals).toBeGreaterThan(3);
  }, 120_000);

  it('Daily bias, SNR-Quasimodo and Bias-SNR', () => {
    let kbSignals = 0;
    let snrSignals = 0;
    const config = mq.KbConfig__new();
    mq.KbDefault(config);
    const snrConfig = mq.SnrConfig__new();
    mq.SnrDefault(snrConfig);
    for (const [seed, wave, period] of [[7, 0.6, 100], [8, 0.6, 180], [9, 1.5, 120], [10, 0, 1]]) {
      const base = market(seed, 80, wave, period);
      const m15 = group(base, M15);
      const h1 = group(base, H1);
      const d1 = group(base, D1);
      for (let i = 2000; i < m15.length; i++) {
        const now = m15[i - 1].time + M15 + 1000;
        const price = m15[i - 1].close;
        const c15 = m15.slice(i - 200, i);
        const c1 = closedBy(h1, H1, now, 60);
        const days = closedBy(d1, D1, now, 30);
        const bias = kbBias(days, c15, c1, price, now, DEFAULT_KB_CONFIG);
        const mine = mq.KbFind(bars(days), bars(c15), bars(c1), price, now / 1000, config);
        expect(mine.ok).toBe(!!bias);
        if (bias) {
          expect([mine.dir, mine.shadowOk, mine.shadowDone, mine.exhausted, mine.hasPoi]).toEqual([bias.direction === 'BUY' ? 1 : -1, bias.shadowOk, bias.shadowDone, bias.exhausted, !!bias.poi]);
          const found = bias.shadowOk && bias.shadowDone && !bias.exhausted && bias.poi ? detectKbSetup(bias, c15, price, DEFAULT_KB_CONFIG) : null;
          const out = setup();
          mq.KbDetect(mine, bars(c15), price, config, out);
          expect(out.valid).toBe(!!found);
          if (found) {
            kbSignals++;
            near(out.sl, found.stopLoss);
            near(out.tp, found.takeProfit);
          }
        }
        if (i % 3 !== 0 && !bias) continue;
        const long1 = closedBy(h1, H1, now, 150);
        for (const dir of [1, -1]) {
          const theirs = evaluate(dir > 0 ? 'BUY' : 'SELL', c15, long1, price, DEFAULT_SNR_CONFIG);
          const out = setup();
          const r = mq.SnrEvaluate(dir, bars(c15), bars(long1), price, snrConfig, out);
          expect(r.stage).toBe(theirs.candidate?.stage ?? 0);
          if (theirs.candidate) near(r.level, theirs.candidate.level);
          expect(out.valid).toBe(!!theirs.setup);
          if (theirs.setup) {
            snrSignals++;
            near(out.sl, theirs.setup.stopLoss);
            near(out.tp, theirs.setup.takeProfit);
          }
        }
        if (i % 50 === 0) {
          const t = trendOf(days);
          expect(mq.SnrTrend(bars(days))).toBe(t === 'UP' ? 1 : t === 'DOWN' ? -1 : 0);
        }
      }
    }
    expect(kbSignals).toBeGreaterThan(3);
    expect(snrSignals).toBeGreaterThan(3);
  }, 240_000);

  it('Monthly midpoint', () => {
    let signals = 0;
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const h1 = group(market(seed, 110), H1);
      const streak = mq.MmStreak__new();
      let state = createMmState();
      for (let i = 0; i < h1.length; i++) {
        const c = h1[i];
        const now = c.time + H1 + 1000;
        const history = h1.slice(Math.max(0, i - 800), i + 1);
        const result = stepMonthMid(state, { currentPrice: c.close, currentTime: now, h1: history });
        const first = state.lastClosed === null;
        state = { ...result.state, positions: [] };
        if (first) continue;
        const theirs = mmLevels(history, now);
        const date = new Date(now);
        const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1000;
        const levels = mq.MmFindLevels(bars(history), monthStart, monthStart + 15 * 86400, now / 1000);
        expect(levels.ok).toBe(!!theirs);
        if (theirs) {
          near(levels.quarter, theirs.quarter);
          near(levels.upper, theirs.upper);
        }
        const out = setup();
        if (mq.MmCandle(streak, bars([c])[0])) mq.MmEntry(streak, levels, c.close, 1, out);
        const found = result.output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
        expect(out.valid).toBe(!!found);
        if (found && found.type === 'SIGNAL_CONFIRMED') {
          signals++;
          near(out.sl, found.position.stopLoss);
          near(out.tp, found.position.takeProfit ?? 0);
        }
      }
    }
    expect(signals).toBeGreaterThan(5);
  }, 120_000);

  it('Bank sweep and TR Trend Fibo', () => {
    let sweeps = 0;
    let fibos = 0;
    for (const seed of [17, 18]) {
      const m15 = group(market(seed, 40), M15);
      let last: { time: number; direction: 'BUY' | 'SELL' } | null = null;
      for (let i = 500; i < m15.length; i++) {
        const closed = m15.slice(i - 500, i);
        const found = detectBsSetup(closed, last);
        const out = setup();
        mq.BsDetect(bars(closed), { time: last ? last.time / 1000 : 0, dir: last ? (last.direction === 'BUY' ? 1 : -1) : 0 }, out);
        expect(out.valid).toBe(!!found);
        if (found) {
          sweeps++;
          expect(out.dir).toBe(found.direction === 'BUY' ? 1 : -1);
          last = { time: found.candleTime, direction: found.direction };
        }

        const trf = detectTrfSetup(closed);
        const signal = mq.TrfDetect(bars(closed));
        expect(signal.ok).toBe(!!trf);
        if (trf) {
          const price = closed[closed.length - 1].close;
          const position = buildTrfPosition(trf, price, closed[closed.length - 1].time);
          const built = setup();
          mq.TrfBuild(signal, price, built);
          expect(built.valid).toBe(!!position);
          if (position) {
            fibos++;
            near(built.sl, position.stopLoss);
            near(built.tp, position.takeProfit3);
          }
        }
      }
    }
    expect(sweeps).toBeGreaterThan(20);
    expect(fibos).toBeGreaterThan(20);
  }, 120_000);

  it('Zone + Troika', () => {
    let signals = 0;
    for (const seed of [19, 20, 21]) {
      const base = market(seed, 130);
      const h4 = group(base, H4);
      for (const [candles, ms] of [[group(base, H1), H1], [base, M5]] as const) {
        for (let i = 12; i < candles.length; i++) {
          const now = candles[i - 1].time + ms + 1000;
          const closed4 = closedBy(h4, H4, now, 620);
          if (closed4.length < 42) continue;
          const closed = candles.slice(i - 12, i);
          const colour = (c: Candle) => Math.sign(c.close - c.open);
          const [a, b, c] = closed.slice(-3);
          if (colour(a) !== colour(c) || colour(b) !== colour(c)) continue; // neither side can have a troika
          const price = c.close;
          const structure = h4Structure(closed4);
          const found = detectZtEntry(ms === H1 ? 'H1' : 'M5', closed, structure, closed4, price);
          const zones = mq.__arr(mq.ZtZone__new);
          const mine = mq.ZtBuild(bars(closed4), zones);
          expect(mine.trend).toBe(structure.trend === 'UP' ? 1 : structure.trend === 'DOWN' ? -1 : 0);
          const out = setup();
          mq.ZtDetect(bars(closed), mine, zones, closed4[closed4.length - 1].close, price, 30, 1, out);
          const stop = found ? (found.troika.direction === 'BUY' ? found.troika.firstLow - 1 : found.troika.firstHigh + 1) : 0;
          const valid = !!found && (found.troika.direction === 'BUY' ? price > stop : price < stop);
          expect(out.valid).toBe(valid);
          if (valid) {
            signals++;
            near(out.sl, stop);
          }
        }
      }
    }
    expect(signals).toBeGreaterThan(10);
  }, 240_000);

  it('Brat-30min grid', () => {
    let signals = 0;
    const config = mq.BgConfig__new();
    mq.BgDefault(config);
    for (const seed of [22, 23, 24]) {
      const m15 = group(market(seed, 30), M15);
      let grid: ReturnType<typeof updateGrid> = null;
      const mine = mq.BgGrid__new();
      for (let i = 200; i < m15.length; i++) {
        const closed = m15.slice(i - 200, i);
        const now = closed[closed.length - 1].time + M15 + 1000;
        const price = closed[closed.length - 1].close;
        grid = updateGrid(grid, closed, price, now, BG_DEFAULT_CONFIG);
        mq.BgUpdate(mine, bars(closed), price, now / 1000, config);
        expect(mine.ok).toBe(!!grid);
        if (!grid) continue;
        near(mine.center, grid.center);
        near(mine.step, grid.step);
        // The live grid, and grids centred a few candles back: the price is then far enough from the centre to enter.
        const shifted = [0, 2, 4, 8].map((back) => (back === 0 ? grid! : buildGrid(closed[closed.length - 1 - back].close, grid!.step, 4, 1, now)));
        for (const g of shifted) {
          const found = detectBgSetup(closed, g, BG_DEFAULT_CONFIG);
          const position = found ? buildBgPosition(found, g, price, now, BG_DEFAULT_CONFIG) : null;
          const out = setup();
          mq.BgDetect(bars(closed), { ok: true, builtAt: now / 1000, center: g.center, step: g.step, upper: g.upper, lower: g.lower }, price, config, out);
          expect(out.valid).toBe(!!position);
          if (position) {
            signals++;
            near(out.sl, position.stopLoss);
            near(out.tp, position.takeProfit);
          }
        }
      }
    }
    expect(signals).toBeGreaterThan(5);
  }, 120_000);

  it('SnR Strategy (GAP SNR on the first return)', () => {
    let signals = 0;
    for (const seed of [31, 32, 33, 34]) {
      const base = market(seed, 90);
      const h1 = group(base, H1);
      const h4 = group(base, H4);
      for (let i = 200; i < h1.length; i++) {
        const now = h1[i]!.time + H1;
        const hours = h1.slice(Math.max(0, i - 499), i + 1);
        const four = closedBy(h4, H4, now, 200);
        const expected = detectSfSetup(hours, four, now);
        const out = setup();
        const level = mq.SfLevel__new();
        mq.SfDetect(bars(hours), bars(four), out, level);
        expect(out.valid).toBe(!!expected);
        if (expected) {
          signals++;
          expect(out.dir).toBe(expected.direction === 'BUY' ? 1 : -1);
          near(out.sl, expected.stopLoss);
          near(level.price, expected.level.price);
        }
      }
    }
    expect(signals).toBeGreaterThan(20);
  }, 120_000);

  it('30-minute Troika', () => {
    let signals = 0;
    for (const seed of [25, 26, 27, 28]) {
      const base = market(seed, 60);
      const h1 = group(base, H1);
      const m30 = group(base, M30);
      let state = createT30State();
      const grid = mq.T30Grid__new();
      const armed = mq.T30Setup__new();
      for (let i = 1500; i < base.length; i++) {
        const tick = base[i];
        const now = tick.time + 1000;
        const price = tick.open;
        const hours = closedBy(h1, H1, now, 320);
        hours.push({ time: now - (now % H1), open: h1.find((c) => c.time === now - (now % H1))?.open ?? price, high: price, low: price, close: price });
        const half = closedBy(m30, M30, now, 200);
        const result = stepTroika30(state, { currentPrice: price, currentTime: now, h1: hours, m30: half, pip: 1 });
        const found = result.output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
        const closedNow = result.output.events.some((e) => e.type === 'POSITION_CLOSED');
        const canEnter = !state.activePosition && !closedNow;
        state = result.state;
        const out = setup();
        mq.T30Step(grid, armed, bars(hours), bars(half), price, now / 1000, 1, canEnter, out);
        expect(out.valid).toBe(!!found);
        if (found && found.type === 'SIGNAL_CONFIRMED') {
          signals++;
          near(out.sl, found.position.stopLoss);
          near(out.tp, found.position.takeProfit);
        }
      }
    }
    expect(signals).toBeGreaterThan(5);
  }, 240_000);

  it('Trend + Fibo (with the zone and candle shapes)', () => {
    let signals = 0;
    for (const seed of [29, 30, 31]) {
      const base = market(seed, 60);
      const m30 = group(base, M30);
      const h4 = group(base, H4);
      let state = createTrendFiboState();
      for (let i = 6000; i < base.length; i++) {
        const c = base[i - 1];
        const now = c.time + M5 + 1000;
        const price = c.close;
        const c5 = base.slice(i - 100, i);
        const c30 = closedBy(m30, M30, now, 500);
        const c4 = closedBy(h4, H4, now, 200);
        const result = stepTrendFibo(state, { currentPrice: price, currentTime: now, m5: c5, m30: c30, h4: c4 });
        const found = result.output.events.find((e) => e.type === 'SIGNAL_CONFIRMED');
        const first = state.lastM5 === null;
        state = { ...result.state, activePosition: null, lastEntry: null };
        if (first) continue;
        const x = mq.TfCtx__new();
        x.price = price;
        x.now = now / 1000;
        x.freshM5 = true;
        x.freshM30 = c30[c30.length - 1].time + M30 === c.time + M5;
        x.freshH4 = now - (c4[c4.length - 1].time + H4) < 60_000;
        const zones = mq.__arr(mq.BkZone__new);
        const lines = mq.__arr(mq.TfLine__new);
        const f = mq.TfDetect(bars(c5), bars(c30), bars(c4), x, zones, lines);
        const risk = f.ok ? f.dir * (price - f.sl) : 0;
        const enters = f.ok && risk > 0 && (f.dir * (f.tp - price)) / risk >= 1.2;
        expect(enters).toBe(!!found);
        if (found && found.type === 'SIGNAL_CONFIRMED') {
          signals++;
          near(f.sl, found.position.stopLoss);
          near(f.tp, found.position.takeProfit);
        }
        if (i % 500 === 0) {
          const theirs = findZsZones(c30);
          expect(zones.map((z: { bottom: number; top: number }) => [z.bottom.toFixed(6), z.top.toFixed(6)])).toEqual(theirs.map((z) => [z.bottom.toFixed(6), z.top.toFixed(6)]));
          const t = findZsTrend(c4);
          expect(mq.ZsTrend(bars(c4))).toBe(t === 'UP' ? 1 : t === 'DOWN' ? -1 : 0);
        }
      }
    }
    expect(signals).toBeGreaterThan(5);
  }, 240_000);
});
