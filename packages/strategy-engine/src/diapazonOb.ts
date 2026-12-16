/**
 * «Diapazon-OB» (Range + Order Book) — the Brokers Killers range lesson turned into exact rules. Pure like the other
 * engines: no I/O, no clocks; the caller carries DiapazonObState between ticks.
 *
 * The idea: price lives in a range. Around the last closed 1-hour close P a grid of levels is drawn with a step `step`:
 *      U2  = P + 2·step  ┐ sell zone (U1…U2)
 *      U1  = P +   step  ┘
 *      L0  = P             the centre (the usual target)
 *      L1  = P −   step  ┐ buy zone (L2…L1)
 *      L2  = P − 2·step  ┘
 *  (with `gridLevels` = 7 the zones are three steps deep, and so on).
 *
 * Entry (BUY described, SELL is the exact mirror): on a freshly closed 15-minute candle
 *  1. the candle's shadow reached the buy zone (low ≤ L1) and its close stayed inside or above it (close ≥ L2: a close
 *     under the outer edge means the range is broken, not defended);
 *  2. the candle completes a reversal pattern (hammer, bullish engulfing, harami, piercing line, morning doji star —
 *     the same detectors as «Zona + Sham»);
 *  3. the order book does not argue against it: a confirming book (bids clearly heavier than asks near the border) is a
 *     filter, never a signal alone. When the broker gives no book the check says UNAVAILABLE and the strategy works on
 *     candles only (unless `requireOrderBook` is on: then no book = no entry);
 *  4. the reward to the target is at least `minRr` risks.
 * Stop: beyond the outer edge of the zone (or the candle's extreme when it went further) by `slBufferStep`·step.
 * Target: the centre L0 (`CENTER`), the opposite border U1 (`BAND`), or `AUTO` = U1 after an impulse candle (body ≥ 1.2 ATR).
 * No new entry while important news is due (the caller says so). One position at a time.
 *
 * The step is a parameter, not a magic number: `atr` (ATR(14) of the 1-hour candles × `stepValue`), `fixed` (points) or
 * `percent` (% of the price).
 */
import type { Candle } from './types';
import { zsAtr, type ZsPattern } from './zonaSham';
import { tfSignal } from './trendFibo';

export const DO_M15_MS = 15 * 60 * 1000;
export const DO_H1_MS = 60 * 60 * 1000;

const COOLDOWN_MS = 45 * 60 * 1000;
const FRESH_M15_MS = 30_000;
const IMPULSE_ATR = 1.2;

export type DoDirection = 'BUY' | 'SELL';
export type DoStepMode = 'atr' | 'fixed' | 'percent';
export type DoTpMode = 'CENTER' | 'BAND' | 'AUTO';

export interface DoConfig {
  stepMode: DoStepMode;
  /** atr: the multiplier of ATR(14) of the 1-hour candles; fixed: points; percent: % of the price. */
  stepValue: number;
  /** Odd number of levels, at least 5: 5 = U2 U1 L0 L1 L2. */
  gridLevels: number;
  /** Stop distance beyond the zone, in steps. */
  slBufferStep: number;
  tpMode: DoTpMode;
  /** The least reward:risk an entry must still have at the price it is made at. */
  minRr: number;
  requireOrderBook: boolean;
  /** Bid (ask) volume near the border must exceed the opposite one this many times to confirm. */
  orderBookRatio: number;
}

export const DEFAULT_DO_CONFIG: DoConfig = {
  stepMode: 'atr',
  stepValue: 1.5,
  gridLevels: 5,
  slBufferStep: 0.1,
  tpMode: 'CENTER',
  minRr: 1,
  requireOrderBook: false,
  orderBookRatio: 1.5,
};

export interface DoZone {
  /** The border nearer to the centre (L1 / U1). */
  inner: number;
  /** The outer edge (L2 / U2 for the default grid). */
  outer: number;
}

export interface DoGrid {
  /** The price the grid hangs on (close of the last closed 1-hour candle). */
  price: number;
  step: number;
  /** Open time of the 1-hour candle it was built from. */
  time: number;
  /** Levels below the centre, nearest first: [L1, L2, …]. */
  lower: number[];
  /** Levels above the centre, nearest first: [U1, U2, …]. */
  upper: number[];
  center: number;
  buyZone: DoZone;
  sellZone: DoZone;
}

