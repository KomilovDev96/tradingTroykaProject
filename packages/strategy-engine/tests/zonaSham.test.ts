import { describe, expect, it } from 'vitest';
import { BUY_NAMES, SELL_NAMES, mirror, closeZsPosition, createZonaShamState, detectDaySetup, detectScalpTouch, findZsTrend, findZsZones, shapeAt, stepZonaSham, ZS_DAY_MS as TF, zsAtr } from '../src/zonaSham';
import type { Candle } from '../src/types';

const START = Date.UTC(2026, 0, 5);
const DAY = 86_400_000;

/** A price swinging between about 100 and 120 in 30-minute candles, ending just above the lower turn. */
function ranging(): Candle[] {
  const out: Candle[] = [];
  let price = 110;
  for (const target of [120, 100, 120, 100, 120, 101.5]) {
    const from = price;
    for (let i = 1; i <= 24; i++) {
      const close = from + ((target - from) * i) / 24;
      out.push({ time: START + out.length * TF, open: price, high: Math.max(price, close) + 0.3, low: Math.min(price, close) - 0.3, close });
      price = close;
    }
  }
  return out;
}

const candle = (after: Candle[], open: number, high: number, low: number, close: number): Candle => ({ time: after[after.length - 1].time + TF, open, high, low, close });
const hammer = (after: Candle[]) => candle(after, 101.5, 102.1, 99.5, 102);
const flip = (c: Candle): Candle => ({ time: c.time, open: 220 - c.open, high: 220 - c.low, low: 220 - c.high, close: 220 - c.close });

/** Daily candles that make higher highs and higher lows, or lower both. */
function days(kind: 'UP' | 'DOWN'): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < 30; i++) {
    const wave = Math.sin(i / 2) * 5 + (kind === 'UP' ? i : -i) * 1.2;
    out.push({ time: START - (30 - i) * DAY, open: 100 + wave, high: 102 + wave, low: 98 + wave, close: 101 + wave });
  }
  return out;
}

describe('Zona + Sham: zones', () => {
  it('builds a support and a resistance rectangle from the candle bodies', () => {
    const zones = findZsZones(ranging());
    expect(zones.some((z) => z.bottom < 101 && z.top > 99.5 && z.touches >= 2)).toBe(true);
    expect(zones.some((z) => z.bottom < 121 && z.top > 119 && z.touches >= 2)).toBe(true);
  });

  it('draws the zone from bodies: a long shadow does not stretch it', () => {
    const history = ranging();
    const lows = findZsZones(history).find((z) => z.bottom < 101 && z.top > 99.5)!;
    // The shadows reach 99.7 here; the bodies stop higher, so the zone must not start at the shadow.
    expect(lows.bottom).toBeGreaterThan(99.7);
  });

  it('keeps a level that an impulse broke as a one-touch zone', () => {
    const candles: Candle[] = [];
    let price = 100;
    // flat at 100 with one clear top at 105, then a strong rise far above it
    const path = [100, 101, 102, 103, 104, 105, 104, 103, 102, 101, 100, 99, 100, 101, 102, 103, 105, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 148, 152, 156, 160, 164, 168, 172, 176, 180, 184, 188, 192, 196, 200];
    for (const next of path) {
      candles.push({ time: START + candles.length * TF, open: price, high: Math.max(price, next) + 0.4, low: Math.min(price, next) - 0.4, close: next });
      price = next;
    }
    expect(findZsZones(candles).some((z) => z.broken && z.touches === 1)).toBe(true);
  });
});

describe('Zona + Sham: trend', () => {
  it('reads the daily highs and lows', () => {
    expect(findZsTrend(days('UP'))).toBe('UP');
    expect(findZsTrend(days('DOWN'))).toBe('DOWN');
    expect(findZsTrend([])).toBe('RANGE');
  });
});

