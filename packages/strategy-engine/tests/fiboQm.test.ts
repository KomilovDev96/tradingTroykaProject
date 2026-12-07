import { describe, expect, it } from 'vitest';
import {
  analyzeFiboQm,
  Candle,
  closeFiboQmPosition,
  createFiboQmState,
  detectFiboQmSetup,
  FIBO_QM_SL_BUFFER_POINTS,
  FIBO_QM_TIMEFRAME_MS as M30,
  stepFiboQm,
  type FiboQmState,
} from '../src';

const BASE = Date.UTC(2026, 0, 5, 8, 0, 0);
const c = (i: number, o: number, h: number, l: number, cl: number): Candle => ({ time: BASE + i * M30, open: o, high: h, low: l, close: cl });

/**
 * BUY lesson setup (30m). idx 2 = swing low 100, idx 6 = OLD HIGH 120, idx 9 = Lower-Low 98,
 * idx 12 = the SIGNAL candle: a single candle whose body breaks the old high (open 104 → close 144, low 100).
 * Fib: 0 = 100 (low shadow), 1 = 144 (body edge), range 44 → 0.5 = 122, 0.618 = 127.19, 1.618 = 171.19, 2.618 = 215.19.
 */
const BUY_HISTORY: Candle[] = [
  c(0, 110, 111, 107, 108),
  c(1, 108, 109, 105, 106),
  c(2, 106, 107, 100, 104),
  c(3, 104, 108, 102, 107),
  c(4, 107, 110, 106, 109),
  c(5, 109, 113, 108, 112),
  c(6, 112, 120, 111, 114),
  c(7, 114, 115, 109, 110),
  c(8, 110, 111, 105, 106),
  c(9, 106, 107, 98, 103),
  c(10, 103, 106, 101, 104),
  c(11, 104, 107, 102, 105),
];
const BUY_SIGNAL = c(12, 104, 146, 100, 144);
const BUY_AFTER = c(13, 144, 150, 130, 148); // low 130 > candle 11's high 107 → imbalance 107…130
const BUY = [...BUY_HISTORY, BUY_SIGNAL, BUY_AFTER];

/** SELL mirror: every price p becomes 300 − p (high/low swap). */
const flip = (candles: Candle[]): Candle[] => candles.map((k) => ({ time: k.time, open: 300 - k.open, high: 300 - k.low, low: 300 - k.high, close: 300 - k.close }));
const SELL = flip(BUY);

const tick = (state: FiboQmState, candles: Candle[], price: number, time: number) => stepFiboQm(state, { currentPrice: price, currentTime: time, candles });
const closedAt = (k: Candle) => k.time + M30;