/** The grid around a price: `levels` is the total count (odd, ≥ 5). */
export function buildGrid(price: number, step: number, levels = 5, time = 0): DoGrid {
  const half = Math.max(2, Math.floor((Math.max(5, levels) - 1) / 2));
  const lower = Array.from({ length: half }, (_, k) => price - (k + 1) * step);
  const upper = Array.from({ length: half }, (_, k) => price + (k + 1) * step);
  return { price, step, time, lower, upper, center: price, buyZone: { inner: lower[0], outer: lower[half - 1] }, sellZone: { inner: upper[0], outer: upper[half - 1] } };
}

/** The step in price units for the chosen mode, or 0 when it cannot be known yet (no candles). */
export function gridStep(config: DoConfig, h1: Candle[], price: number): number {
  if (!(config.stepValue > 0)) return 0;
  if (config.stepMode === 'fixed') return config.stepValue;
  if (config.stepMode === 'percent') return (price * config.stepValue) / 100;
  return zsAtr(h1) * config.stepValue;
}

/** Position size in lots: the money at risk divided by the loss one lot makes at the stop. 0 for any impossible input. */
export function calcPositionSize(deposit: number, riskPct: number, slDistance: number, pointValue: number): number {
  if (!(deposit > 0) || !(riskPct > 0) || !(slDistance > 0) || !(pointValue > 0)) return 0;
  return (deposit * (riskPct / 100)) / (slDistance * pointValue);
}

/* ---------- order book ---------- */

/** Depth of market near the grid border. The broker feed used so far (Deriv) gives none, so this is optional. */
export interface DoOrderBook {
  bestBid: number;
  bestAsk: number;
  bidVolumeNear: number;
  askVolumeNear: number;
}

export type DoBookVerdict = 'CONFIRMS' | 'CONTRADICTS' | 'NEUTRAL' | 'UNAVAILABLE';

export const bookSpread = (book: DoOrderBook) => book.bestAsk - book.bestBid;

/** Does the book support a trade in this direction? BUY wants bids piling up, SELL wants asks. */
export function orderBookVerdict(book: DoOrderBook | null | undefined, direction: DoDirection, ratio: number): DoBookVerdict {
  if (!book) return 'UNAVAILABLE';
  const mine = direction === 'BUY' ? book.bidVolumeNear : book.askVolumeNear;
  const theirs = direction === 'BUY' ? book.askVolumeNear : book.bidVolumeNear;
  if (mine > 0 && mine >= ratio * theirs) return 'CONFIRMS';
  if (theirs > 0 && theirs >= ratio * mine) return 'CONTRADICTS';
  return 'NEUTRAL';
}

/* ---------- setup ---------- */

export interface DoSetup {
  direction: DoDirection;
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  pattern: ZsPattern;
  riskReward: number;
  book: DoBookVerdict;
}

export interface DoPosition {
  signalId: string;
  direction: DoDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  confirmationTime: number;
  /** Unknown for a position restored from the database. */
  pattern: ZsPattern | null;
  book: DoBookVerdict | null;
}

export type DoPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface DoCache {
  key: string;
  grid: DoGrid | null;
}

export interface DiapazonObState {
  activePosition: DoPosition | null;
  lastM15: number | null;
  lastPrice: number | null;
  lastEntry: { direction: DoDirection; time: number } | null;
  cache: DoCache | null;
}

/** How close an entry is: [grid built, price at the zone, reversal candle, book does not object, reward ≥ minRr]. */
export interface DoWatch {
  direction: DoDirection;
  done: [boolean, boolean, boolean, boolean, boolean];
}

export interface DoAnalysis {
  grid: DoGrid | null;
  watch: DoWatch;
  /** Whether the broker gives an order book at all (the screens say so). */
  bookAvailable: boolean;
  book: DoOrderBook | null;
}