describe('Zona + Sham: candles', () => {
  const at = (rows: number[][]): Candle[] => rows.map(([open, high, low, close], i) => ({ time: START + i * TF, open, high, low, close }));
  it('knows the harami, the piercing line and the hammer', () => {
    const harami = at([[110, 111, 100, 101], [103, 105, 102, 104]]);
    expect(shapeAt(harami, 1)?.shape).toBe('HARAMI');
    const piercing = at([[110, 111, 99, 100], [98, 106, 97, 106]]);
    expect(shapeAt(piercing, 1)?.shape).toBe('PIERCING');
    const hammerCandle = at([[100, 105, 99, 104], [101, 101.5, 97, 101.4]]);
    expect(shapeAt(hammerCandle, 1)?.shape).toBe('HAMMER');
  });
  it('a hammer must stand at the bottom of a fall: the same candle after a rise is not a hammer', () => {
    // The real XAU/USD 15m candle of 17.12.2026 07:30 that the Classic zones strategy took for a hammer: almost a doji, long lower shadow,
    // but the five candles before it were rising and its low was above theirs.
    const afterRise = at([[3671, 3675, 3670, 3674], [3674, 3678, 3672, 3677], [3677, 3680, 3675, 3679], [3679, 3683, 3677, 3681], [3681, 3685, 3679, 3682], [3682.06, 3684.11, 3673.43, 3682.12]]);
    expect(shapeAt(afterRise, 5)?.shape).not.toBe('HAMMER');
    const afterFall = at([[3690, 3691, 3686, 3687], [3687, 3688, 3682, 3683], [3683, 3684, 3678, 3679], [3679, 3680, 3675, 3676], [3676, 3677, 3673.8, 3675], [3675, 3677, 3668, 3675.1]]);
    expect(shapeAt(afterFall, 5)?.shape).toBe('HAMMER');
  });
  it('knows the tweezer bottom and top: same low (high), the second candle opens where the first closed', () => {
    const bottom = at([[106, 110, 100, 102], [102.5, 107, 100.2, 106]]);
    expect(shapeAt(bottom, 1)).toMatchObject({ shape: 'TWEEZER', span: 2 });
    expect(BUY_NAMES.TWEEZER).toBe('TWEEZER_BOTTOM');
    // The lows differ too much: two separate candles, not a tweezer.
    expect(shapeAt(at([[106, 110, 100, 102], [102.5, 107, 98, 106]]), 1)?.shape).not.toBe('TWEEZER');
    // Mirrored it is the tweezer top (a SELL).
    expect(SELL_NAMES.TWEEZER).toBe('TWEEZER_TOP');
    const top = at([[94, 100, 90, 98], [97.5, 99.8, 93, 94]]);
    expect(shapeAt(mirror(top), 1)?.shape).toBe('TWEEZER');
  });
  it('knows three white soldiers and (mirrored) three black crows', () => {
    const soldiers = at([[100, 105, 99.5, 104], [102, 107, 101.5, 106.5], [104.5, 109, 104, 108.8]]);
    expect(shapeAt(soldiers, 2)).toMatchObject({ shape: 'SOLDIERS', span: 3 });
    expect(SELL_NAMES.SOLDIERS).toBe('THREE_CROWS');
    // The third candle does not close higher: no soldiers.
    expect(shapeAt(at([[100, 105, 99.5, 104], [102, 107, 101.5, 106.5], [104.5, 109, 104, 106]]), 2)?.shape).not.toBe('SOLDIERS');
    const crows = at([[108, 108.5, 103, 104], [106, 106.5, 101, 101.5], [103.5, 104, 98, 98.5]]);
    expect(shapeAt(mirror(crows), 2)?.shape).toBe('SOLDIERS');
  });
});

