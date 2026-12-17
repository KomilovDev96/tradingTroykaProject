import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types';
import { analyzeBs, BS_ATR_MULT, BS_TIMEFRAME_MS, bsAtr, closeBsPosition, createBsState, detectBsSetup, stepBankSweep, type BsState } from '../src/bankSweep';

const F = BS_TIMEFRAME_MS;
const T0 = Date.UTC(2026, 4, 5, 8); // 5 May 2026, 08:00 UTC
const at = (i: number) => T0 + i * F;

const bar = (i: number, open: number, close: number, high: number, low: number): Candle => ({ time: at(i), open, close, high, low });

/** Flat candles around 2000 (body 0.2, range 4) with one clear swing low (index 10, 1990) and one clear swing high (index 12, 2010). */
function flat(count: number): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    let high = 2002;
    let low = 1998;
    if (i === 10) low = 1990;
    if (i === 12) high = 2010;
    out.push(bar(i, 2000, 2000.2, high, low));
  }
  return out;
}

/** The low swing (1990) is swept by candle 30 (low 1985), which closes back above it with a strong bullish body. */
const buySweepCandle = (i: number) => bar(i, 1992, 2003, 2004, 1985);
/** Mirror: the high swing (2010) is swept by candle 30 (high 2015), which closes back below it with a strong bearish body. */
const sellSweepCandle = (i: number) => bar(i, 2008, 1997, 2015, 1996);

describe('detectBsSetup', () => {
  it('BUY: the low swing is swept and the same candle is a strong bullish candle', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    const setup = detectBsSetup(candles, null);
    expect(setup?.direction).toBe('BUY');
    expect(setup?.sweep.level).toBe(1990);
    expect(setup?.sweep.extreme).toBe(1985);
    expect(setup?.candleTime).toBe(at(30));
  });

  it('SELL: the high swing is swept and the candle is a strong bearish candle', () => {
    const candles = [...flat(30), sellSweepCandle(30)];
    const setup = detectBsSetup(candles, null);
    expect(setup?.direction).toBe('SELL');
    expect(setup?.sweep.level).toBe(2010);
  });

  it('no signal when the candle that swept is weak (body not above the average)', () => {
    const candles = [...flat(30), bar(30, 1999.9, 2000, 2001, 1985)];
    expect(detectBsSetup(candles, null)).toBeNull();
  });

  it('no signal when the shadow only touches: a CLOSE below the swing is a real break, not a sweep', () => {
    const candles = [...flat(30), bar(30, 1999, 1988, 2000, 1986)];
    expect(detectBsSetup(candles, null)).toBeNull();
  });

  it('the displacement may come up to 3 candles after the sweep candle, not later', () => {
    const sweep = bar(30, 1998, 1996, 1999, 1985); // swept the low, closed inside, but weak and bearish
    const quiet = (i: number) => bar(i, 1996, 1996.1, 1997, 1995);
    const strong = (i: number) => bar(i, 1997, 2008, 2009, 1996);
    expect(detectBsSetup([...flat(30), sweep, strong(31)], null)?.direction).toBe('BUY');
    expect(detectBsSetup([...flat(30), sweep, quiet(31), quiet(32), strong(33)], null)?.direction).toBe('BUY');
    expect(detectBsSetup([...flat(30), sweep, quiet(31), quiet(32), quiet(33), strong(34)], null)).toBeNull();
  });

  it('never two signals in the same direction in a row, and at least 6 candles between signals', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    expect(detectBsSetup(candles, { time: at(2), direction: 'BUY' })).toBeNull();
    // the other direction would need its own sweep: there is none here
    expect(detectBsSetup(candles, { time: at(2), direction: 'SELL' })?.direction).toBe('BUY');
    expect(detectBsSetup(candles, { time: at(26), direction: 'SELL' })).toBeNull(); // only 4 candles after the last signal
    expect(detectBsSetup(candles, { time: at(24), direction: 'SELL' })?.direction).toBe('BUY'); // 6 candles
  });

  it('needs enough candles', () => {
    expect(detectBsSetup([buySweepCandle(0)], null)).toBeNull();
  });
});

describe('analyzeBs', () => {
  it('shows the swings, the live sweep and the three steps', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    const a = analyzeBs(candles, at(31) + 5000, null);
    expect(a.swingLow?.price).toBe(1990);
    expect(a.swingHigh?.price).toBe(2010);
    expect(a.sweep?.direction).toBe('BUY');
    expect(a.watch).toEqual({ direction: 'BUY', done: [true, true, true] });
  });

  it('without a sweep the first step is done and the rest wait', () => {
    const a = analyzeBs(flat(30), at(30) + 5000, null);
    expect(a.sweep).toBeNull();
    expect(a.watch.done).toEqual([true, false, false]);
  });
});

/** Ticks of the run: the first only remembers where the market is, the second comes right after candle 30 closed. */
function enter(): { state: BsState; entry: number } {
  const candles = [...flat(30), buySweepCandle(30)];
  let r = stepBankSweep(createBsState(), { currentPrice: 2000, currentTime: at(30) + 1000, candles: candles.slice(0, 30) });
  expect(r.output.position).toBeNull();
  r = stepBankSweep(r.state, { currentPrice: 2003, currentTime: at(31) + 10_000, candles });
  return { state: r.state, entry: 2003 };
}

