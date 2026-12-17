/**
 * «Month Mid» («Oylik o'rta», «Месячная середина») — a monthly range strategy by the Troika team. Pure like the other engines:
 * no I/O, no clocks; the caller carries MonthMidState between ticks.
 *
 * Once a month, after the analysis day (the 15th, UTC), the engine looks at the 1-hour candles from the 1st of the month
 * to the end of that day:
 *  - max1 / min1 — the highest high and the lowest low; max2 / min2 — the next highest high / lowest low at least 24 hours
 *    away from the first ones (a separate peak, not the same one);
 *  - ZONE HALF    = (max1 + min1) / 2;
 *  - ZONE QUARTER = (max1 + max2 + min1 + min2) / 4;
 *  - range = max1 − min1; the UPPER demand level = price + range, the LOWER one = price − range, where price is the close of
 *    the last candle of the analysis day.
 * The four prices stay valid until the end of the month.
 *
 * Entry (H1): three bullish candles in a row = BUY, three bearish = SELL, only when the three candles touch one of the four
 * prices (with a small tolerance). After a triple the count starts again (four in a row are one signal, not two). The entry
 * is the price right after the third candle closes.
 * Stop: the extreme of the FIRST candle of the triple (its low for BUY, its high for SELL).
 * Trailing: +10 points of profit → the stop at the entry (breakeven), +20 → +10, and so on, every 10 more pulls it 10 up.
 * Target: the upper demand level for BUY, the lower for SELL (none when the price is already beyond it: only the trailing).
 * Several positions may be open at once (a triple that closes while others run opens another one).
 */
import type { Candle } from './types';

export const MM_H1_MS = 60 * 60 * 1000;
export const MM_ANALYSIS_DAY = 15;
/** How far (gold points) a triple may be from a zone and still count as "at the zone". */
export const MM_TOLERANCE = 3;
/** Trailing step in gold points: +10 breakeven, +20 → +10 …; 1 point = $1 on gold. */
export const MM_TRAIL_STEP = 10;
/** The second extreme must be at least this far in time from the first one. */
export const MM_SEPARATION_MS = 24 * 60 * 60 * 1000;
/** A triple whose third candle closed longer ago than this is not entered (the service was down). */
export const MM_FRESH_MS = 10 * 60 * 1000;
/** Fewer candles than this in the month so far and the analysis is not trusted. */
export const MM_MIN_CANDLES = 48;
/** Safety cap of open positions per instrument. */
export const MM_MAX_OPEN = 10;
/** A stop closer than this (gold points) to the entry is skipped. */
export const MM_MIN_RISK = 1;

export type MmDirection = 'BUY' | 'SELL';
export type MmZoneKey = 'HALF' | 'QUARTER' | 'UPPER' | 'LOWER';

export interface MmLevels {
  /** Open time of the 1st of the month (UTC). */
  monthStart: number;
  /** End of the analysis day: the levels exist from here to the end of the month. */
  analysisEnd: number;
  monthEnd: number;
  max1: number;
  max1Time: number;
  min1: number;
  min1Time: number;
  max2: number;
  max2Time: number;
  min2: number;
  min2Time: number;
  /** Close of the last candle of the analysis day. */
  price: number;
  half: number;
  quarter: number;
  range: number;
  upper: number;
  lower: number;
}

export interface MmZone {
  key: MmZoneKey;
  price: number;
}

export interface MmPosition {
  signalId: string;
  direction: MmDirection;
  entryPrice: number;
  stopLoss: number;
  initialStopLoss: number;
  /** The demand level in the direction of the trade; null when the price was already beyond it. */
  takeProfit: number | null;
  /** Open time of the first candle of the triple. */
  signalTime: number;
  confirmationTime: number;
  /** The zone the triple stood at (null for a position restored from the database). */
  zone: MmZoneKey | null;
}

export interface MmStreak {
  direction: 'UP' | 'DOWN';
  count: number;
  startTime: number;
  /** Extremes of the first candle: the stop. */
  firstLow: number;
  firstHigh: number;
  /** Extremes of all candles so far: where the triple stood. */
  low: number;
  high: number;
}

export interface MmState {
  positions: MmPosition[];
  /** Open time of the last closed candle already read, so history is not replayed on boot. */
  lastClosed: number | null;
  streak: MmStreak | null;
}

export type MmPhase = 'WAITING' | 'ANALYZING' | 'BUY_ACTIVE' | 'SELL_ACTIVE' | 'PAUSED';

export type MmEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: MmPosition; levels: MmLevels }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; direction: MmDirection; entryPrice: number; previousStopLoss: number; stopLoss: number; profitPoints: number }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: MmDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface MmInput {
  currentPrice: number;
  currentTime: number;
  /** 1-hour candles ascending; the forming one may be last. Must reach back to the 1st of the month. */
  h1: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  /** Price distance equal to one gold point of volatility for the instrument (1 for gold). */
  unit?: number;
}

