import { describe, expect, it } from 'vitest';
import {
  analyzeFiboQm,
  Candle,
  closeFiboQmPosition,
  createFiboQmState,
  detectFiboQmSetup,
  fiboQmLevels,
  FIBO_QM_TIMEFRAME_MS as M30,
  stepFiboQm,
  type FiboQmState,
} from '../src';

const BASE = Date.UTC(2026, 0, 5, 8, 0, 0);
const c = (i: number, o: number, h: number, l: number, cl: number): Candle => ({ time: BASE + i * M30, open: o, high: h, low: l, close: cl });

/**
 * BUY: idx 3 = earlier swing high 130, idx 6 = swing low 108, idx 9 = LAST swing high of the downtrend 120,
 * idx 12 = the minimum 98 and a hammer, idx 15 = the first candle whose shadow breaks 120 (high 124).
 * Fib: 0 = 98, 1 = 124, range 26.
 */
const HISTORY: Candle[] = [
  c(0, 118, 121, 116, 120),
  c(1, 120, 124, 118, 123),
  c(2, 123, 127, 121, 126),
  c(3, 126, 130, 122, 123),
  c(4, 123, 124, 116, 117),
  c(5, 117, 118, 112, 113),
  c(6, 113, 114, 108, 112),
  c(7, 112, 116, 111, 115),
  c(8, 115, 118, 113, 117),
  c(9, 117, 120, 114, 115),
  c(10, 115, 116, 109, 110),
  c(11, 110, 111, 104, 105),
  c(12, 104, 106, 98, 105.5), // hammer at the minimum
  c(13, 105.5, 112, 105, 111),
  c(14, 111, 118, 108, 117), // low 108 > hammer high 106 → imbalance 106…108
];
const BREAK = c(15, 117, 124, 116, 119); // shadow above 120, body below: still a break
const BUY = [...HISTORY, BREAK];

/** SELL mirror: every price p becomes 300 − p (high/low swap). */
const flip = (candles: Candle[]): Candle[] => candles.map((k) => ({ time: k.time, open: 300 - k.open, high: 300 - k.low, low: 300 - k.high, close: 300 - k.close }));
const SELL = flip(BUY);

const tick = (state: FiboQmState, candles: Candle[], price: number, time: number) => stepFiboQm(state, { currentPrice: price, currentTime: time, candles });
const closedAt = (k: Candle) => k.time + M30;

describe('Fibo QM levels', () => {
  it("matches the owner's control example", () => {
    const l = fiboQmLevels(3910.21, 3982.282);
    expect(l.l50).toBeCloseTo(3946.246, 2);
    expect(l.l618).toBeCloseTo(3954.75, 2);
    expect(l.tp1).toBeCloseTo(4026.822, 2);
    expect(l.tp2).toBeCloseTo(4098.893, 2);
  });
});

describe('Fibo QM detector', () => {
  it('BUY: last swing high of the downtrend broken by a shadow; fib from the minimum to that candle high', () => {
    const s = detectFiboQmSetup(BUY, 15)!;
    expect(s.direction).toBe('BUY');
    expect(s.oldLevel).toBe(120); // not the higher 130
    expect(s.fibZero).toBe(98);
    expect(s.fibOne).toBe(124);
    expect(s.stopLoss).toBe(98);
    expect(s.takeProfit1).toBeCloseTo(98 + 1.618 * 26);
    expect(s.takeProfit2).toBeCloseTo(98 + 2.618 * 26);
  });

  it('BUY: five entries — level 1, 0.5, 0.618, IMB after the hammer, OB of the hammer', () => {
    const e = detectFiboQmSetup(BUY, 15)!.entries;
    expect(e.main).toBe(124);
    expect(e.fib50).toBe(111);
    expect(e.fib618).toBeCloseTo(114.068);
    expect(e.imb).toEqual({ top: 108, bottom: 106 });
    expect(e.ob).toEqual({ top: 106, bottom: 104 }); // upper shadow … lower edge of the body
  });

  it('has no entries 4 and 5 without a hammer', () => {
    const noHammer = BUY.map((k, i) => (i === 12 ? c(12, 105, 106, 98, 99) : k));
    const s = detectFiboQmSetup(noHammer, 15)!;
    expect(s.hammer).toBeNull();
    expect(s.entries.imb).toBeNull();
    expect(s.entries.ob).toBeNull();
  });

  it('SELL is the exact mirror', () => {
    const s = detectFiboQmSetup(SELL, 15)!;
    expect(s.direction).toBe('SELL');
    expect(s.oldLevel).toBe(180);
    expect(s.fibZero).toBe(202);
    expect(s.fibOne).toBe(176);
    expect(s.stopLoss).toBe(202);
    expect(s.takeProfit1).toBeCloseTo(300 - (98 + 1.618 * 26));
    expect(s.entries.imb).toEqual({ top: 194, bottom: 192 });
    expect(s.entries.ob).toEqual({ top: 196, bottom: 194 });
  });

  it('needs the shadow to actually go above the swing high', () => {
    expect(detectFiboQmSetup([...HISTORY, c(15, 117, 120, 116, 119)], 15)).toBeNull();
  });

  it('only the first candle that breaks it counts', () => {
    expect(detectFiboQmSetup([...BUY, c(16, 119, 128, 118, 127)], 16)).toBeNull();
  });

  it('needs a downtrend: no lower low, no setup', () => {
    // Every low after the broken high stays above the previous swing low (108).
    const noLowerLow = BUY.map((k, i) =>
      i >= 10 && i <= 14 ? { time: k.time, open: Math.max(k.open, 109.5), high: Math.max(k.high, 110), low: Math.max(k.low, 109), close: Math.max(k.close, 109.5) } : k,
    );
    expect(detectFiboQmSetup(noLowerLow, 15)).toBeNull();
  });

  it('needs a downtrend: the broken high must be lower than the one before', () => {
    const earlier = [c(0, 112, 115, 111, 114), c(1, 114, 116, 113, 115), c(2, 115, 117, 114, 116), c(3, 116, 119, 114, 115), c(4, 115, 118, 114, 115)];
    const higherHigh = [...earlier, ...BUY.slice(5)];
    expect(detectFiboQmSetup(higherHigh, 15)).toBeNull();
  });
});