describe('Fibo QM detector — BUY', () => {
  it('finds the old high, the Lower-Low and the signal candle', () => {
    const s = detectFiboQmSetup(BUY, 12)!;
    expect(s.direction).toBe('BUY');
    expect(s.oldLevel).toBe(120);
    expect(s.qmExtreme).toBe(98);
    expect(s.signalCandle.time).toBe(BUY_SIGNAL.time);
    expect(s.valid).toBe(true);
  });

  it('draws the Fibo from the low shadow (0) to the body edge (1) with the 1.618 / 2.618 extensions above', () => {
    const s = detectFiboQmSetup(BUY, 12)!;
    expect(s.fibZero).toBe(100);
    expect(s.fibOne).toBe(144);
    expect(s.levels.l50).toBeCloseTo(122);
    expect(s.levels.l618).toBeCloseTo(127.192);
    expect(s.levels.l786).toBeCloseTo(134.584);
    expect(s.takeProfit1).toBeCloseTo(171.192);
    expect(s.takeProfit2).toBeCloseTo(215.192);
  });

  it('lists the five entries: zone 1, 0.5, 0.618, IMB, OB', () => {
    const e = detectFiboQmSetup(BUY, 12)!.entries;
    expect(e.zone1).toBe(144);
    expect(e.fib50).toBeCloseTo(122);
    expect(e.fib618).toBeCloseTo(127.192);
    expect(e.imb).toEqual({ top: 130, bottom: 107 }); // candle 11 max shadow … candle 13 min shadow
    expect(e.ob.top).toBe(146); // max shadow
    expect(e.ob.bottom).toBe(104); // min body
    expect(e.ob.fib786).toBeCloseTo(146 - 0.786 * 42);
  });

  it('has no imbalance until the candle after the signal exists', () => {
    expect(detectFiboQmSetup([...BUY_HISTORY, BUY_SIGNAL], 12)!.entries.imb).toBeNull();
  });

  it('stop loss is below the signal candle low (project assumption)', () => {
    expect(detectFiboQmSetup(BUY, 12)!.stopLoss).toBe(100 - FIBO_QM_SL_BUFFER_POINTS);
  });

  it('rejects the setup when entries 2/3 would not sit above the old high', () => {
    const small = c(12, 104, 125, 100, 124); // 0.5 level = 112 < old high 120
    const s = detectFiboQmSetup([...BUY_HISTORY, small], 12)!;
    expect(s.valid).toBe(false);
    expect(s.rejectReason).toBe('ENTRY_BELOW_OLD_LEVEL');
  });

  it('needs a Lower-Low first (Quasimodo)', () => {
    const noLL = BUY_HISTORY.map((k) => (k.time === BUY_HISTORY[9].time ? c(9, 106, 107, 101, 103) : k));
    expect(detectFiboQmSetup([...noLL, BUY_SIGNAL], 12)).toBeNull();
  });

  it('needs the BODY to break: a shadow poke above the old high is not a signal', () => {
    expect(detectFiboQmSetup([...BUY_HISTORY, c(12, 104, 126, 100, 118)], 12)).toBeNull();
  });

  it('needs a bullish candle', () => {
    expect(detectFiboQmSetup([...BUY_HISTORY, c(12, 146, 146, 100, 125)], 12)).toBeNull();
  });

  it('only the FIRST candle that closes above the old high is the signal', () => {
    const second = c(13, 144, 160, 140, 158);
    expect(detectFiboQmSetup([...BUY_HISTORY, BUY_SIGNAL, second], 13)).toBeNull();
  });
});

describe('Fibo QM detector — SELL (exact mirror)', () => {
  it('finds the old low and mirrors the fib, entries, stop and targets', () => {
    const s = detectFiboQmSetup(SELL, 12)!;
    expect(s.direction).toBe('SELL');
    expect(s.oldLevel).toBe(180);
    expect(s.fibZero).toBe(200); // high shadow
    expect(s.fibOne).toBe(156); // body edge (close)
    expect(s.levels.l50).toBeCloseTo(178);
    expect(s.valid).toBe(true);
    expect(s.entries.zone1).toBe(156);
    expect(s.entries.imb).toEqual({ top: 193, bottom: 170 });
    expect(s.entries.ob).toMatchObject({ top: 196, bottom: 154 });
    expect(s.stopLoss).toBe(200 + FIBO_QM_SL_BUFFER_POINTS);
    expect(s.takeProfit1).toBeCloseTo(300 - 171.192);
    expect(s.takeProfit2).toBeCloseTo(300 - 215.192);
  });
});

describe('Fibo QM analysis', () => {
  it('reports structure, swings, the setup and which entries price already touched', () => {
    const a = analyzeFiboQm(BUY, closedAt(BUY_AFTER));
    expect(a.setup?.direction).toBe('BUY');
    expect(a.lastSwingHigh?.price).toBe(120);
    expect(a.lastSwingLow?.price).toBe(98);
    // Candle 13 only traded 130…150: zone 1 (144) touched, 0.5 / 0.618 not yet, IMB top (130) touched, OB top (146) touched.
    expect(a.entriesTouched).toEqual([true, false, false, true, true]);
  });
});

