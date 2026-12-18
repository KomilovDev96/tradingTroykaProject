/**
 * «Brat-30min» — a range grid that is rebuilt every 30 minutes, with entries on candle reversals at the grid levels.
 * Pure like the other engines: no I/O, no clocks; the caller carries BgState between ticks.
 *
 *  1. Grid. Centre P = the close of the last closed candle at the half-hour boundary. step = ATR(14) of the grid timeframe
 *     (H1, built from the 15-minute candles) × stepMult. upper = P + step, lower = P − step, the range 2·step is cut into
 *     `divisions` equal parts (sub = 2·step / divisions) and the grid goes on `extension` levels beyond each border.
 *     The grid is rebuilt at every :00 and :30, and at once when the price runs beyond the outer level.
 *  2. Entry (15-minute candles). BUY: a candle whose low went through a level below the centre and which closed above it
 *     with a bullish pattern (hammer, bullish engulfing, morning doji star). SELL is the mirror at the levels above the centre.
 *     Optional filter: the order book must lean the same way (off by default; the app has no order book feed).
 *  3. Exit. Target = the centre (or the next level, `tpMode`). Stop = beyond the border of the range (or the touched extension level) by slMult × step
 *     (tight 0.15, wide 0.35). A trade needs reward ≥ minRr × risk.
 * No numbers of the video lessons are hard-coded: step, divisions, recalculation period and stop are parameters.
 */
import type { Candle } from './types';

export const BG_TIMEFRAME_MS = 15 * 60 * 1000;
/** The signal candle must have closed this recently for the order to be taken. */
const FRESH_MS = 60_000;

export type BgDirection = 'BUY' | 'SELL';
export type BgPattern = 'HAMMER' | 'ENGULFING' | 'DOJI_STAR' | 'SHOOTING_STAR';

export interface BgConfig {
  /** manual: `step` below; atr: ATR(14) of the grid timeframe × stepMult; percent: stepPercent of the price. */
  stepMode: 'manual' | 'atr' | 'percent';
  step: number;
  stepMult: number;
  stepPercent: number;
  /** Divisions of the range between the borders (3-6 typically). */
  divisions: number;
  /** Levels built beyond each border. */
  extension: number;
  recalcIntervalMinutes: number;
  /** Grid timeframe in minutes (the ATR is taken on it); entries are on 15-minute candles. */
  gridTimeframeMinutes: number;
  slMode: 'tight' | 'wide';
  slMult: { tight: number; wide: number };
  tpMode: 'center' | 'next';
  minRr: number;
  requireOrderbookConfirmation: boolean;
}

export const BG_DEFAULT_CONFIG: BgConfig = {
  stepMode: 'atr',
  step: 10,
  stepMult: 1,
  stepPercent: 0.3,
  divisions: 4,
  extension: 1,
  recalcIntervalMinutes: 30,
  gridTimeframeMinutes: 60,
  slMode: 'tight',
  slMult: { tight: 0.15, wide: 0.35 },
  tpMode: 'center',
  minRr: 1,
  requireOrderbookConfirmation: false,
};

export interface BgOrderBook {
  /** Volume of the orders resting near the level, per side. */
  bidVolumeNear: number;
  askVolumeNear: number;
}

export interface BgGrid {
  /** When the grid was built (ms) and the candle it was taken from. */
  builtAt: number;
  center: number;
  step: number;
  upper: number;
  lower: number;
  /** All levels ascending: the extension below, the borders, the inner levels, the extension above. */
  levels: number[];
}

export interface BgPosition {
  signalId: string;
  direction: BgDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  /** Open time of the signal candle. */
  signalTime: number;
  confirmationTime: number;
  /** The grid level the candle reacted to. */
  level: number;
  upper: number;
  lower: number;
  pattern: BgPattern | null;
}

export interface BgState {
  activePosition: BgPosition | null;
  lastClosedCandleTime: number | null;
  grid: BgGrid | null;
}

export type BgPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface BgAnalysis {
  grid: BgGrid | null;
  /** The newest closed candle: did it touch a level / form a pattern. */
  watch: { direction: BgDirection | null; done: [boolean, boolean, boolean] };
}