export type DoEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: DoPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: DoDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface DiapazonObInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute and 1-hour candles, ascending (the last one may still be forming). */
  m15: Candle[];
  h1: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  config?: Partial<DoConfig>;
  /** null/undefined = the broker gives no depth of market. */
  orderBook?: DoOrderBook | null;
}

export interface DiapazonObOutput {
  currentPrice: number;
  phase: DoPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: DoAnalysis;
  position: DoPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: DoEvent[];
  state: DiapazonObState;
}

export function createDiapazonObState(): DiapazonObState {
  return { activePosition: null, lastM15: null, lastPrice: null, lastEntry: null, cache: null };
}

const sign = (d: DoDirection) => (d === 'BUY' ? 1 : -1);
const configOf = (input: DiapazonObInput): DoConfig => ({ ...DEFAULT_DO_CONFIG, ...input.config });

/** The grid from closed 1-hour candles, or null while there is no history for the step. */
export function makeGrid(h1: Candle[], config: DoConfig): DoGrid | null {
  const last = h1.at(-1);
  if (!last) return null;
  const step = gridStep(config, h1, last.close);
  return step > 0 ? buildGrid(last.close, step, config.gridLevels, last.time) : null;
}

/** The zone a direction trades from, and the border it targets. */
const zoneOf = (grid: DoGrid, direction: DoDirection): DoZone => (direction === 'BUY' ? grid.buyZone : grid.sellZone);

/**
 * The entry for one direction judged on the candle that has just closed (`m15` ends with it), or null with nothing to
 * say. `price` is where the order is filled (the next tick).
 */
export function detectDoSetup(grid: DoGrid, m15: Candle[], price: number, direction: DoDirection, config: DoConfig, book: DoOrderBook | null): DoSetup | null {
  const sig = tfSignal(m15, direction);
  if (!sig) return null;
  const s = sign(direction);
  const zone = zoneOf(grid, direction);
  const c = sig.candle;
  // The shadow came into the zone, the close did not leave it through the outer edge.
  const reached = s * (direction === 'BUY' ? c.low : c.high) <= s * zone.inner;
  const brokenThrough = s * c.close <= s * zone.outer;
  if (!reached || brokenThrough) return null;
  const verdict = orderBookVerdict(book, direction, config.orderBookRatio);
  if (config.requireOrderBook ? verdict !== 'CONFIRMS' : verdict === 'CONTRADICTS') return null;

  const buffer = config.slBufferStep * grid.step;
  const extreme = s * sig.extreme <= s * zone.outer ? sig.extreme : zone.outer;
  const stopLoss = extreme - s * buffer;
  const atr15 = zsAtr(m15);
  const impulse = atr15 > 0 && Math.abs(c.close - c.open) >= IMPULSE_ATR * atr15;
  const far = direction === 'BUY' ? grid.upper[0] : grid.lower[0];
  const takeProfit = config.tpMode === 'BAND' || (config.tpMode === 'AUTO' && impulse) ? far : grid.center;
  const risk = s * (price - stopLoss);
  const reward = s * (takeProfit - price);
  if (risk <= 0 || reward <= 0 || reward / risk < config.minRr) return null;
  return { direction, signalTime: c.time, entry: price, stopLoss, takeProfit, pattern: sig.pattern, riskReward: reward / risk, book: verdict };
}

/** What the screens draw and how close an entry is. */
function watchOf(grid: DoGrid | null, m15: Candle[], price: number, config: DoConfig, book: DoOrderBook | null): DoWatch {
  const direction: DoDirection = grid && price >= grid.center ? 'SELL' : 'BUY';
  if (!grid) return { direction, done: [false, false, false, false, false] };
  const s = sign(direction);
  const zone = zoneOf(grid, direction);
  const inZone = s * price <= s * zone.inner && s * price >= s * zone.outer;
  const sig = m15.length >= 20 ? tfSignal(m15, direction) : null;
  const verdict = orderBookVerdict(book, direction, config.orderBookRatio);
  const bookOk = config.requireOrderBook ? verdict === 'CONFIRMS' : verdict !== 'CONTRADICTS';
  const stop = zone.outer - s * config.slBufferStep * grid.step;
  const risk = s * (price - stop);
  const enough = risk > 0 && (s * (grid.center - price)) / risk >= config.minRr;
  return { direction, done: [true, inZone, sig !== null, bookOk, enough] };
}

