import { describe, expect, it } from 'vitest';
import { createSrZoneState, detectSrSetup, findSrZones, SR_TIMEFRAME_MS as TF, stepSrZone, toH1 } from '../src/srZone';
import type { Candle } from '../src/types';

const START = Date.UTC(2026, 0, 5);

/** A price swinging between about 100 and 120, ending just above the lower turn. */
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

describe('Klassik zona', () => {
  it('builds a support and a resistance rectangle from repeated swings', () => {
    const zones = findSrZones(toH1(ranging()));
    expect(zones.some((z) => z.bottom < 101 && z.top > 99 && z.touches >= 2)).toBe(true);
    expect(zones.some((z) => z.bottom < 121 && z.top > 119 && z.touches >= 2)).toBe(true);
  });

  it('buys a hammer at support, stop under the zone, target at resistance', () => {
    const history = ranging();
    const setup = detectSrSetup([...history, hammer(history)])!;
    expect(setup).toMatchObject({ direction: 'BUY', kind: 'ZONE', pattern: 'HAMMER' });
    expect(setup.stopLoss).toBeLessThan(99.5);
    expect(setup.takeProfit).toBeGreaterThan(117);
    expect(setup.riskReward).toBeGreaterThanOrEqual(2);
  });

  it('sells the mirrored picture at resistance', () => {
    const history = ranging();
    const setup = detectSrSetup([...history, hammer(history)].map(flip))!;
    expect(setup).toMatchObject({ direction: 'SELL', kind: 'ZONE', pattern: 'SHOOTING_STAR' });
    expect(setup.stopLoss).toBeGreaterThan(120.5);
    expect(setup.takeProfit).toBeLessThan(103);
  });

  it('does not buy the same place without a pattern', () => {
    const history = ranging();
    expect(detectSrSetup([...history, candle(history, 101.5, 101.8, 100.2, 100.5)])).toBeNull();
  });

  const history = ranging();
  const candles = [...history, hammer(history)];
  const closeTime = candles[candles.length - 1].time + TF;
  /** The engine has seen the history, then the hammer closes. */
  const enter = (extra: { newsBlocked?: boolean } = {}) => {
    const first = stepSrZone(createSrZoneState(), { currentPrice: 101.5, currentTime: closeTime - TF, candles: history });
    expect(first.output.events).toEqual([]);
    return stepSrZone(first.state, { currentPrice: 102, currentTime: closeTime + 1000, candles, ...extra });
  };

  it('enters once when the pattern candle closes and leaves at the target', () => {
    const entered = enter();
    expect(entered.output.position).toMatchObject({ direction: 'BUY', entryPrice: 102, pattern: 'HAMMER' });
    const again = stepSrZone(entered.state, { currentPrice: 102.2, currentTime: closeTime + 2000, candles });
    expect(again.output.events).toEqual([]);
    const done = stepSrZone(again.state, { currentPrice: 121, currentTime: closeTime + 3000, candles });
    expect(done.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT', pnlPoints: 19 });
    expect(done.output.position).toBeNull();
  });

  it('closes at the stop', () => {
    const done = stepSrZone(enter().state, { currentPrice: 98, currentTime: closeTime + 3000, candles });
    expect(done.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
  });

  it('waits out important news', () => {
    expect(enter({ newsBlocked: true }).output.position).toBeNull();
  });

  it('gives no entry for a candle that closed before it started watching', () => {
    const late = stepSrZone(createSrZoneState(), { currentPrice: 102, currentTime: closeTime + 1000, candles });
    expect(late.output.events).toEqual([]);
  });
});