export type BgEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: BgPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: BgDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface BgInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute candles, ascending (the last one may still be forming). */
  candles: Candle[];
  config?: Partial<BgConfig>;
  orderBook?: BgOrderBook | null;
  paused?: boolean;
  newsBlocked?: boolean;
}

export interface BgOutput {
  currentPrice: number;
  phase: BgPhase;
  signal: 'WAIT' | BgDirection;
  newsBlocked: boolean;
  analysis: BgAnalysis;
  position: BgPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: BgEvent[];
  state: BgState;
}

export function createBgState(): BgState {
  return { activePosition: null, lastClosedCandleTime: null, grid: null };
}

/* ---------- grid ---------- */

/** Pure grid maths: `step` is given. */
export function buildGrid(center: number, step: number, divisions: number, extension = 1, builtAt = 0): BgGrid {
  const n = Math.max(1, Math.floor(divisions));
  const sub = (2 * step) / n;
  const lower = center - step;
  const levels: number[] = [];
  for (let k = -extension; k <= n + extension; k++) levels.push(lower + k * sub);
  return { builtAt, center, step, upper: center + step, lower, levels };
}

/** Candles of the grid timeframe made from 15-minute ones (only complete buckets). */
export function aggregateCandles(candles: Candle[], bucketMs: number, upTo: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    if (c.time + BG_TIMEFRAME_MS > upTo) break;
    const bucket = Math.floor(c.time / bucketMs) * bucketMs;
    const last = out.at(-1);
    if (last && last.time === bucket) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
    } else out.push({ time: bucket, open: c.open, high: c.high, low: c.low, close: c.close } as Candle);
  }
  // The newest bucket may be incomplete: it is dropped.
  const last = out.at(-1);
  if (last && last.time + bucketMs > upTo) out.pop();
  return out;
}

