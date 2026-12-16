import { describe, expect, it } from 'vitest';
import {
  DO_H1_MS,
  DO_M15_MS,
  buildGrid,
  calcPositionSize,
  closeDoPosition,
  createDiapazonObState,
  gridStep,
  orderBookVerdict,
  stepDiapazonOb,
  DEFAULT_DO_CONFIG,
  type DiapazonObInput,
  type DiapazonObState,
  type DoOrderBook,
} from '../src/diapazonOb';
import type { Candle } from '../src/types';

const START = Date.UTC(2026, 0, 5);

/** Candles walking straight from the first price to the last, `count` of them. */
function walk(from: number, to: number, count: number, ms: number, start = START): Candle[] {
  const out: Candle[] = [];
  let price = from;
  for (let i = 1; i <= count; i++) {
    const close = from + ((to - from) * i) / count;
    out.push({ time: start + out.length * ms, open: price, high: Math.max(price, close) + 0.3, low: Math.min(price, close) - 0.3, close });
    price = close;
  }
  return out;
}

const CONFIG = { stepMode: 'fixed' as const, stepValue: 10 };
const flip = (c: Candle): Candle => ({ time: c.time, open: 200 - c.open, high: 200 - c.low, low: 200 - c.high, close: 200 - c.close });

/** The grid hangs on 100: L1 = 90, L2 = 80, U1 = 110, U2 = 120. The hammer is the candle that has just closed. */
function scene(hammer: Partial<Candle> = {}, mirrorIt = false) {
  const drift = walk(100, 88, 30, DO_M15_MS);
  const last = drift[drift.length - 1];
  const candle: Candle = { time: last.time + DO_M15_MS, open: 84, high: 84.5, low: 81, close: 84.4, ...hammer };
  let m15 = [...drift, candle];
  let h1: Candle[] = [{ time: START - 2 * DO_H1_MS, open: 100, high: 101, low: 99, close: 100 }];
  if (mirrorIt) {
    m15 = m15.map(flip);
  }
  const before = m15.slice(0, -1);
  const now = candle.time + DO_M15_MS + 1000;
  const price = mirrorIt ? 200 - candle.close : candle.close;
  return { before, m15, h1, now, price, beforeTime: candle.time + 1000 };
}

function run(s: ReturnType<typeof scene>, extra: Partial<DiapazonObInput> = {}, state: DiapazonObState = createDiapazonObState()) {
  // First the candle before it (the engine only trusts a candle that closed while it was watching), then the hammer.
  const first = stepDiapazonOb(state, { currentPrice: s.price, currentTime: s.beforeTime, m15: s.before, h1: s.h1, config: CONFIG, ...extra });
  return stepDiapazonOb(first.state, { currentPrice: s.price, currentTime: s.now, m15: s.m15, h1: s.h1, config: CONFIG, ...extra });
}

describe('Diapazon-OB: grid', () => {
  it('draws five levels around the price', () => {
    const g = buildGrid(4500, 27.64);
    expect(g.center).toBe(4500);
    expect(g.lower[0]).toBeCloseTo(4472.36, 6);
    expect(g.lower[1]).toBeCloseTo(4444.72, 6);
    expect(g.upper[0]).toBeCloseTo(4527.64, 6);
    expect(g.upper[1]).toBeCloseTo(4555.28, 6);
    expect(g.buyZone).toEqual({ inner: g.lower[0], outer: g.lower[1] });
    expect(g.sellZone).toEqual({ inner: g.upper[0], outer: g.upper[1] });
  });

  it('makes the zones deeper with more levels and never fewer than five', () => {
    expect(buildGrid(100, 10, 7).buyZone).toEqual({ inner: 90, outer: 70 });
    expect(buildGrid(100, 10, 3).buyZone).toEqual({ inner: 90, outer: 80 });
  });

  it('takes the step from a fixed number, a percent of the price, or the ATR of the hour', () => {
    const h1 = walk(100, 110, 30, DO_H1_MS);
    expect(gridStep({ ...DEFAULT_DO_CONFIG, stepMode: 'fixed', stepValue: 27.64 }, h1, 4500)).toBe(27.64);
    expect(gridStep({ ...DEFAULT_DO_CONFIG, stepMode: 'percent', stepValue: 0.5 }, h1, 4000)).toBeCloseTo(20, 9);
    const atr = gridStep({ ...DEFAULT_DO_CONFIG, stepMode: 'atr', stepValue: 1 }, h1, 110);
    expect(atr).toBeGreaterThan(0);
    expect(gridStep({ ...DEFAULT_DO_CONFIG, stepMode: 'atr', stepValue: 2 }, h1, 110)).toBeCloseTo(2 * atr, 9);
    expect(gridStep({ ...DEFAULT_DO_CONFIG, stepMode: 'atr', stepValue: 3 }, [], 110)).toBe(0);
  });
});