describe('Zona + Sham: DAY', () => {
  it('buys a hammer at support, stop at the hammer low, target at the resistance zone', () => {
    const history = ranging();
    const setup = detectDaySetup([...history, hammer(history)])!;
    expect(setup).toMatchObject({ variant: 'DAY', direction: 'BUY', pattern: 'HAMMER' });
    expect(setup.stopLoss).toBe(99.5);
    expect(setup.takeProfit).toBeGreaterThan(115);
    expect(setup.riskReward).toBeGreaterThanOrEqual(1.5);
  });

  it('sells the mirrored picture at resistance (shooting star), stop at its high', () => {
    const history = ranging();
    const setup = detectDaySetup([...history, hammer(history)].map(flip))!;
    expect(setup).toMatchObject({ direction: 'SELL', pattern: 'SHOOTING_STAR' });
    expect(setup.stopLoss).toBeCloseTo(120.5, 5);
  });

  it('does not buy the same place without a pattern', () => {
    const history = ranging();
    expect(detectDaySetup([...history, candle(history, 101.5, 101.8, 100.2, 100.5)])).toBeNull();
  });
});

describe('Zona + Sham: SCALP', () => {
  const zones = findZsZones(ranging());
  const atr = zsAtr(ranging());
  const support = zones.find((z) => z.bottom < 101 && z.top > 99.5)!;

  it('buys at once when the price comes into support, no candle needed', () => {
    const setup = detectScalpTouch(support.top + 1, support.top - 0.1, START, zones, atr)!;
    expect(setup).toMatchObject({ variant: 'SCALP', direction: 'BUY', pattern: null });
    expect(setup.stopLoss).toBeLessThan(support.bottom);
    expect(setup.takeProfit).toBeGreaterThan(115);
  });

  it('does not enter after a gap through the zone', () => {
    expect(detectScalpTouch(support.top + 5 * atr, support.top - 0.1, START, zones, atr)).toBeNull();
  });
});