export function atr(candles: Candle[], period = 14): number {
  const from = Math.max(1, candles.length - period);
  let sum = 0;
  for (let i = from; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return candles.length > from ? sum / (candles.length - from) : 0;
}

/** The step of the grid by the configured mode; 0 when it cannot be known yet. */
export function gridStep(candles: Candle[], price: number, currentTime: number, cfg: BgConfig): number {
  if (cfg.stepMode === 'manual') return cfg.step;
  if (cfg.stepMode === 'percent') return (price * cfg.stepPercent) / 100;
  const bucket = cfg.gridTimeframeMinutes * 60_000;
  const grid = bucket === BG_TIMEFRAME_MS ? candles.filter((c) => c.time + BG_TIMEFRAME_MS <= currentTime) : aggregateCandles(candles, bucket, currentTime);
  if (grid.length < 15) return 0;
  return atr(grid, 14) * cfg.stepMult;
}

/** Rebuilds the grid when it is due (period passed) or the price ran beyond the outer level. */
export function updateGrid(grid: BgGrid | null, candles: Candle[], price: number, currentTime: number, cfg: BgConfig): BgGrid | null {
  const period = cfg.recalcIntervalMinutes * 60_000;
  const closed = candles.filter((c) => c.time + BG_TIMEFRAME_MS <= currentTime);
  if (closed.length === 0) return grid;
  const boundary = Math.floor(currentTime / period) * period;
  const outer = grid ? [grid.levels[0], grid.levels[grid.levels.length - 1]] : null;
  const due = !grid || grid.builtAt < boundary || (outer !== null && (price < outer[0] || price > outer[1]));
  if (!due) return grid;
  // The centre: the close of the last candle closed by the boundary (or by now when the price ran out of the grid).
  const at = !grid || grid.builtAt < boundary ? boundary : currentTime;
  const anchor = [...closed].reverse().find((c) => c.time + BG_TIMEFRAME_MS <= at) ?? closed.at(-1)!;
  const step = gridStep(candles, anchor.close, at, cfg);
  if (!(step > 0)) return grid;
  return buildGrid(anchor.close, step, cfg.divisions, cfg.extension, currentTime);
}

/* ---------- candle patterns ---------- */

const body = (c: Candle) => Math.abs(c.close - c.open);
const range = (c: Candle) => c.high - c.low;

/** The reversal pattern the newest candle `i` forms for `direction`, if any. */
export function detectPattern(candles: Candle[], i: number, direction: BgDirection): BgPattern | null {
  const c = candles[i];
  const p = candles[i - 1];
  const pp = candles[i - 2];
  if (!c || !p || range(c) <= 0) return null;
  const buy = direction === 'BUY';
  const lowerShadow = Math.min(c.open, c.close) - c.low;
  const upperShadow = c.high - Math.max(c.open, c.close);
  if (buy) {
    if (c.close > c.open && lowerShadow >= 2 * Math.max(body(c), range(c) * 0.05) && upperShadow <= range(c) * 0.25) return 'HAMMER';
    if (c.close > c.open && p.close < p.open && c.close >= p.open && c.open <= p.close && body(c) > body(p)) return 'ENGULFING';
    if (pp && pp.close < pp.open && body(p) <= range(p) * 0.3 && body(p) < body(pp) * 0.5 && c.close > c.open && c.close > (pp.open + pp.close) / 2) return 'DOJI_STAR';
  } else {
    if (c.close < c.open && upperShadow >= 2 * Math.max(body(c), range(c) * 0.05) && lowerShadow <= range(c) * 0.25) return 'SHOOTING_STAR';
    if (c.close < c.open && p.close > p.open && c.close <= p.open && c.open >= p.close && body(c) > body(p)) return 'ENGULFING';
    if (pp && pp.close > pp.open && body(p) <= range(p) * 0.3 && body(p) < body(pp) * 0.5 && c.close < c.open && c.close < (pp.open + pp.close) / 2) return 'DOJI_STAR';
  }
  return null;
}

/** The level of the grid (on the right side of the centre) that candle `c` went through and closed back from. */
export function touchedLevel(grid: BgGrid, c: Candle, direction: BgDirection): number | null {
  if (direction === 'BUY') {
    const hit = grid.levels.filter((l) => l < grid.center && c.low <= l && c.close > l);
    return hit.length ? Math.max(...hit) : null;
  }
  const hit = grid.levels.filter((l) => l > grid.center && c.high >= l && c.close < l);
  return hit.length ? Math.min(...hit) : null;
}

/** Order book confirmation: the volume near the level leans our way. Null book = no data. */
function bookConfirms(book: BgOrderBook | null | undefined, direction: BgDirection): boolean {
  if (!book) return false;
  return direction === 'BUY' ? book.bidVolumeNear > book.askVolumeNear : book.askVolumeNear > book.bidVolumeNear;
}

export interface BgSetup {
  direction: BgDirection;
  candleTime: number;
  level: number;
  pattern: BgPattern;
}

export function detectBgSetup(closed: Candle[], grid: BgGrid, cfg: BgConfig, book?: BgOrderBook | null): BgSetup | null {
  const i = closed.length - 1;
  if (i < 2) return null;
  for (const direction of ['BUY', 'SELL'] as const) {
    const level = touchedLevel(grid, closed[i], direction);
    if (level === null) continue;
    const pattern = detectPattern(closed, i, direction);
    if (!pattern) continue;
    if (cfg.requireOrderbookConfirmation && !bookConfirms(book, direction)) continue;
    return { direction, candleTime: closed[i].time, level, pattern };
  }
  return null;
}

/* ---------- position ---------- */

export const bgPnl = (position: Pick<BgPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

/** Stop distance beyond the outer level: a share of the step, set by the mode. */
export function calcSlDistance(step: number, mode: 'tight' | 'wide', multipliers = BG_DEFAULT_CONFIG.slMult): number {
  return step * multipliers[mode];
}

/** Lots (or any size unit) so that a stop-out loses riskPct of the deposit. */
export function calcPositionSize(deposit: number, riskPct: number, slDistance: number, pointValue: number): number {
  if (!(deposit > 0) || !(riskPct > 0) || !(slDistance > 0) || !(pointValue > 0)) return 0;
  return (deposit * (riskPct / 100)) / (slDistance * pointValue);
}

/** The target by the mode: the centre, or the next level towards it. */
function targetFor(grid: BgGrid, setup: BgSetup, price: number, cfg: BgConfig): number {
  if (cfg.tpMode === 'center') return grid.center;
  const ahead = setup.direction === 'BUY' ? grid.levels.filter((l) => l > price) : grid.levels.filter((l) => l < price);
  const next = setup.direction === 'BUY' ? Math.min(...ahead) : Math.max(...ahead);
  return Number.isFinite(next) ? next : grid.center;
}

export function buildBgPosition(setup: BgSetup, grid: BgGrid, price: number, time: number, cfg: BgConfig): BgPosition | null {
  const buy = setup.direction === 'BUY';
  // Beyond the border of the range (or beyond the extension level the candle reacted to, when that is further).
  const outer = buy ? Math.min(grid.lower, setup.level) : Math.max(grid.upper, setup.level);
  const sl = calcSlDistance(grid.step, cfg.slMode, cfg.slMult);
  const stop = buy ? outer - sl : outer + sl;
  const target = targetFor(grid, setup, price, cfg);
  const risk = Math.abs(price - stop);
  const reward = buy ? target - price : price - target;
  if (!(risk > 0) || !(reward > 0) || reward < cfg.minRr * risk) return null;
  // The price must still be on the entry side of the stop.
  if (buy ? price <= stop : price >= stop) return null;
  return {
    signalId: `${setup.candleTime}-${setup.direction}`,
    direction: setup.direction,
    entryPrice: price,
    stopLoss: stop,
    takeProfit: target,
    signalTime: setup.candleTime,
    confirmationTime: time,
    level: setup.level,
    upper: grid.upper,
    lower: grid.lower,
    pattern: setup.pattern,
  };
}

function closedEvent(position: BgPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): BgEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: bgPnl(position, price) };
}

