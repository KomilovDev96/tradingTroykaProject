import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { closeTrfPosition, createTrfState, detectTrfSetup, stepTrFibo, TRF_TIMEFRAME_MS, type TrfInput } from '../src/trfStrategy';

const M = TRF_TIMEFRAME_MS;
const candle = (i: number, close: number, high: number, low = close - 1): Candle => ({ time: i * M, open: close, close, high, low });

/** Flat at 90; a high of 110 at candle 10 and a lower one of 105 at candle 25 draw a falling line; the candle `breakAt` closes above it. */
function market(breakAt: number, count: number, mirror = false): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    let close = 90;
    let high = 91;
    if (i === 10) high = 110;
    if (i === 25) high = 105;
    if (i >= breakAt) {
      close = 100;
      high = 101;
    }
    out.push(candle(i, close, high));
  }
  return mirror ? out.map((c) => ({ ...c, open: 200 - c.open, close: 200 - c.close, high: 200 - c.low, low: 200 - c.high })) : out;
}

const closeTime = (i: number) => (i + 1) * M + 10_000;
const tick = (candles: Candle[], i: number, price: number, extra: Partial<TrfInput> = {}): TrfInput => ({ currentPrice: price, currentTime: closeTime(i), candles: candles.slice(0, i + 2), ...extra });

describe('TR_FIBO strategy', () => {
  it('detects the breakout only on the candle that makes it', () => {
    const candles = market(43, 50);
    expect(detectTrfSetup(candles.slice(0, 43))).toBeNull();
    const setup = detectTrfSetup(candles.slice(0, 44));
    expect(setup).toMatchObject({ direction: 'BUY', candleTime: 43 * M });
    expect(setup!.trade.stop).toBe(89);
    expect(detectTrfSetup(candles.slice(0, 45))).toBeNull();
  });

  it('enters after the breakout candle closes, with the Fibonacci stop and targets', () => {
    const candles = market(43, 50);
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
    expect(r.output.events).toEqual([]);
    r = stepTrFibo(r.state, tick(candles, 43, 100));
    const position = r.output.position!;
    expect(r.output.phase).toBe('BUY_ACTIVE');
    expect(position.entryPrice).toBe(100);
    expect(position.stopLoss).toBe(89);
    expect(position.takeProfit1).toBeCloseTo(89 + 11 * 1.618, 9);
    expect(position.takeProfit2).toBeCloseTo(89 + 11 * 2.618, 9);
    expect(position.takeProfit3).toBeCloseTo(89 + 11 * 4.236, 9);
  });

  it('TP1 moves the stop to the entry, TP2 to TP1, TP3 closes', () => {
    const candles = market(43, 50);
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
    r = stepTrFibo(r.state, tick(candles, 43, 100));
    const p = r.output.position!;
    r = stepTrFibo(r.state, { currentPrice: p.takeProfit1 + 0.1, currentTime: closeTime(43) + 1000, candles: candles.slice(0, 45) });
    expect(r.output.events).toEqual([{ type: 'STOP_LOSS_MOVED', signalId: p.signalId, stopLoss: 100, stage: 1 }]);
    r = stepTrFibo(r.state, { currentPrice: p.takeProfit2 + 0.1, currentTime: closeTime(43) + 2000, candles: candles.slice(0, 45) });
    expect(r.output.position!.stopLoss).toBe(p.takeProfit1);
    r = stepTrFibo(r.state, { currentPrice: p.takeProfit3 + 0.1, currentTime: closeTime(43) + 3000, candles: candles.slice(0, 45) });
    expect(r.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT' });
    expect(r.output.position).toBeNull();
  });

  it('the stop closes the position at a loss', () => {
    const candles = market(43, 50);
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
    r = stepTrFibo(r.state, tick(candles, 43, 100));
    r = stepTrFibo(r.state, { currentPrice: 88.5, currentTime: closeTime(43) + 1000, candles: candles.slice(0, 45) });
    expect(r.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS', pnlPoints: -11.5 });
  });

  it('SELL is the mirror', () => {
    const candles = market(43, 50, true);
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 110));
    r = stepTrFibo(r.state, tick(candles, 43, 100));
    const p = r.output.position!;
    expect(p.direction).toBe('SELL');
    expect(p.stopLoss).toBe(111);
    expect(p.takeProfit1).toBeLessThan(100);
  });

  it('no entry on the first tick, with news, paused, or when the price already left the corridor', () => {
    const candles = market(43, 50);
    expect(stepTrFibo(createTrfState(), tick(candles, 43, 100)).output.position).toBeNull();
    for (const extra of [{ newsBlocked: true }, { paused: true }]) {
      let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
      r = stepTrFibo(r.state, tick(candles, 43, 100, extra));
      expect(r.output.position).toBeNull();
    }
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
    r = stepTrFibo(r.state, tick(candles, 43, 120));
    expect(r.output.position).toBeNull();
  });

  it('manual close frees the engine', () => {
    const candles = market(43, 50);
    let r = stepTrFibo(createTrfState(), tick(candles, 42, 90));
    r = stepTrFibo(r.state, tick(candles, 43, 100));
    const closed = closeTrfPosition(r.state, 101, closeTime(43) + 500);
    expect(closed.state.activePosition).toBeNull();
    expect(closed.event).toMatchObject({ reason: 'MANUAL', pnlPoints: 1 });
  });
});