describe('Zona + Sham: the live step', () => {
  const history = ranging();
  const candles = [...history, hammer(history)];
  const closeTime = candles[candles.length - 1].time + TF;
  const trendUp = days('UP');
  /** The engine has seen the history, then the hammer closes. */
  const enter = (extra: { newsBlocked?: boolean; daily?: Candle[] } = {}) => {
    const first = stepZonaSham(createZonaShamState(), { currentPrice: 101.5, currentTime: closeTime - TF, m30: history, daily: extra.daily ?? trendUp, variants: ['DAY'] });
    expect(first.output.events).toEqual([]);
    return stepZonaSham(first.state, { currentPrice: 102, currentTime: closeTime + 1000, m30: candles, daily: extra.daily ?? trendUp, newsBlocked: extra.newsBlocked, variants: ['DAY'] });
  };

  it('enters once on the next candle and leaves at the target', () => {
    const entered = enter();
    expect(entered.output.position).toMatchObject({ variant: 'DAY', direction: 'BUY', entryPrice: 102, pattern: 'HAMMER' });
    const again = stepZonaSham(entered.state, { currentPrice: 102.2, currentTime: closeTime + 2000, m30: candles, daily: trendUp, variants: ['DAY'] });
    expect(again.output.events).toEqual([]);
    const done = stepZonaSham(again.state, { currentPrice: 121, currentTime: closeTime + 3000, m30: candles, daily: trendUp, variants: ['DAY'] });
    expect(done.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT' });
    expect(done.output.position).toBeNull();
  });

  it('closes at the stop', () => {
    const done = stepZonaSham(enter().state, { currentPrice: 99, currentTime: closeTime + 3000, m30: candles, daily: trendUp, variants: ['DAY'] });
    expect(done.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
  });

  it('waits out important news', () => {
    expect(enter({ newsBlocked: true }).output.position).toBeNull();
  });

  it('does not buy against a falling daily trend', () => {
    expect(enter({ daily: days('DOWN') }).output.position).toBeNull();
  });

  it('gives no entry for a candle that closed before it started watching', () => {
    const late = stepZonaSham(createZonaShamState(), { currentPrice: 102, currentTime: closeTime + 1000, m30: candles, daily: trendUp, variants: ['DAY'] });
    expect(late.output.events).toEqual([]);
  });

  it('a user close releases the position', () => {
    const closed = closeZsPosition(enter().state, 103, closeTime + 5000);
    expect(closed.event).toMatchObject({ type: 'POSITION_CLOSED', reason: 'MANUAL', pnlPoints: 1 });
    expect(closed.state.activePosition).toBeNull();
  });

  it('scalps the touch of a zone with the first tick inside it', () => {
    const zones = findZsZones(history);
    const support = zones.find((z) => z.bottom < 101 && z.top > 99.5)!;
    const first = stepZonaSham(createZonaShamState(), { currentPrice: support.top + 0.5, currentTime: closeTime, m30: history.slice(0, -1), daily: trendUp, variants: ['SCALP'] });
    const touch = stepZonaSham(first.state, { currentPrice: support.top - 0.05, currentTime: closeTime + 1000, m30: history.slice(0, -1), daily: trendUp, variants: ['SCALP'] });
    expect(touch.output.position).toMatchObject({ variant: 'SCALP', direction: 'BUY', pattern: null });
  });

  it('does not scalp the touch against a strong 5-minute candle (17.12 01:20: a falling candle closed on its low just before)', () => {
    const zones = findZsZones(history);
    const support = zones.find((z) => z.bottom < 101 && z.top > 99.5)!;
    const run = (m5: Candle[]) => {
      const input = { currentTime: closeTime, m30: history.slice(0, -1), daily: trendUp, variants: ['SCALP'] as const, m5 };
      const first = stepZonaSham(createZonaShamState(), { ...input, currentPrice: support.top + 0.5 });
      return stepZonaSham(first.state, { ...input, currentPrice: support.top - 0.05, currentTime: closeTime + 1000 }).output.position;
    };
    const m5At = (open: number, high: number, low: number, close: number): Candle[] => [{ time: closeTime - 300_000, open, high, low, close }];
    // Falling candle, body = the whole range: the BUY is skipped.
    expect(run(m5At(support.top + 3, support.top + 3, support.top + 0.5, support.top + 0.5))).toBeNull();
    // A rising candle, or a falling one with a long lower shadow (a small body), does not stop it.
    expect(run(m5At(support.top + 0.5, support.top + 1.5, support.top + 0.4, support.top + 1.4))).not.toBeNull();
    expect(run(m5At(support.top + 1.5, support.top + 1.6, support.top - 2, support.top + 1.2))).not.toBeNull();
    // The 5-minute candles absent: the old behaviour.
    expect(run([])).not.toBeNull();
  });
});

describe('SCALP with a 5-minute signal candle', () => {
  const zone = { bottom: 100, top: 102, touches: 3, since: 0, scope: 'LOCAL' as const, broken: false };
  const above = { bottom: 120, top: 122, touches: 3, since: 0, scope: 'GLOBAL' as const, broken: false };
  const five = (i: number, o: number, h: number, l: number, c: number): Candle => ({ time: i * 300_000, open: o, high: h, low: l, close: c });
  const flat = Array.from({ length: 40 }, (_, i) => five(i, 104.1, 104.3, 103.9, 104));

  it('buys a hammer that closes at the zone, stop under its shadow, target the zone above', async () => {
    const { detectScalpCandle } = await import('../src/zonaSham');
    const setup = detectScalpCandle([...flat, five(40, 101.5, 101.6, 99.5, 101.55)], [zone, above], 1);
    expect(setup?.variant).toBe('SCALP');
    expect(setup?.direction).toBe('BUY');
    expect(setup?.pattern).toBe('HAMMER');
    expect(setup?.stopLoss).toBe(99.5);
    expect(setup?.takeProfit).toBe(120);
  });

  it('does nothing when the candle is far from every zone', async () => {
    const { detectScalpCandle } = await import('../src/zonaSham');
    expect(detectScalpCandle([...flat, five(40, 108.5, 108.6, 106.5, 108.55)], [zone, above], 1)).toBeNull();
  });
});