describe('Fibo QM engine', () => {
  const start = (candles: Candle[]) => tick(createFiboQmState(), candles, 105, closedAt(candles[candles.length - 1])).state;

  it('opens a BUY at zone 1 when the signal candle closes, and never replays history on the first tick', () => {
    const first = tick(createFiboQmState(), BUY, 148, closedAt(BUY_AFTER));
    expect(first.output.position).toBeNull(); // history is not replayed
    const state = start(BUY_HISTORY);
    const r = tick(state, [...BUY_HISTORY, BUY_SIGNAL], 144, closedAt(BUY_SIGNAL));
    expect(r.output.signal).toBe('BUY');
    expect(r.output.phase).toBe('BUY_ACTIVE');
    expect(r.output.position).toMatchObject({ entryPrice: 144, stopLoss: 99, signalTime: BUY_SIGNAL.time });
    expect(r.output.events.map((e) => e.type)).toEqual(['SIGNAL_CONFIRMED']);
    expect(r.output.riskReward).toBeCloseTo((215.192 - 144) / 45);
  });

  it('TP1 (1.618) moves the stop to breakeven, TP2 (2.618) closes in profit', () => {
    let { state } = tick(start(BUY_HISTORY), [...BUY_HISTORY, BUY_SIGNAL], 144, closedAt(BUY_SIGNAL));
    const t = closedAt(BUY_SIGNAL) + 60_000;
    const hit1 = tick(state, BUY, 172, t);
    expect(hit1.output.events.map((e) => e.type)).toEqual(['TARGET_REACHED', 'STOP_LOSS_MOVED']);
    expect(hit1.output.position).toMatchObject({ stopLoss: 144, stage: 1, targetsHit: 1 });
    const hit2 = tick(hit1.state, BUY, 216, t + 1000);
    const closed = hit2.output.events.find((e) => e.type === 'POSITION_CLOSED');
    expect(closed).toMatchObject({ reason: 'TAKE_PROFIT', pnlPoints: 72 });
    expect(hit2.output.phase).toBe('TAKE_PROFIT_HIT');
    expect(hit2.output.position).toBeNull();
  });

  it('closes at the stop below the signal candle low', () => {
    const { state } = tick(start(BUY_HISTORY), [...BUY_HISTORY, BUY_SIGNAL], 144, closedAt(BUY_SIGNAL));
    const r = tick(state, BUY, 98.5, closedAt(BUY_SIGNAL) + 60_000);
    expect(r.output.events.find((e) => e.type === 'POSITION_CLOSED')).toMatchObject({ reason: 'STOP_LOSS', pnlPoints: -45.5 });
    expect(r.output.phase).toBe('STOP_LOSS_HIT');
  });

  it('opens a SELL on the mirrored setup with mirrored stop and targets', () => {
    const history = SELL.slice(0, 12);
    const { output } = tick(start(history), [...history, SELL[12]], 156, closedAt(SELL[12]));
    expect(output.position).toMatchObject({ direction: 'SELL', entryPrice: 156, stopLoss: 201 });
    const t = closedAt(SELL[12]) + 60_000;
    const tp1 = tick(tick(start(history), [...history, SELL[12]], 156, closedAt(SELL[12])).state, SELL, 128, t);
    expect(tp1.output.position).toMatchObject({ stopLoss: 156, targetsHit: 1 });
  });

  it('does not trade a rejected setup and takes no new setup while a position is open', () => {
    const small = c(12, 104, 125, 100, 124);
    expect(tick(start(BUY_HISTORY), [...BUY_HISTORY, small], 124, closedAt(small)).output.position).toBeNull();
    const paused = stepFiboQm(start(BUY_HISTORY), { currentPrice: 144, currentTime: closedAt(BUY_SIGNAL), candles: [...BUY_HISTORY, BUY_SIGNAL], paused: true });
    expect(paused.output.position).toBeNull();
  });

  it('manual close releases the engine', () => {
    const { state } = tick(start(BUY_HISTORY), [...BUY_HISTORY, BUY_SIGNAL], 144, closedAt(BUY_SIGNAL));
    const closed = closeFiboQmPosition(state, 150, closedAt(BUY_SIGNAL) + 1000);
    expect(closed.event).toMatchObject({ reason: 'MANUAL', pnlPoints: 6 });
    expect(closed.state.activePosition).toBeNull();
  });
});
