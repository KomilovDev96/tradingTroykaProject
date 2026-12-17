import { describe, expect, it } from 'vitest';
import {
  analyzeFiboQm,
  Candle,
  closeFiboQmPosition,
  createFiboQmState,
  detectFiboQmSetup,
  isCompleteFiboQmSetup,
  latestFiboQmSetup,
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

  it('without the IMB and the OB (no hammer) there is no entry at all', () => {
    const noHammer = BUY.map((k, i) => (i === 12 ? c(12, 105, 106, 98, 99) : k));
    const s = detectFiboQmSetup(noHammer, 15)!;
    expect(s.hammer).toBeNull();
    expect(s.entries.imb).toBeNull();
    expect(s.entries.ob).toBeNull();
    expect(isCompleteFiboQmSetup(s)).toBe(false);
    expect(latestFiboQmSetup(noHammer)).toBeNull();
    const first = tick(createFiboQmState(), noHammer.slice(0, 15), 117, closedAt(HISTORY[14]));
    expect(tick(first.state, noHammer, 119, closedAt(BREAK)).output.pending).toBeNull();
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
    expect(a.entryTimes).toEqual([null, after.time, after.time, null, null]);
    expect(a.exit).toBeNull();
    expect(a.setup).toMatchObject({ priorHigh: { price: 130 }, priorLow: { price: 108 } });
    expect(a.invalidated).toBe(false);
    const dead = c(17, 112, 113, 97, 99);
    expect(analyzeFiboQm([...BUY, after, dead], closedAt(dead)).invalidated).toBe(true);
  });
});

describe('Fibo QM exit point', () => {
  it('marks TP1, then TP2 or the stop after the main entry', () => {
    const entry = c(16, 119, 126, 118, 125);
    const target = c(17, 125, 141, 124, 140);
    const half = analyzeFiboQm([...BUY, entry, target], closedAt(target));
    expect(half).toMatchObject({ tp1Time: target.time, exit: null });
    const second = c(18, 140, 167, 139, 166);
    const a = analyzeFiboQm([...BUY, entry, target, second], closedAt(second));
    expect(a.entryTimes?.[0]).toBe(entry.time);
    expect(a.exit).toMatchObject({ time: second.time, reason: 'TAKE_PROFIT' });
    const stop = c(17, 125, 126, 98, 99);
    const b = analyzeFiboQm([...BUY, entry, stop], closedAt(stop));
    expect(b.exit).toMatchObject({ price: 98, reason: 'STOP_LOSS' });
    expect(b.invalidated).toBe(false);
  });

  describe('one candle with TP1 (140.068) and a return to the entry (124)', () => {
    const entry = c(16, 119, 126, 118, 125);
    const run = (...rest: Candle[]) => analyzeFiboQm([...BUY, entry, ...rest], closedAt(rest[rest.length - 1]));

    it('a wick alone does not close: it may have come before TP1', () => {
      const both = c(17, 125, 141, 120, 135);
      expect(run(both)).toMatchObject({ tp1Time: both.time, exit: null });
      const next = c(18, 135, 136, 124, 130);
      expect(run(both, next).exit).toEqual({ time: next.time, price: 124, reason: 'BREAKEVEN' });
    });

    it('closing back at the entry proves the return came after TP1', () => {
      const both = c(17, 125, 141, 120, 123);
      expect(run(both).exit).toEqual({ time: both.time, price: 124, reason: 'BREAKEVEN' });
    });

    it('mirrors for SELL', () => {
      const candles = flip([...BUY, entry, c(17, 125, 141, 120, 123)]);
      expect(analyzeFiboQm(candles, closedAt(candles[17])).exit).toMatchObject({ price: 176, reason: 'BREAKEVEN' });
    });
  });

  it('ignores entry levels touched after TP1', () => {
    const entry = c(16, 119, 126, 118, 125);
    const target = c(17, 125, 141, 124, 140);
    const later = c(18, 140, 141, 105, 106);
    const a = analyzeFiboQm([...BUY, entry, target, later], closedAt(later));
    expect(a.entryTimes).toEqual([entry.time, null, null, null, null]);
  });
});