describe('Diapazon-OB: position size', () => {
  it('risks the chosen share of the deposit', () => {
    // 1000 $ × 2 % = 20 $; the stop is 5 points away and a point of one lot is 100 $ → 0.04 lot
    expect(calcPositionSize(1000, 2, 5, 100)).toBeCloseTo(0.04, 9);
    expect(calcPositionSize(1000, 3, 5, 100)).toBeCloseTo(0.06, 9);
  });

  it('gives 0 for anything impossible', () => {
    expect(calcPositionSize(0, 2, 5, 100)).toBe(0);
    expect(calcPositionSize(1000, 0, 5, 100)).toBe(0);
    expect(calcPositionSize(1000, 2, 0, 100)).toBe(0);
    expect(calcPositionSize(1000, 2, 5, 0)).toBe(0);
  });
});

describe('Diapazon-OB: order book', () => {
  const book = (bid: number, ask: number): DoOrderBook => ({ bestBid: 99.9, bestAsk: 100.1, bidVolumeNear: bid, askVolumeNear: ask });
  it('confirms the side with clearly more volume and objects to the other', () => {
    expect(orderBookVerdict(book(300, 100), 'BUY', 1.5)).toBe('CONFIRMS');
    expect(orderBookVerdict(book(300, 100), 'SELL', 1.5)).toBe('CONTRADICTS');
    expect(orderBookVerdict(book(110, 100), 'BUY', 1.5)).toBe('NEUTRAL');
  });
  it('says UNAVAILABLE when the broker gives no book', () => {
    expect(orderBookVerdict(null, 'BUY', 1.5)).toBe('UNAVAILABLE');
    expect(orderBookVerdict(undefined, 'SELL', 1.5)).toBe('UNAVAILABLE');
  });
});

describe('Diapazon-OB: entry', () => {
  it('buys a hammer that came into the lower zone: stop under L2, target the centre', () => {
    const out = run(scene()).output;
    expect(out.events).toHaveLength(1);
    const p = out.position!;
    expect(p.direction).toBe('BUY');
    expect(p.pattern).toBe('HAMMER');
    expect(p.entryPrice).toBeCloseTo(84.4, 9);
    // L2 = 80 and the buffer is 0.1 × 10 = 1 → the stop is 79; the target is the centre 100
    expect(p.stopLoss).toBeCloseTo(79, 9);
    expect(p.takeProfit).toBeCloseTo(100, 9);
    expect(out.phase).toBe('BUY_ACTIVE');
    expect(out.riskReward).toBeCloseTo((100 - 84.4) / (84.4 - 79), 6);
  });

  it('puts the stop under the shadow when it went further than L2', () => {
    const p = run(scene({ low: 77, open: 82, close: 82.4, high: 82.5 })).output.position!;
    expect(p.stopLoss).toBeCloseTo(76, 9);
  });

  it('sells the mirror image at the upper zone: stop over U2, target the centre', () => {
    const p = run(scene({}, true)).output.position!;
    expect(p.direction).toBe('SELL');
    expect(p.pattern).toBe('SHOOTING_STAR');
    expect(p.stopLoss).toBeCloseTo(121, 9);
    expect(p.takeProfit).toBeCloseTo(100, 9);
  });

  it('does not enter when the candle closed under the outer edge: the range is broken', () => {
    expect(run(scene({ open: 79.5, close: 79.7, high: 79.8, low: 76 })).output.events).toHaveLength(0);
  });

  it('does not enter when the shadow never reached the zone', () => {
    expect(run(scene({ open: 94, high: 94.5, low: 91, close: 94.4 })).output.events).toHaveLength(0);
  });

  it('does not enter on a plain candle without a reversal pattern', () => {
    expect(run(scene({ open: 84, high: 84.6, low: 83.4, close: 84.1 })).output.events).toHaveLength(0);
  });

  it('does not enter while news is due or the account is paused', () => {
    expect(run(scene(), { newsBlocked: true }).output.events).toHaveLength(0);
    expect(run(scene(), { paused: true }).output.events).toHaveLength(0);
  });

  it('does not enter when the target is too close to the stop (minRr)', () => {
    expect(run(scene(), { config: { ...CONFIG, minRr: 5 } }).output.events).toHaveLength(0);
  });

  it('only trusts a candle that closed while it was watching', () => {
    const s = scene();
    const out = stepDiapazonOb(createDiapazonObState(), { currentPrice: s.price, currentTime: s.now, m15: s.m15, h1: s.h1, config: CONFIG }).output;
    expect(out.events).toHaveLength(0);
  });

  it('aims at the opposite border with the BAND target', () => {
    const p = run(scene(), { config: { ...CONFIG, tpMode: 'BAND' } }).output.position!;
    expect(p.takeProfit).toBeCloseTo(110, 9);
  });
});

