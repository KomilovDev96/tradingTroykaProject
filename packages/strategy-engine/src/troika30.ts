/**
 * «30мин Тройка» — levels from the 12:00 hourly candle of three days ago («3kun1soatoldin») and entries from the
 * last three formed 30-minute extremes («30 min strategiya»). Pure like the other engines: no I/O, no clocks.
 *
 *  1. Reference: the High − Low of the H1 candle at 12:00 (Tashkent) three calendar days ago; a weekend gives the Friday before.
 *  2. At 08:00 the price is fixed. level1 = price ± reference, level2 = level1 ± (upper1 − lower1) / 3.
 *  3. Level 1 touched: only recorded. Level 2 touched: the setup is armed (BUY below, SELL above) and the levels are
 *     rebuilt from the price reached.
 *  4. BUY level = (Low1 + Low2 + Low3) / 2.98, SELL level = (High1 + High2 + High3) / 3 — formed extremes of closed M30
 *     candles (two candles on each side). The entry is when the price reaches that level; it expires at the next
 *     recalculation or 08:00.
 *  5. Stop 5 pips, then trailing: +10 pips → entry, +20 → +10, +30 → +20 … No fixed target.
 */
import type { Candle } from './types';

export const T30_TIMEFRAME_MS = 30 * 60 * 1000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Tashkent: UTC+5, no daylight saving. */
export const T30_UTC_OFFSET_MS = 5 * HOUR_MS;
export const T30_ANALYSIS_HOUR = 8;
export const T30_REFERENCE_HOUR = 12;
export const T30_STOP_PIPS = 5;
export const T30_STEP_PIPS = 10;
export const T30_BUY_DIVISOR = 2.98;
export const T30_SELL_DIVISOR = 3;
/** Candles on each side that make an extreme «formed». */
const WING = 2;
const HISTORY_LIMIT = 100;

export type T30Direction = 'BUY' | 'SELL';

export interface T30Reference {
  /** Open time of the 12:00 candle used. */
  time: number;
  high: number;
  low: number;
  range: number;
}

export interface T30Grid {
  /** Trading day (starts at 08:00 Tashkent), as YYYY-MM-DD. */
  day: string;
  fixedPrice: number;
  fixedAt: number;
  reference: T30Reference;
  upper1: number;
  lower1: number;
  upper2: number;
  lower2: number;
  /** Level 1 already recorded for this grid. */
  touched1: { upper: boolean; lower: boolean };
}

export interface T30Extreme {
  time: number;
  price: number;
}

export interface T30Setup {
  direction: T30Direction;
  armedAt: number;
  /** Price at arming: tells from which side the entry level is approached. */
  armedPrice: number;
  /** Newest first. */
  extremes: T30Extreme[];
  level: number;
}

export interface T30History {
  time: number;
  price: number;
  kind: 'DAY_FIX' | 'LEVEL1_UPPER' | 'LEVEL1_LOWER' | 'LEVEL2_UPPER' | 'LEVEL2_LOWER';
  upper1: number;
  lower1: number;
  upper2: number;
  lower2: number;
}

export interface T30Position {
  signalId: string;
  direction: T30Direction;
  entryPrice: number;
  stopLoss: number;
  /** Price distance of one pip of this instrument. */
  pip: number;
  /** Trailing steps of 10 pips already reached. */
  stage: number;
  /** The setup the entry came from. */
  signalTime: number;
  confirmationTime: number;
  level: number;
  upper2: number;
  lower2: number;
  range: number;
}

export interface T30State {
  grid: T30Grid | null;
  setup: T30Setup | null;
  history: T30History[];
  activePosition: T30Position | null;
}

export interface T30Analytics {
  max: number;
  min: number;
  mean: number;
  range: number;
  upperBound: number;
  lowerBound: number;
}

export type T30Event =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: T30Position }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; stopLoss: number; stage: number }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'MANUAL'; direction: T30Direction; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface T30Input {
  currentPrice: number;
  currentTime: number;
  /** 1-hour candles, ascending (the reference candle and the day's max / min). */
  h1: Candle[];
  /** 30-minute candles, ascending (the last one may still be forming). */
  m30: Candle[];
  pip: number;
  paused?: boolean;
}

export interface T30Output {
  currentPrice: number;
  phase: 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';
  signal: 'WAIT' | T30Direction;
  grid: T30Grid | null;
  setup: T30Setup | null;
  /** High − Low of today's 12:00 candle («3kun1soathozir»), once that candle has closed. */
  todayRange: number | null;
  analytics: T30Analytics | null;
  history: T30History[];
  position: T30Position | null;
  pnlPoints: number | null;
  events: T30Event[];
  state: T30State;
}

