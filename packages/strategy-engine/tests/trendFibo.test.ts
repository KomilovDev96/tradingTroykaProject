import { describe, expect, it } from 'vitest';
import { closeTfPosition, createTrendFiboState, findTfFibo, findTfLine, stepTrendFibo, tfFiboLevel, tfLineAt, tfSignal, TF_H4_MS, TF_M30_MS, TF_M5_MS, type TfPosition, type TrendFiboState } from '../src/trendFibo';
import type { Candle } from '../src/types';

const START = Date.UTC(2026, 0, 5);

/** Candles walking straight between waypoints, `per` candles for each leg. */
function walk(points: number[], per: number, ms: number, start = START): Candle[] {
  const out: Candle[] = [];
  let price = points[0];
  for (const target of points.slice(1)) {
    const from = price;
    for (let i = 1; i <= per; i++) {
      const close = from + ((target - from) * i) / per;
      out.push({ time: start + out.length * ms, open: price, high: Math.max(price, close) + 0.3, low: Math.min(price, close) - 0.3, close });
      price = close;
    }
  }
  return out;
}

const flip = (c: Candle): Candle => ({ time: c.time, open: 220 - c.open, high: 220 - c.low, low: 220 - c.high, close: 220 - c.close });

describe('Trend + Fibo: main trend line', () => {
  it('goes through the last two lower highs of a down trend', () => {
    const h4 = walk([130, 110, 125, 100, 118, 90, 108], 8, TF_H4_MS);
    const line = findTfLine(h4, 'DOWN')!;
    expect(line.side).toBe('DOWN');
    expect(line.p2).toBeLessThan(line.p1);
    expect(tfLineAt(line, line.t2)).toBeCloseTo(line.p2, 6);
    expect(tfLineAt(line, line.t2 + 10 * TF_H4_MS)).toBeLessThan(line.p2);
  });

  it('goes through two higher lows of an up trend and stays after the price broke it', () => {
    // up with higher lows 100 → 108, then a fall under the line
    const h4 = walk([100, 118, 108, 130, 118, 140, 96], 8, TF_H4_MS);
    const line = findTfLine(h4, 'UP')!;
    expect(line.side).toBe('UP');
    expect(line.p2).toBeGreaterThan(line.p1);
    expect(tfLineAt(line, h4[h4.length - 1].time)).toBeGreaterThan(h4[h4.length - 1].close);
  });

  it('gives no line when there are no two swings to lean on', () => {
    expect(findTfLine(walk([100, 110], 8, TF_H4_MS), 'UP')).toBeNull();
  });
});

describe('Trend + Fibo: Fibonacci', () => {
  // 100 → 110, back to 104, a NEW maximum 120, then a pull-back to 112
  const up = () => walk([100, 110, 104, 120, 112], 8, TF_M30_MS);

  it('puts 0 on the new maximum and 1 on the low of the move, by shadows', () => {
    const fibo = findTfFibo(up(), 'BUY')!;
    expect(fibo.direction).toBe('BUY');
    expect(fibo.zero).toBeCloseTo(120.3, 1);
    expect(fibo.one).toBeCloseTo(103.7, 1);
    expect(tfFiboLevel(fibo, 0.5)).toBeCloseTo((fibo.zero + fibo.one) / 2, 6);
    expect(tfFiboLevel(fibo, 0.618)).toBeLessThan(tfFiboLevel(fibo, 0.5));
  });

  it('is the exact mirror for SELL', () => {
    const fibo = findTfFibo(up().map(flip), 'SELL')!;
    expect(fibo.zero).toBeCloseTo(99.7, 1);
    expect(fibo.one).toBeCloseTo(116.3, 1);
    expect(tfFiboLevel(fibo, 0.618)).toBeGreaterThan(tfFiboLevel(fibo, 0.5));
  });

  it('needs a new maximum: lower second high gives nothing', () => {
    expect(findTfFibo(walk([100, 120, 104, 112, 106], 8, TF_M30_MS), 'BUY')).toBeNull();
  });

  it('is dead when price went under the start of the move', () => {
    expect(findTfFibo(walk([100, 110, 104, 120, 100], 8, TF_M30_MS), 'BUY')).toBeNull();
  });
});