describe('Diapazon-OB: order book filter', () => {
  const book = (bid: number, ask: number): DoOrderBook => ({ bestBid: 84.3, bestAsk: 84.5, bidVolumeNear: bid, askVolumeNear: ask });

  it('works on candles alone when there is no book', () => {
    const out = run(scene()).output;
    expect(out.position?.book).toBe('UNAVAILABLE');
    expect(out.analysis.bookAvailable).toBe(false);
  });

  it('keeps a confirmed entry and blocks one the book argues against', () => {
    expect(run(scene(), { orderBook: book(500, 100) }).output.position?.book).toBe('CONFIRMS');
    expect(run(scene(), { orderBook: book(100, 500) }).output.events).toHaveLength(0);
  });

  it('with requireOrderBook asks for a confirming book: none or neutral is no entry', () => {
    const strict = { config: { ...CONFIG, requireOrderBook: true } };
    expect(run(scene(), strict).output.events).toHaveLength(0);
    expect(run(scene(), { ...strict, orderBook: book(110, 100) }).output.events).toHaveLength(0);
    expect(run(scene(), { ...strict, orderBook: book(500, 100) }).output.events).toHaveLength(1);
  });
});

describe('Diapazon-OB: position', () => {
  const opened = () => run(scene());

  it('closes at the centre with a profit', () => {
    const { state } = opened();
    const next = stepDiapazonOb(state, { currentPrice: 100, currentTime: 1, m15: scene().m15, h1: scene().h1, config: CONFIG });
    const closed = next.output.events[0];
    expect(closed.type).toBe('POSITION_CLOSED');
    if (closed.type === 'POSITION_CLOSED') {
      expect(closed.reason).toBe('TAKE_PROFIT');
      expect(closed.pnlPoints).toBeCloseTo(100 - 84.4, 9);
    }
    expect(next.state.activePosition).toBeNull();
  });

  it('closes at the stop with a loss', () => {
    const { state } = opened();
    const next = stepDiapazonOb(state, { currentPrice: 78.9, currentTime: 1, m15: scene().m15, h1: scene().h1, config: CONFIG });
    const closed = next.output.events[0];
    expect(closed.type === 'POSITION_CLOSED' && closed.reason).toBe('STOP_LOSS');
    expect(closed.type === 'POSITION_CLOSED' && closed.pnlPoints).toBeLessThan(0);
  });

  it('is closed by hand at the current price', () => {
    const { state } = opened();
    const result = closeDoPosition(state, 90, 5);
    expect(result.state.activePosition).toBeNull();
    expect(result.event?.type === 'POSITION_CLOSED' && result.event.reason).toBe('MANUAL');
    expect(result.event?.type === 'POSITION_CLOSED' && result.event.pnlPoints).toBeCloseTo(90 - 84.4, 9);
  });

  it('holds one position: nothing new while it is open', () => {
    const { state } = opened();
    const s = scene();
    const again = stepDiapazonOb(state, { currentPrice: s.price, currentTime: s.now + DO_M15_MS, m15: s.m15, h1: s.h1, config: CONFIG });
    expect(again.output.events).toHaveLength(0);
    expect(again.state.activePosition).not.toBeNull();
  });
});

describe('Diapazon-OB: analysis for the screens', () => {
  it('shows the grid and how close an entry is', () => {
    const analysis = run(scene()).output.analysis;
    expect(analysis.grid?.center).toBe(100);
    expect(analysis.watch.direction).toBe('BUY');
    expect(analysis.watch.done).toEqual([true, true, true, true, true]);
  });

  it('has no grid while there is no 1-hour history', () => {
    const s = scene();
    const out = stepDiapazonOb(createDiapazonObState(), { currentPrice: 100, currentTime: s.now, m15: s.m15, h1: [], config: CONFIG }).output;
    expect(out.analysis.grid).toBeNull();
    expect(out.analysis.watch.done[0]).toBe(false);
  });
});