export function createT30State(): T30State {
  return { grid: null, setup: null, history: [], activePosition: null };
}

/* ---------- time ---------- */

/** Midnight (UTC ms) of the Tashkent calendar day of `time`. */
const localDay = (time: number) => Math.floor((time + T30_UTC_OFFSET_MS) / DAY_MS) * DAY_MS;
/** UTC time of `hour`:00 Tashkent on the local day `day`. */
const at = (day: number, hour: number) => day + hour * HOUR_MS - T30_UTC_OFFSET_MS;
const dayKey = (day: number) => new Date(day).toISOString().slice(0, 10);
const weekend = (day: number) => [0, 6].includes(new Date(day).getUTCDay());

/** The local day whose analysis is running: it begins at 08:00. */
export const analysisDay = (time: number) => localDay(time - T30_ANALYSIS_HOUR * HOUR_MS);

/** Three calendar days before `day`, moved back to Friday over a weekend. */
export function referenceDay(day: number): number {
  let d = day - 3 * DAY_MS;
  while (weekend(d)) d -= DAY_MS;
  return d;
}

/** The reference candle; a missing one (holiday) falls back to the earlier weekday that has it. */
export function findReference(h1: Candle[], day: number): T30Reference | null {
  let d = referenceDay(day);
  for (let i = 0; i < 7; i++, d -= DAY_MS) {
    if (weekend(d)) continue;
    const c = h1.find((x) => x.time === at(d, T30_REFERENCE_HOUR));
    if (c && c.high > c.low) return { time: c.time, high: c.high, low: c.low, range: c.high - c.low };
  }
  return null;
}

/* ---------- levels ---------- */

export function buildT30Grid(price: number, reference: T30Reference, day: string, fixedAt: number): T30Grid {
  const upper1 = price + reference.range;
  const lower1 = price - reference.range;
  const step = (upper1 - lower1) / 3;
  return { day, fixedPrice: price, fixedAt, reference, upper1, lower1, upper2: upper1 + step, lower2: lower1 - step, touched1: { upper: false, lower: false } };
}

/** The three newest formed lows (BUY) or highs (SELL) among the closed 30-minute candles, newest first. */
export function findExtremes(m30: Candle[], direction: T30Direction, upTo: number): T30Extreme[] {
  const closed = m30.filter((c) => c.time + T30_TIMEFRAME_MS <= upTo);
  const pick = (c: Candle) => (direction === 'BUY' ? c.low : c.high);
  const beyond = (a: number, b: number) => (direction === 'BUY' ? a < b : a > b);
  const found: T30Extreme[] = [];
  for (let i = closed.length - 1 - WING; i >= WING && found.length < 3; i--) {
    const price = pick(closed[i]);
    let formed = true;
    for (let k = 1; k <= WING; k++) if (!beyond(price, pick(closed[i - k])) || !beyond(price, pick(closed[i + k]))) formed = false;
    if (formed) found.push({ time: closed[i].time, price });
  }
  return found;
}

export function entryLevel(direction: T30Direction, extremes: T30Extreme[]): number {
  const sum = extremes.reduce((s, e) => s + e.price, 0);
  return sum / (direction === 'BUY' ? T30_BUY_DIVISOR : T30_SELL_DIVISOR);
}

/** Today's (calendar day) maximum and minimum and what is derived from them. */
export function dayAnalytics(h1: Candle[], price: number, time: number): T30Analytics {
  const from = at(localDay(time), 0);
  const today = h1.filter((c) => c.time >= from && c.time <= time);
  const max = Math.max(price, ...today.map((c) => c.high));
  const min = Math.min(price, ...today.map((c) => c.low));
  return { max, min, mean: (max + min) / 2, range: max - min, upperBound: price + (max - min), lowerBound: price - (max - min) };
}

/* ---------- position ---------- */

export const t30Pnl = (p: Pick<T30Position, 'direction' | 'entryPrice'>, price: number) => (p.direction === 'BUY' ? price - p.entryPrice : p.entryPrice - price);

/** The price `pips` in the position's favour from the entry (negative — against it). */
export const t30PriceAt = (p: Pick<T30Position, 'direction' | 'entryPrice' | 'pip'>, pips: number) => p.entryPrice + (p.direction === 'BUY' ? 1 : -1) * pips * p.pip;

function closedEvent(p: T30Position, reason: 'STOP_LOSS' | 'MANUAL', price: number, time: number): T30Event {
  return { type: 'POSITION_CLOSED', signalId: p.signalId, reason, direction: p.direction, entryPrice: p.entryPrice, stopLoss: p.stopLoss, exitPrice: price, exitTime: time, pnlPoints: t30Pnl(p, price) };
}