export interface MmWatch {
  direction: 'UP' | 'DOWN' | null;
  count: number;
  /** The zone the building run touches, if any. */
  zone: MmZoneKey | null;
}

export interface MmOutput {
  currentPrice: number;
  levels: MmLevels | null;
  zones: MmZone[];
  phase: MmPhase;
  signal: 'WAIT' | MmDirection;
  watch: MmWatch;
  newsBlocked: boolean;
  paused: boolean;
  /** The newest open position (the others are in state.positions). */
  position: MmPosition | null;
  openPositions: number;
  pnlPoints: number | null;
  events: MmEvent[];
  state: MmState;
}

export const createMmState = (): MmState => ({ positions: [], lastClosed: null, streak: null });

export const mmPnl = (position: Pick<MmPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

/** The four prices in the order they are drawn. */
export const mmZones = (levels: MmLevels | null): MmZone[] => (levels ? [{ key: 'UPPER', price: levels.upper }, { key: 'HALF', price: levels.half }, { key: 'QUARTER', price: levels.quarter }, { key: 'LOWER', price: levels.lower }] : []);

function secondExtreme(period: Candle[], first: Candle, isMax: boolean): Candle | null {
  let best: Candle | null = null;
  for (const c of period) {
    if (Math.abs(c.time - first.time) < MM_SEPARATION_MS) continue;
    if (best === null || (isMax ? c.high > best.high : c.low < best.low)) best = c;
  }
  return best;
}

/**
 * The levels of the month `now` falls in, or null before the analysis day is over (or when the candles do not reach the 1st).
 * Only candles that were closed by the end of the analysis day are used, so the numbers do not change after it.
 */
export function mmLevels(h1: Candle[], now: number, day = MM_ANALYSIS_DAY): MmLevels | null {
  const d = new Date(now);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const monthStart = Date.UTC(year, month, 1);
  const monthEnd = Date.UTC(year, month + 1, 1);
  const analysisEnd = Date.UTC(year, month, day + 1);
  if (now < analysisEnd) return null;
  const period = h1.filter((c) => c.time >= monthStart && c.time < analysisEnd);
  if (period.length < MM_MIN_CANDLES || period[0].time - monthStart > 3 * 24 * 60 * 60 * 1000) return null;
  let top = period[0];
  let bottom = period[0];
  for (const c of period) {
    if (c.high > top.high) top = c;
    if (c.low < bottom.low) bottom = c;
  }
  const next2 = secondExtreme(period, top, true);
  const low2 = secondExtreme(period, bottom, false);
  if (!next2 || !low2) return null;
  const price = period[period.length - 1].close;
  const range = top.high - bottom.low;
  return {
    monthStart,
    analysisEnd,
    monthEnd,
    max1: top.high,
    max1Time: top.time,
    min1: bottom.low,
    min1Time: bottom.time,
    max2: next2.high,
    max2Time: next2.time,
    min2: low2.low,
    min2Time: low2.time,
    price,
    half: (top.high + bottom.low) / 2,
    quarter: (top.high + next2.high + bottom.low + low2.low) / 4,
    range,
    upper: price + range,
    lower: price - range,
  };
}

/** The first zone whose price lies within the tolerance of the run's extremes, or null. */
export function mmZoneAt(levels: MmLevels, low: number, high: number, unit = 1): MmZoneKey | null {
  const tol = MM_TOLERANCE * unit;
  for (const z of mmZones(levels)) if (z.price >= low - tol && z.price <= high + tol) return z.key;
  return null;
}

/** Stop for the current profit: +10 → entry, +20 → entry + 10 …; null below +10. Only ever tightens. */
export function mmTrailingStop(position: Pick<MmPosition, 'direction' | 'entryPrice'>, price: number, unit = 1): number | null {
  const profit = mmPnl(position, price);
  const step = MM_TRAIL_STEP * unit;
  if (profit < step) return null;
  const locked = (Math.floor(profit / step) - 1) * step;
  return position.direction === 'BUY' ? position.entryPrice + locked : position.entryPrice - locked;
}

const closedEvent = (p: MmPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): MmEvent => ({
  type: 'POSITION_CLOSED',
  signalId: p.signalId,
  reason,
  direction: p.direction,
  entryPrice: p.entryPrice,
  stopLoss: p.stopLoss,
  exitPrice: price,
  exitTime: time,
  pnlPoints: mmPnl(p, price),
});

export function stepMonthMid(state: MmState, input: MmInput): { state: MmState; output: MmOutput } {
  const { currentPrice, currentTime } = input;
  const unit = input.unit ?? 1;
  const paused = input.paused ?? false;
  const newsBlocked = input.newsBlocked ?? false;
  const events: MmEvent[] = [];
  let positions: MmPosition[] = [];
  let { lastClosed, streak } = state;

  // Stops, targets and the trailing are checked on every tick; a move only protects from the next tick on.
  for (const p of state.positions) {
    const buy = p.direction === 'BUY';
    const stopped = buy ? currentPrice <= p.stopLoss : currentPrice >= p.stopLoss;
    const reached = p.takeProfit !== null && (buy ? currentPrice >= p.takeProfit : currentPrice <= p.takeProfit);
    if (stopped || reached) {
      events.push(closedEvent(p, stopped ? 'STOP_LOSS' : 'TAKE_PROFIT', currentPrice, currentTime));
      continue;
    }
    const trailed = mmTrailingStop(p, currentPrice, unit);
    if (trailed !== null && (buy ? trailed > p.stopLoss : trailed < p.stopLoss)) {
      events.push({ type: 'STOP_LOSS_MOVED', signalId: p.signalId, direction: p.direction, entryPrice: p.entryPrice, previousStopLoss: p.stopLoss, stopLoss: trailed, profitPoints: mmPnl(p, currentPrice) });
      positions.push({ ...p, stopLoss: trailed });
    } else positions.push(p);
  }

  const levels = mmLevels(input.h1, currentTime);
  const closed = input.h1.filter((c) => c.time + MM_H1_MS <= currentTime);
  if (lastClosed === null) {
    // First tick: do not replay the history as if it had just happened.
    lastClosed = closed.length > 0 ? closed[closed.length - 1].time : null;
  } else {
    for (const c of closed) {
      if (c.time <= lastClosed) continue;
      lastClosed = c.time;
      if (paused) {
        streak = null;
        continue;
      }
      const dir = c.close > c.open ? 'UP' : c.close < c.open ? 'DOWN' : null;
      if (dir === null) {
        streak = null;
        continue;
      }
      if (streak === null || streak.direction !== dir) {
        streak = { direction: dir, count: 1, startTime: c.time, firstLow: c.low, firstHigh: c.high, low: c.low, high: c.high };
        continue;
      }
      streak = { ...streak, count: streak.count + 1, low: Math.min(streak.low, c.low), high: Math.max(streak.high, c.high) };
      if (streak.count < 3) continue;

      // A triple is complete; the count starts again whatever happens next.
      const triple = streak;
      streak = null;
      if (!levels || newsBlocked || positions.length >= MM_MAX_OPEN) continue;
      if (currentTime - (c.time + MM_H1_MS) > MM_FRESH_MS) continue;
      const zone = mmZoneAt(levels, triple.low, triple.high, unit);
      if (!zone) continue;
      const direction: MmDirection = triple.direction === 'UP' ? 'BUY' : 'SELL';
      const stopLoss = direction === 'BUY' ? triple.firstLow : triple.firstHigh;
      const risk = Math.abs(currentPrice - stopLoss);
      if (risk < MM_MIN_RISK * unit || (direction === 'BUY' ? stopLoss >= currentPrice : stopLoss <= currentPrice)) continue;
      const signalId = `${triple.startTime}-${direction}`;
      if (positions.some((p) => p.signalId === signalId)) continue;
      const target = direction === 'BUY' ? levels.upper : levels.lower;
      const position: MmPosition = {
        signalId,
        direction,
        entryPrice: currentPrice,
        stopLoss,
        initialStopLoss: stopLoss,
        takeProfit: direction === 'BUY' ? (target > currentPrice ? target : null) : target < currentPrice ? target : null,
        signalTime: triple.startTime,
        confirmationTime: currentTime,
        zone,
      };
      positions.push(position);
      events.push({ type: 'SIGNAL_CONFIRMED', signalId, position, levels });
    }
  }
  if (paused) streak = null;

  const primary = positions.reduce<MmPosition | null>((best, p) => (best === null || p.confirmationTime >= best.confirmationTime ? p : best), null);
  const phase: MmPhase = primary ? (primary.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : paused ? 'PAUSED' : streak ? 'ANALYZING' : 'WAITING';
  const nextState: MmState = { positions, lastClosed, streak };
  return {
    state: nextState,
    output: {
      currentPrice,
      levels,
      zones: mmZones(levels),
      phase,
      signal: primary ? primary.direction : 'WAIT',
      watch: { direction: streak?.direction ?? null, count: streak?.count ?? 0, zone: levels && streak ? mmZoneAt(levels, streak.low, streak.high, unit) : null },
      newsBlocked,
      paused,
      position: primary,
      openPositions: positions.length,
      pnlPoints: primary ? mmPnl(primary, currentPrice) : null,
      events,
      state: nextState,
    },
  };
}

/** A position restored from the database goes back into the state (once per signal). */
export function mmStateWith(state: MmState, position: MmPosition): MmState {
  return state.positions.some((p) => p.signalId === position.signalId) ? state : { ...state, positions: [...state.positions, position] };
}

/** Drops positions nobody holds any more. */
export const mmStateWithout = (state: MmState, signalIds: string[]): MmState => ({ ...state, positions: state.positions.filter((p) => !signalIds.includes(p.signalId)) });

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeMmPosition(state: MmState, signalId: string, currentPrice: number, currentTime: number): { state: MmState; event: MmEvent | null } {
  const position = state.positions.find((p) => p.signalId === signalId);
  if (!position) return { state, event: null };
  return { state: mmStateWithout(state, [signalId]), event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
