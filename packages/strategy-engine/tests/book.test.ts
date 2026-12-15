import { describe, expect, it } from 'vitest';
import {
  Candle,
  createLongTermBook,
  createScalpingBook,
  MAX_OPEN_POSITIONS,
  ONE_HOUR_MS,
  scalpingBookWithout,
  stepLongTermBook,
  stepScalpingBook,
  type EngineEvent,
  type LongTermEvent,
  type Speedometer,
} from '../src';

const FIVE_MIN = 5 * 60_000;
const BASE = Date.UTC(2026, 0, 1, 16, 0, 0);

function candle(time: number, open: number, close: number): Candle {
  return { time, open, high: Math.max(open, close), low: Math.min(open, close), close };
}

/** One tick when each 5m candle closes (priced at its close), after a warm-up candle the engine skips. */
function runScalping(real: Candle[]) {
  const all = [candle(real[0].time - FIVE_MIN, real[0].open, real[0].open), ...real];
  let book = createScalpingBook();
  const events: EngineEvent[] = [];
  let output;
  for (const c of all) {
    const result = stepScalpingBook(book, { currentPrice: c.close, currentTime: c.time + FIVE_MIN, candles: all });
    book = result.book;
    output = result.output;
    events.push(...result.output.events);
  }
  return { book, output: output!, events };
}

/** `n` candles rising one point each, in runs that start at `start`. */
const rising = (start: number, from: number, n: number): Candle[] =>
  Array.from({ length: n }, (_, i) => candle(start + i * FIVE_MIN, from + i, from + i + 1));

describe('Scalping: a new signal opens while an older position is still open', () => {
  it('two runs of three rising candles open two positions, each with its own stop', () => {
    const { book, output, events } = runScalping(rising(BASE, 100, 6));
    const signals = events.filter((e) => e.type === 'SIGNAL_CONFIRMED');
    expect(signals).toHaveLength(2);
    expect(new Set(signals.map((s) => s.signalId)).size).toBe(2);
    expect(book.slots).toHaveLength(2);
    expect(output.openPositions).toBe(2);
    // The first run started at 100, the second at 103: separate stops.
    expect(book.slots.map((s) => s.activePosition!.stopLoss).sort()).toEqual([100, 103]);
  });

  it('shows the newest position and stays BUY_ACTIVE', () => {
    const { output } = runScalping(rising(BASE, 100, 6));
    expect(output.phase).toBe('BUY_ACTIVE');
    expect(output.signal).toBe('BUY');
    expect(output.stopLoss).toBe(103);
  });

  it('a stop closes only the position it belongs to', () => {
    const { book } = runScalping(rising(BASE, 100, 6));
    const t = BASE + 7 * FIVE_MIN;
    // Price falls under the second stop (103) but stays above the first (100).
    const r = stepScalpingBook(book, { currentPrice: 102.5, currentTime: t, candles: rising(BASE, 100, 6) });
    const hits = r.output.events.filter((e) => e.type === 'STOP_LOSS_HIT');
    expect(hits).toHaveLength(1);
    expect(r.book.slots).toHaveLength(1);
    expect(r.book.slots[0].activePosition!.stopLoss).toBeGreaterThanOrEqual(100);
    expect(r.output.openPositions).toBe(1);
  });

  it('releasing every position leaves the detector in the given phase', () => {
    const { book } = runScalping(rising(BASE, 100, 6));
    const ids = book.slots.map((s) => s.activePosition!.signalId);
    const released = scalpingBookWithout(book, ids, 'CLOSED');
    expect(released.slots).toHaveLength(0);
    expect(released.detector.phase).toBe('CLOSED');
  });

  it('does not open more than the cap', () => {
    const { book, events } = runScalping(rising(BASE, 100, 3 * (MAX_OPEN_POSITIONS + 3)));
    expect(book.slots).toHaveLength(MAX_OPEN_POSITIONS);
    expect(events.filter((e) => e.type === 'SIGNAL_CONFIRMED')).toHaveLength(MAX_OPEN_POSITIONS);
  });
});

describe('Long-term: a new troika opens while an older position is still open', () => {
  const H = ONE_HOUR_MS;
  const T0 = Date.UTC(2026, 0, 5, 8, 0, 0);
  const SPEED: Speedometer = { lookbackDays: 8, dailySpeed: 30, hourlySpeed: 1.25, step: 10 };
  const c = (i: number, open: number, close: number): Candle => ({ time: T0 + i * H, open, high: Math.max(open, close) + 0.5, low: Math.min(open, close) - 0.5, close });

  // Three up, one down (unblocks the direction), three up again.
  const candles = [c(0, 100, 101), c(1, 101, 102), c(2, 102, 103), c(3, 103, 102.5), c(4, 102.5, 103.5), c(5, 103.5, 104.5), c(6, 104.5, 105.5), c(7, 105.5, 106)];

  it('opens two positions and keeps both', () => {
    let book = createLongTermBook();
    const warm: Candle = { time: T0 - H, open: 100, high: 100, low: 100, close: 100 };
    book = stepLongTermBook(book, { currentPrice: 100, currentTime: T0, candles: [warm], speedometer: SPEED }).book;
    const events: LongTermEvent[] = [];
    let output;
    for (let i = 0; i < candles.length; i++) {
      const next = candles[i + 1];
      const visible = candles.slice(0, i + 1);
      const input = next
        ? { currentPrice: next.open, currentTime: next.time, candles: [...visible, { ...next, high: next.open, low: next.open, close: next.open }] }
        : { currentPrice: candles[i].close, currentTime: candles[i].time + H, candles: visible };
      const r = stepLongTermBook(book, { ...input, speedometer: SPEED });
      book = r.book;
      output = r.output;
      events.push(...r.output.events);
    }
    expect(events.filter((e) => e.type === 'SIGNAL_CONFIRMED')).toHaveLength(2);
    expect(book.slots).toHaveLength(2);
    expect(output!.openPositions).toBe(2);
    expect(output!.phase).toBe('BUY_ACTIVE');
    expect(output!.position!.movementStartTime).toBe(T0 + 4 * H);
  });
});