/** Each 10 pips reached puts the stop one step behind; it never loosens. */
export function trailT30(p: T30Position, price: number): T30Position {
  const stage = Math.floor(t30Pnl(p, price) / (T30_STEP_PIPS * p.pip) + 1e-9);
  if (stage <= p.stage) return p;
  return { ...p, stage, stopLoss: t30PriceAt(p, (stage - 1) * T30_STEP_PIPS) };
}

/* ---------- step ---------- */

export function stepTroika30(state: T30State, input: T30Input): { state: T30State; output: T30Output } {
  const { currentPrice: price, currentTime: now, h1, m30, pip } = input;
  const events: T30Event[] = [];
  let { grid, setup, history, activePosition } = state;

  const record = (kind: T30History['kind'], g: T30Grid) => {
    history = [{ time: now, price, kind, upper1: g.upper1, lower1: g.lower1, upper2: g.upper2, lower2: g.lower2 }, ...history].slice(0, HISTORY_LIMIT);
  };

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    if (buy ? price <= activePosition.stopLoss : price >= activePosition.stopLoss) {
      events.push(closedEvent(activePosition, 'STOP_LOSS', price, now));
      activePosition = null;
    } else {
      const trailed = trailT30(activePosition, price);
      if (trailed !== activePosition) {
        activePosition = trailed;
        events.push({ type: 'STOP_LOSS_MOVED', signalId: trailed.signalId, stopLoss: trailed.stopLoss, stage: trailed.stage });
      }
    }
  }

  const day = analysisDay(now);
  if ((!grid || grid.day !== dayKey(day)) && !weekend(day)) {
    const reference = findReference(h1, day);
    if (reference) {
      // The price at 08:00 is the open of that hourly candle; without it (no data) — the current price.
      const eight = h1.find((c) => c.time === at(day, T30_ANALYSIS_HOUR));
      grid = buildT30Grid(eight?.open ?? price, reference, dayKey(day), at(day, T30_ANALYSIS_HOUR));
      setup = null;
      record('DAY_FIX', grid);
      // Started in the middle of a day with the price already far away: fix it anew, nothing is armed.
      if (price >= grid.upper2 || price <= grid.lower2) {
        grid = buildT30Grid(price, reference, grid.day, now);
        record('DAY_FIX', grid);
      }
    }
  }

  if (grid) {
    const up2 = price >= grid.upper2;
    if (up2 || price <= grid.lower2) {
      record(up2 ? 'LEVEL2_UPPER' : 'LEVEL2_LOWER', grid);
      const direction: T30Direction = up2 ? 'SELL' : 'BUY';
      const extremes = findExtremes(m30, direction, now);
      setup = extremes.length === 3 ? { direction, armedAt: now, armedPrice: price, extremes, level: entryLevel(direction, extremes) } : null;
      grid = buildT30Grid(price, grid.reference, grid.day, now);
    } else {
      if (price >= grid.upper1 && !grid.touched1.upper) {
        grid = { ...grid, touched1: { ...grid.touched1, upper: true } };
        record('LEVEL1_UPPER', grid);
      }
      if (price <= grid.lower1 && !grid.touched1.lower) {
        grid = { ...grid, touched1: { ...grid.touched1, lower: true } };
        record('LEVEL1_LOWER', grid);
      }
    }
  }

  if (setup && grid && !activePosition && !input.paused && events.length === 0) {
    const reached = setup.level >= setup.armedPrice ? price >= setup.level : price <= setup.level;
    if (reached) {
      const draft = { direction: setup.direction, entryPrice: price, pip };
      activePosition = {
        ...draft,
        signalId: `${setup.armedAt}-${setup.direction}`,
        stopLoss: t30PriceAt(draft, -T30_STOP_PIPS),
        stage: 0,
        signalTime: setup.armedAt,
        confirmationTime: now,
        level: setup.level,
        upper2: grid.upper2,
        lower2: grid.lower2,
        range: grid.reference.range,
      };
      setup = null;
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
    }
  }

  const today = h1.find((c) => c.time === at(localDay(now), T30_REFERENCE_HOUR));
  const nextState: T30State = { grid, setup, history, activePosition };
  return {
    state: nextState,
    output: {
      currentPrice: price,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      grid,
      setup,
      todayRange: today && now >= today.time + HOUR_MS ? today.high - today.low : null,
      analytics: dayAnalytics(h1, price, now),
      history,
      position: activePosition,
      pnlPoints: activePosition ? t30Pnl(activePosition, price) : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeT30Position(state: T30State, currentPrice: number, currentTime: number): { state: T30State; event: T30Event | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