describe('stepBankSweep', () => {
  it('opens a BUY after the signal candle closes: stop 1.5 ATR away, targets 1:1, 1:2 and 1:3', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    const { state } = enter();
    const p = state.activePosition!;
    const distance = bsAtr(candles) * BS_ATR_MULT;
    expect(p.direction).toBe('BUY');
    expect(p.entryPrice).toBe(2003);
    expect(p.stopLoss).toBeCloseTo(2003 - distance, 9);
    expect(p.takeProfit1).toBeCloseTo(2003 + distance, 9);
    expect(p.takeProfit2).toBeCloseTo(2003 + 2 * distance, 9);
    expect(p.takeProfit3).toBeCloseTo(2003 + 3 * distance, 9);
    expect(state.lastSignal).toEqual({ time: at(30), direction: 'BUY' });
  });

  it('does not enter on a signal that closed before the first tick, or later than a minute after the close', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    const first = stepBankSweep(createBsState(), { currentPrice: 2003, currentTime: at(31) + 10_000, candles });
    expect(first.output.position).toBeNull();
    const warm = stepBankSweep(createBsState(), { currentPrice: 2000, currentTime: at(30) + 1000, candles: candles.slice(0, 30) });
    const late = stepBankSweep(warm.state, { currentPrice: 2003, currentTime: at(31) + 90_000, candles });
    expect(late.output.position).toBeNull();
  });

  it('no entry while news is due', () => {
    const candles = [...flat(30), buySweepCandle(30)];
    const warm = stepBankSweep(createBsState(), { currentPrice: 2000, currentTime: at(30) + 1000, candles: candles.slice(0, 30) });
    const r = stepBankSweep(warm.state, { currentPrice: 2003, currentTime: at(31) + 10_000, candles, newsBlocked: true });
    expect(r.output.position).toBeNull();
  });

  it('SELL is the mirror', () => {
    const candles = [...flat(30), sellSweepCandle(30)];
    const warm = stepBankSweep(createBsState(), { currentPrice: 2000, currentTime: at(30) + 1000, candles: candles.slice(0, 30) });
    const r = stepBankSweep(warm.state, { currentPrice: 1997, currentTime: at(31) + 10_000, candles });
    const p = r.state.activePosition!;
    const distance = bsAtr(candles) * BS_ATR_MULT;
    expect(p.direction).toBe('SELL');
    expect(p.stopLoss).toBeCloseTo(1997 + distance, 9);
    expect(p.takeProfit3).toBeCloseTo(1997 - 3 * distance, 9);
  });

  it('TP1 moves the stop to the entry, TP2 moves it to TP1, TP3 closes with a profit', () => {
    const { state } = enter();
    const p = state.activePosition!;
    const candles = [...flat(30), buySweepCandle(30)];
    const next = (s: BsState, price: number) => stepBankSweep(s, { currentPrice: price, currentTime: at(31) + 20_000, candles });

    let r = next(state, p.takeProfit1 + 0.01);
    expect(r.output.events).toEqual([{ type: 'STOP_LOSS_MOVED', signalId: p.signalId, stopLoss: p.entryPrice, stage: 1 }]);
    expect(r.state.activePosition?.stage).toBe(1);

    r = next(r.state, p.takeProfit2 + 0.01);
    expect(r.output.events).toEqual([{ type: 'STOP_LOSS_MOVED', signalId: p.signalId, stopLoss: p.takeProfit1, stage: 2 }]);

    r = next(r.state, p.takeProfit3 + 0.01);
    const closed = r.output.events[0];
    expect(closed.type).toBe('POSITION_CLOSED');
    expect(closed.type === 'POSITION_CLOSED' && closed.reason).toBe('TAKE_PROFIT');
    expect(r.state.activePosition).toBeNull();
  });

  it('a jump past TP2 in one tick moves the stop to TP1', () => {
    const { state } = enter();
    const p = state.activePosition!;
    const candles = [...flat(30), buySweepCandle(30)];
    const r = stepBankSweep(state, { currentPrice: p.takeProfit2 + 0.5, currentTime: at(31) + 20_000, candles });
    expect(r.state.activePosition?.stopLoss).toBe(p.takeProfit1);
    expect(r.state.activePosition?.stage).toBe(2);
  });

  it('the stop closes the position as a loss; after TP1 it closes at the entry', () => {
    const { state } = enter();
    const p = state.activePosition!;
    const candles = [...flat(30), buySweepCandle(30)];
    const lost = stepBankSweep(state, { currentPrice: p.stopLoss - 0.01, currentTime: at(31) + 20_000, candles });
    const e = lost.output.events[0];
    expect(e.type === 'POSITION_CLOSED' && e.reason).toBe('STOP_LOSS');
    expect(e.type === 'POSITION_CLOSED' && e.pnlPoints).toBeLessThan(0);

    const moved = stepBankSweep(state, { currentPrice: p.takeProfit1 + 0.01, currentTime: at(31) + 20_000, candles });
    const back = stepBankSweep(moved.state, { currentPrice: p.entryPrice - 0.01, currentTime: at(31) + 30_000, candles });
    const b = back.output.events[0];
    expect(b.type === 'POSITION_CLOSED' && b.reason).toBe('STOP_LOSS');
  });

  it('the position is single: no second entry while one is open, and manual close frees the engine', () => {
    const { state } = enter();
    expect(state.activePosition).not.toBeNull();
    const closed = closeBsPosition(state, 2010, at(31) + 40_000);
    expect(closed.state.activePosition).toBeNull();
    expect(closed.event?.type === 'POSITION_CLOSED' && closed.event.reason).toBe('MANUAL');
    expect(closed.event?.type === 'POSITION_CLOSED' && closed.event.pnlPoints).toBe(7);
  });
});