/** What the screens show: the grid and how close an entry is. */
export function analyzeBg(grid: BgGrid | null, candles: Candle[], currentTime: number): BgAnalysis {
  const closed = candles.filter((c) => c.time + BG_TIMEFRAME_MS <= currentTime);
  if (!grid || closed.length < 3) return { grid, watch: { direction: null, done: [!!grid, false, false] } };
  const i = closed.length - 1;
  for (const direction of ['BUY', 'SELL'] as const) {
    const level = touchedLevel(grid, closed[i], direction);
    if (level !== null) return { grid, watch: { direction, done: [true, true, detectPattern(closed, i, direction) !== null] } };
  }
  return { grid, watch: { direction: null, done: [true, false, false] } };
}

export function stepBratGrid(state: BgState, input: BgInput): { state: BgState; output: BgOutput } {
  const { currentPrice, currentTime, candles } = input;
  const cfg: BgConfig = { ...BG_DEFAULT_CONFIG, ...input.config, slMult: { ...BG_DEFAULT_CONFIG.slMult, ...input.config?.slMult } };
  const newsBlocked = input.newsBlocked ?? false;
  const events: BgEvent[] = [];
  let { activePosition, lastClosedCandleTime } = state;
  let closedThisTick = false;

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    if (buy ? currentPrice <= activePosition.stopLoss : currentPrice >= activePosition.stopLoss) {
      events.push(closedEvent(activePosition, 'STOP_LOSS', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    } else if (buy ? currentPrice >= activePosition.takeProfit : currentPrice <= activePosition.takeProfit) {
      events.push(closedEvent(activePosition, 'TAKE_PROFIT', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    }
  }

  const grid = updateGrid(state.grid, candles, currentPrice, currentTime, cfg);
  const closed = candles.filter((c) => c.time + BG_TIMEFRAME_MS <= currentTime);
  const newest = closed.at(-1)?.time ?? null;
  const fresh = lastClosedCandleTime !== null && newest !== null && newest > lastClosedCandleTime;
  if (newest !== null) lastClosedCandleTime = newest;
  if (fresh && grid && !activePosition && !closedThisTick && !input.paused && !newsBlocked && currentTime - (newest! + BG_TIMEFRAME_MS) < FRESH_MS) {
    const setup = detectBgSetup(closed, grid, cfg, input.orderBook);
    if (setup) {
      const position = buildBgPosition(setup, grid, currentPrice, currentTime, cfg);
      if (position) {
        activePosition = position;
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: position.signalId, position });
      }
    }
  }

  const nextState: BgState = { activePosition, lastClosedCandleTime, grid };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.stopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis: analyzeBg(grid, candles, currentTime),
      position: activePosition,
      pnlPoints: activePosition ? bgPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeBgPosition(state: BgState, currentPrice: number, currentTime: number): { state: BgState; event: BgEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