describe('Trend + Fibo: signal candle on 5m', () => {
  const calm = () => {
    const slide = walk([100, 100.4, 100, 100.4, 100, 99.2], 5, TF_M5_MS);
    // The candle before the signal is a small green one, so it is no engulfing or harami.
    return [...slide, { time: slide[slide.length - 1].time + TF_M5_MS, open: 99.2, high: 99.4, low: 99.1, close: 99.3 }];
  };

  it('sees a hammer for BUY and the shooting star as its mirror for SELL', () => {
    const before = calm();
    const last = before[before.length - 1];
    const hammer: Candle = { time: last.time + TF_M5_MS, open: 99.3, high: 99.6, low: 97.6, close: 99.5 };
    const buy = tfSignal([...before, hammer], 'BUY');
    expect(buy?.pattern).toBe('HAMMER');
    expect(buy?.extreme).toBeCloseTo(97.6, 6);
    const sell = tfSignal([...before, hammer].map(flip), 'SELL');
    expect(sell?.pattern).toBe('SHOOTING_STAR');
    expect(sell?.extreme).toBeCloseTo(220 - 97.6, 6);
  });

  it('sees nothing in a plain candle', () => {
    const before = calm();
    const plain: Candle = { time: before[before.length - 1].time + TF_M5_MS, open: 99.3, high: 99.6, low: 99.1, close: 99.4 };
    expect(tfSignal([...before, plain], 'BUY')).toBeNull();
  });
});

describe('Trend + Fibo: live step', () => {
  const m30 = walk([100, 110, 104, 120, 112], 10, TF_M30_MS);
  const m5 = walk([112, 111, 112], 40, TF_M5_MS, m30[m30.length - 1].time + TF_M30_MS);
  const h4 = walk([90, 100, 95, 110, 105, 120], 10, TF_H4_MS, START - 80 * TF_H4_MS);
  const now = m5[m5.length - 1].time + TF_M5_MS;
  const position = (over: Partial<TfPosition> = {}): TfPosition => ({ signalId: 'x', kind: 'FIBO', direction: 'BUY', entryPrice: 112, stopLoss: 108, takeProfit: 118, signalTime: now - 1000, confirmationTime: now - 1000, pattern: 'HAMMER', ...over });
  const holding = (p: TfPosition): TrendFiboState => ({ ...createTrendFiboState(), activePosition: p });
  const input = (price: number, more: Partial<Parameters<typeof stepTrendFibo>[1]> = {}) => ({ currentPrice: price, currentTime: now, m5, m30, h4, ...more });

  it('closes at the stop', () => {
    const { output } = stepTrendFibo(holding(position()), input(107.9));
    expect(output.position).toBeNull();
    expect(output.events.some((e) => e.type === 'POSITION_CLOSED' && e.reason === 'STOP_LOSS' && e.pnlPoints < 0)).toBe(true);
  });

  it('closes at the target', () => {
    const { output } = stepTrendFibo(holding(position()), input(118.2));
    expect(output.events.some((e) => e.type === 'POSITION_CLOSED' && e.reason === 'TAKE_PROFIT' && e.pnlPoints > 0)).toBe(true);
  });

  it('a SELL closes at its stop above and its target below', () => {
    const sell = position({ direction: 'SELL', entryPrice: 112, stopLoss: 116, takeProfit: 106 });
    expect(stepTrendFibo(holding(sell), input(116.1)).output.events.some((e) => e.type === 'POSITION_CLOSED' && e.reason === 'STOP_LOSS')).toBe(true);
    expect(stepTrendFibo(holding(sell), input(105.9)).output.events.some((e) => e.type === 'POSITION_CLOSED' && e.reason === 'TAKE_PROFIT')).toBe(true);
  });

  it('keeps the position while price is between stop and target', () => {
    const { output } = stepTrendFibo(holding(position()), input(113));
    expect(output.position).not.toBeNull();
    expect(output.phase).toBe('BUY_ACTIVE');
    expect(output.pnlPoints).toBeCloseTo(1, 6);
  });

  it('manual close happens at the given price', () => {
    const { event, state } = closeTfPosition(holding(position()), 114, now);
    expect(event).toMatchObject({ type: 'POSITION_CLOSED', reason: 'MANUAL', pnlPoints: 2 });
    expect(state.activePosition).toBeNull();
  });

  it('draws the trend, zones, line and Fibonacci for the screens', () => {
    const { output } = stepTrendFibo(createTrendFiboState(), input(112));
    expect(output.analysis.trend).toBe('UP');
    expect(output.analysis.fibo?.direction).toBe('BUY');
    expect(output.analysis.direction).toBe('BUY');
    expect(output.analysis.watch.done).toHaveLength(5);
    expect(Array.isArray(output.analysis.lines)).toBe(true);
    expect(output.phase).toBe('WAITING');
  });

  it('opens nothing on the first tick or while news is due', () => {
    expect(stepTrendFibo(createTrendFiboState(), input(112)).output.position).toBeNull();
    expect(stepTrendFibo(createTrendFiboState(), input(112, { newsBlocked: true })).output.position).toBeNull();
  });
});