describe('Fibo QM readiness', () => {
  const at = (candles: Candle[]) => analyzeFiboQm(candles, closedAt(candles[candles.length - 1])).progress;

  it('grows step by step towards the entry', () => {
    expect(at(HISTORY)).toEqual({ direction: 'BUY', done: [true, true, true, false, false, false], level: 120 });
    expect(at(BUY)).toEqual({ direction: 'BUY', done: [true, true, true, true, true, false], level: 124 });
    expect(at([...BUY, c(16, 119, 126, 118, 125)])?.done).toEqual([true, true, true, true, true, true]);
  });

  it('is the exact mirror at every step', () => {
    for (let n = 6; n <= BUY.length; n++) {
      const up = at(BUY.slice(0, n));
      const down = at(flip(BUY.slice(0, n)));
      expect(down?.done).toEqual(up?.done);
      if (up) expect(down).toMatchObject({ direction: up.direction === 'BUY' ? 'SELL' : 'BUY', level: 300 - up.level });
    }
  });

  it('mirrors for SELL', () => {
    expect(at(flip(HISTORY))).toEqual({ direction: 'SELL', done: [true, true, true, false, false, false], level: 180 });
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

  it('arms the setup only once the imbalance has formed after the breaking candle', () => {
    const history = HISTORY.map((k, i) => (i === 14 ? c(14, 111, 118, 105.5, 117) : k));
    const breaking = c(15, 117, 124, 111, 119);
    const gap = c(16, 119, 123, 118.5, 122);
    const first = tick(createFiboQmState(), history, 117, closedAt(history[14]));
    const early = tick(first.state, [...history, breaking], 119, closedAt(breaking));
    expect(early.output.pending).toBeNull();
    const armedLate = tick(early.state, [...history, breaking, gap], 122, closedAt(gap));
    expect(armedLate.output.pending?.entries.imb).toEqual({ top: 118.5, bottom: 118 });
  });

  it('drops the setup if price reaches level 0 before the entry', () => {
    const r = tick(armed().state, BUY, 98, later);
    expect(r.output.pending).toBeNull();
    expect(r.output.position).toBeNull();
  });

  describe('PnL of the two halves (entry 124, stop 98, TP1 140.068, TP2 166.068)', () => {
    const opened = () => tick(armed().state, BUY, 124, later).state;
    const half = () => tick(opened(), BUY, 141, later + 1);
    const pnl = (event: unknown) => (event as { pnlPoints: number }).pnlPoints;

    it('stop before TP1 loses the whole position', () => {
      expect(tick(opened(), BUY, 98.1, later + 1).output.position).not.toBeNull();
      expect(tick(opened(), BUY, 98, later + 1).output.events[0]).toMatchObject({ reason: 'STOP_LOSS', pnlPoints: -26 });
    });

    it('TP1 books half and moves the stop to the entry', () => {
      const r = half();
      expect(r.output.events).toEqual([{ type: 'TARGET_HIT', signalId: r.output.position!.signalId, target: 1, stopLoss: 124 }]);
      expect(r.output.position).toMatchObject({ targetsHit: 1, stopLoss: 124 });
      expect(r.output.pnlPoints).toBeCloseTo((16.068 + 17) / 2);
    });

    it('TP1 + TP2', () => {
      const done = tick(half().state, BUY, 167, later + 2);
      expect(done.output.events[0]).toMatchObject({ reason: 'TAKE_PROFIT', exitPrice: 167 });
      expect(pnl(done.output.events[0])).toBeCloseTo((16.068 + 43) / 2);
      expect(done.output.phase).toBe('TAKE_PROFIT_HIT');
    });

    it('TP1 + breakeven stop keeps the profit of the first half', () => {
      expect(tick(half().state, BUY, 124.1, later + 2).output.position).not.toBeNull();
      const done = tick(half().state, BUY, 124, later + 2);
      expect(done.output.events[0]).toMatchObject({ reason: 'STOP_LOSS', exitPrice: 124, stopLoss: 124 });
      expect(pnl(done.output.events[0])).toBeCloseTo(16.068 / 2);
    });

    it('manual close before and after TP1', () => {
      expect(closeFiboQmPosition(opened(), 126, later + 1).event).toMatchObject({ reason: 'MANUAL', pnlPoints: 2 });
      const after = closeFiboQmPosition(half().state, 150, later + 2);
      expect(pnl(after.event)).toBeCloseTo((16.068 + 26) / 2);
      expect(after.state.activePosition).toBeNull();
    });
  });

  it('takes the waiting order back after a restart', () => {
    const r = tick(createFiboQmState(), BUY, 119, closedAt(BREAK));
    expect(r.output.phase).toBe('PENDING_ENTRY');
    expect(tick(r.state, BUY, 124, later).output.signal).toBe('BUY');
  });

  it('trades the SELL mirror', () => {
    const first = tick(createFiboQmState(), flip(HISTORY), 183, closedAt(HISTORY[14]));
    const pending = tick(first.state, SELL, 181, closedAt(BREAK));
    const open = tick(pending.state, SELL, 176, later);
    expect(open.output.position).toMatchObject({ direction: 'SELL', entryPrice: 176, stopLoss: 202 });
    const half = tick(open.state, SELL, 159, later + 1);
    expect(half.output.events[0]).toMatchObject({ type: 'TARGET_HIT' });
    expect(half.output.position?.stopLoss).toBe(176);
    expect(tick(half.state, SELL, 133, later + 2).output.events[0]).toMatchObject({ reason: 'TAKE_PROFIT' });
    expect(tick(half.state, SELL, 176, later + 2).output.events[0]).toMatchObject({ reason: 'STOP_LOSS', exitPrice: 176 });
  });

  it('never replays history on the first tick; paused takes nothing', () => {
    expect(tick(createFiboQmState(), BUY, 130, closedAt(BREAK)).output.pending).toBeNull();
    const first = tick(createFiboQmState(), HISTORY, 117, closedAt(HISTORY[14]));
    expect(stepFiboQm(first.state, { currentPrice: 124, currentTime: closedAt(BREAK), candles: BUY, paused: true }).output.pending).toBeNull();
  });

  it('takes an entry missed during a restart only while its outcome is still open', () => {
    const entry: Candle = { time: BUY[BUY.length - 1].time + M30, open: 120, high: 125, low: 119, close: 123 };
    const seen = [...BUY, entry];
    const now = entry.time + 1000;
    const restart = (candles: Candle[], price: number) => stepFiboQm(createFiboQmState(), { currentPrice: price, currentTime: now, candles }).output;

    const taken = restart(seen, 123);
    expect(taken.events[0]).toMatchObject({ type: 'SIGNAL_CONFIRMED', recovered: true });
    expect(taken.position).toMatchObject({ entryPrice: 124, stopLoss: 98, confirmationTime: entry.time });
    // Stop or TP1 already passed: the result is known, so nothing is opened afterwards.
    expect(restart(seen, 97).position).toBeNull();
    expect(restart(seen, 141).position).toBeNull();
    expect(restart([...BUY, { ...entry, high: 141 }], 123).position).toBeNull();
  });
});

describe('Fibo QM on other timeframes', () => {
  // The same scene stretched to H1 or squeezed to M5: only the candle length differs, the rules are the same.
  const at = (ms: number) => (k: Candle): Candle => ({ ...k, time: BASE + ((k.time - BASE) / M30) * ms });
  for (const [name, ms] of [['H1', 3_600_000], ['H4', 14_400_000], ['M5', 300_000]] as const) {
    it(`${name}: arms the setup and enters at level 1 when told the candle length`, () => {
      const history = HISTORY.map(at(ms));
      const buy = BUY.map(at(ms));
      const run = (state: FiboQmState, candles: Candle[], price: number, time: number) => stepFiboQm(state, { currentPrice: price, currentTime: time, candles, timeframeMs: ms });
      const first = run(createFiboQmState(), history, 117, history[14].time + ms);
      const armed = run(first.state, buy, 119, buy[15].time + ms);
      expect(armed.output.phase).toBe('PENDING_ENTRY');
      expect(armed.output.pending?.entries.main).toBe(124);
      const filled = run(armed.state, buy, 124, buy[15].time + ms + 60_000);
      expect(filled.output.position).toMatchObject({ entryPrice: 124, stopLoss: 98 });
    });
  }
});