describe('Fibo QM analysis', () => {
  it('marks which entries price reached and when the setup is dead', () => {
    const after = c(16, 119, 120, 110, 112);
    const a = analyzeFiboQm([...BUY, after], closedAt(after));
    expect(a.setup?.fibOne).toBe(124);
    expect(a.entriesTouched).toEqual([false, true, true, false, false]);
    expect(a.invalidated).toBe(false);
    const dead = c(17, 112, 113, 97, 99);
    expect(analyzeFiboQm([...BUY, after, dead], closedAt(dead)).invalidated).toBe(true);
  });
});

describe('Fibo QM engine', () => {
  const armed = () => {
    const first = tick(createFiboQmState(), HISTORY, 117, closedAt(HISTORY[14]));
    return tick(first.state, BUY, 119, closedAt(BREAK));
  };
  const later = closedAt(BREAK) + 60_000;

  it('waits for price at level 1 after the breaking candle closes', () => {
    const r = armed();
    expect(r.output.phase).toBe('PENDING_ENTRY');
    expect(r.output.pending?.entries.main).toBe(124);
    expect(r.output.position).toBeNull();
    const filled = tick(r.state, BUY, 124, later);
    expect(filled.output.signal).toBe('BUY');
    expect(filled.output.position).toMatchObject({ entryPrice: 124, stopLoss: 98 });
    expect(filled.output.events.map((e) => e.type)).toEqual(['SIGNAL_CONFIRMED']);
  });

  it('drops the setup if price reaches level 0 before the entry', () => {
    const r = tick(armed().state, BUY, 98, later);
    expect(r.output.pending).toBeNull();
    expect(r.output.position).toBeNull();
  });

  it('closes at TP1 (1.618) with no breakeven move on the way', () => {
    const open = tick(armed().state, BUY, 124, later);
    const near = tick(open.state, BUY, 139, later + 1);
    expect(near.output.position?.stopLoss).toBe(98);
    const done = tick(near.state, BUY, 141, later + 2);
    expect(done.output.events[0]).toMatchObject({ reason: 'TAKE_PROFIT', pnlPoints: 17 });
    expect(done.output.phase).toBe('TAKE_PROFIT_HIT');
  });

  it('stops out at level 0 exactly', () => {
    const open = tick(armed().state, BUY, 124, later);
    expect(tick(open.state, BUY, 98.1, later + 1).output.position).not.toBeNull();
    expect(tick(open.state, BUY, 98, later + 1).output.events[0]).toMatchObject({ reason: 'STOP_LOSS', pnlPoints: -26 });
  });

  it('trades the SELL mirror', () => {
    const first = tick(createFiboQmState(), flip(HISTORY), 183, closedAt(HISTORY[14]));
    const pending = tick(first.state, SELL, 181, closedAt(BREAK));
    const open = tick(pending.state, SELL, 176, later);
    expect(open.output.position).toMatchObject({ direction: 'SELL', entryPrice: 176, stopLoss: 202 });
    expect(tick(open.state, SELL, 159, later + 1).output.events[0]).toMatchObject({ reason: 'TAKE_PROFIT' });
  });

  it('never replays history on the first tick; paused takes nothing; manual close releases', () => {
    expect(tick(createFiboQmState(), BUY, 130, closedAt(BREAK)).output.pending).toBeNull();
    const first = tick(createFiboQmState(), HISTORY, 117, closedAt(HISTORY[14]));
    expect(stepFiboQm(first.state, { currentPrice: 124, currentTime: closedAt(BREAK), candles: BUY, paused: true }).output.pending).toBeNull();
    const open = tick(armed().state, BUY, 124, later);
    const closed = closeFiboQmPosition(open.state, 126, later + 1);
    expect(closed.event).toMatchObject({ reason: 'MANUAL', pnlPoints: 2 });
    expect(closed.state.activePosition).toBeNull();
  });
});