function analysisOf(cache: DoCache, m15: Candle[], price: number, config: DoConfig, book: DoOrderBook | null): DoAnalysis {
  return { grid: cache.grid, watch: watchOf(cache.grid, m15, price, config, book), bookAvailable: book != null, book: book ?? null };
}

const keyOf = (h1: Candle[], config: DoConfig) => `${h1.at(-1)?.time ?? 0}|${h1.length}|${config.stepMode}|${config.stepValue}|${config.gridLevels}`;

/** Everything the screens need, without stepping the position. */
export function analyzeDiapazonOb(input: DiapazonObInput, known?: DoCache): DoAnalysis {
  const config = configOf(input);
  const m15 = input.m15.filter((c) => c.time + DO_M15_MS <= input.currentTime);
  const h1 = input.h1.filter((c) => c.time + DO_H1_MS <= input.currentTime);
  const cache = known ?? { key: keyOf(h1, config), grid: makeGrid(h1, config) };
  return analysisOf(cache, m15, input.currentPrice, config, input.orderBook ?? null);
}

/* ---------- position ---------- */

export const doPnl = (position: Pick<DoPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: DoPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): DoEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: doPnl(position, price) };
}

export function stepDiapazonOb(state: DiapazonObState, input: DiapazonObInput): { state: DiapazonObState; output: DiapazonObOutput } {
  const { currentPrice, currentTime } = input;
  const config = configOf(input);
  const newsBlocked = input.newsBlocked ?? false;
  const book = input.orderBook ?? null;
  const events: DoEvent[] = [];
  let { activePosition, lastM15, lastEntry } = state;
  let closedThisTick = false;

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    const stopped = buy ? currentPrice <= activePosition.stopLoss : currentPrice >= activePosition.stopLoss;
    const reached = buy ? currentPrice >= activePosition.takeProfit : currentPrice <= activePosition.takeProfit;
    if (stopped || reached) {
      events.push(closedEvent(activePosition, stopped ? 'STOP_LOSS' : 'TAKE_PROFIT', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    }
  }

  const m15 = input.m15.filter((c) => c.time + DO_M15_MS <= currentTime);
  const h1 = input.h1.filter((c) => c.time + DO_H1_MS <= currentTime);
  const key = keyOf(h1, config);
  const cache: DoCache = state.cache?.key === key ? state.cache : { key, grid: makeGrid(h1, config) };

  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const newest = m15.at(-1)?.time ?? null;
  const fresh = lastM15 !== null && newest !== null && newest > lastM15 && currentTime - (newest + DO_M15_MS) < FRESH_M15_MS;
  if (newest !== null) lastM15 = newest;

  const analysis = analysisOf(cache, m15, currentPrice, config, book);

  if (!activePosition && !closedThisTick && !input.paused && !newsBlocked && fresh && cache.grid && m15.length >= 20) {
    const found = (['BUY', 'SELL'] as const)
      .map((d) => detectDoSetup(cache.grid!, m15, currentPrice, d, config, book))
      .filter((x): x is DoSetup => x !== null)
      .sort((a, b) => b.riskReward - a.riskReward)[0];
    if (found && !(lastEntry && lastEntry.direction === found.direction && currentTime - lastEntry.time < COOLDOWN_MS)) {
      activePosition = {
        signalId: `${found.signalTime}-${found.direction}`,
        direction: found.direction,
        entryPrice: currentPrice,
        stopLoss: found.stopLoss,
        takeProfit: found.takeProfit,
        signalTime: found.signalTime,
        confirmationTime: currentTime,
        pattern: found.pattern,
        book: found.book,
      };
      lastEntry = { direction: found.direction, time: currentTime };
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
    }
  }

  const nextState: DiapazonObState = { activePosition, lastM15, lastPrice: currentPrice, lastEntry, cache };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.stopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis,
      position: activePosition,
      pnlPoints: activePosition ? doPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeDoPosition(state: DiapazonObState, currentPrice: number, currentTime: number): { state: DiapazonObState; event: DoEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
