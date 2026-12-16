/**
 * «Trend + Fibo» — the second Brokers Killers lesson turned into exact rules. Pure like the other engines: no I/O,
 * no clocks; the caller carries TrendFiboState between ticks.
 *
 * Top-down: the 4-hour chart gives the trend and the main trend line, the 30-minute chart gives the zones and the
 * Fibonacci, the 5-minute chart gives the entry (a signal candle) and the stop.
 *  - trend: H4 swings. Higher highs and higher lows = UP, lower both = DOWN, anything else = RANGE (no trade by trend);
 *  - main trend lines on H4: a falling line through two lower swing highs and a rising line through two higher swing lows
 *    (no close beyond the line between the two points). A line stays after it is broken, so its retest can be traded;
 *  - direction: that of the last confirmed break of a trend line (a broken line is the new trend), else the H4 trend;
 *  - the signal candle may close on 5 minutes, 30 minutes or 4 hours (the entry is the next tick after its close);
 *  - four ways in (BUY described, SELL is the exact mirror):
 *      FIBO   — UP trend: the last 30m swing high is a new maximum. Fibonacci from the low of the move (1) to that high (0),
 *               both by SHADOWS. Price pulls back to 0.5–0.618 and a 5m BUY candle forms there;
 *      PROBOY — the DOWN trend line is broken upward near a zone: a 30m candle closes above it and the next candle still
 *               holds (a close back inside means a FAKE BREAKOUT and no entry). Entry at once, no candle;
 *      RETEST — after such a break price comes back to the line and a 5m BUY candle forms at it (the strongest one);
 *      OTBOY  — with the trend: price touches the DOWN line from below and a 5m SELL candle forms (bounce off the line);
 *  - stop, two variants to compare: CANDLE = beyond the extreme of the signal candle(s) on 5m, FIBO1 = beyond the start of
 *    the move (Fibonacci 1; for the line trades the 30m swing of the last day);
 *  - target: the nearest zone on the other side (30m, from candle bodies as in «Zona + Sham»); when there is none the
 *    Fibonacci 0. Not worth the spread under 1.5 risks;
 *  - no new entry while important news is due (the caller says so).
 */
import type { Candle } from './types';
import { BUY_NAMES, SELL_NAMES, findZsTrend, findZsZones, mirror, shapeAt, swings, zsAtr, ZS_MIN_RR, type ZsPattern, type ZsTrend, type ZsZone } from './zonaSham';

export const TF_M5_MS = 5 * 60 * 1000;
export const TF_M30_MS = 30 * 60 * 1000;
export const TF_H4_MS = 4 * 60 * 60 * 1000;

const LINE_LOOKBACK = 120;
const LINE_MAX_BACK = 8;
const LINE_MIN_SPAN = 4;
const FIBO_LOOKBACK = 200;
const FIBO_MAX_AGE = 120;
const FIBO_MIN_ATR = 1.5;
const BREAK_BUFFER_ATR = 0.1;
const BREAK_LOOKBACK = 380;
const RETURN_ATR = 0.5;
const TOUCH_ATR = 0.5;
const NEAR_ZONE_ATR = 1.5;
const BASE_LOOKBACK = 48;
const STOP_BUFFER_ATR = 0.05;
const PATTERN_MIN_ATR = 0.5;
const FILL_RR = 1.2;
const COOLDOWN_MS = 30 * 60 * 1000;
const FRESH_M5_MS = 30_000;
const FRESH_M30_MS = 60_000;

export type TfKind = 'FIBO' | 'PROBOY' | 'RETEST' | 'OTBOY';
export type TfStopMode = 'CANDLE' | 'FIBO1';
export type TfDirection = 'BUY' | 'SELL';

export interface TfLine {
  /** DOWN = through lower highs (broken upward → BUY), UP = through higher lows (broken downward → SELL). */
  side: 'DOWN' | 'UP';
  t1: number;
  p1: number;
  t2: number;
  p2: number;
}

export interface TfFibo {
  direction: TfDirection;
  /** Level 0: the new extreme (shadow). */
  zero: number;
  /** Level 1: where the move started (shadow). */
  one: number;
  /** Open time of the 30m candle with level 0. */
  time: number;
}

export interface TfSetup {
  kind: TfKind;
  direction: TfDirection;
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  pattern: ZsPattern | null;
  riskReward: number;
}

export interface TfPosition {
  signalId: string;
  kind: TfKind | null;
  direction: TfDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  confirmationTime: number;
  /** Unknown for a position restored from the database. */
  pattern: ZsPattern | null;
}

export type TfPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface TfCache {
  key: string;
  zones: ZsZone[];
  trend: ZsTrend;
  /** Where the trade goes: the last confirmed line break, else the H4 trend; null in a range. */
  direction: TfDirection | null;
  lines: TfLine[];
  fibo: TfFibo | null;
}

export interface TrendFiboState {
  activePosition: TfPosition | null;
  lastM5: number | null;
  lastM30: number | null;
  lastPrice: number | null;
  lastEntry: { key: string; time: number } | null;
  cache: TfCache | null;
}

/** How close an entry is: [trend found, Fibonacci or line found, price at it, signal, target ≥ 1.5× risk]. */
export interface TfWatch {
  direction: TfDirection;
  done: [boolean, boolean, boolean, boolean, boolean];
}

export interface TfAnalysis {
  trend: ZsTrend;
  direction: TfDirection | null;
  zones: ZsZone[];
  lines: TfLine[];
  fibo: TfFibo | null;
  watch: TfWatch;
}

export type TfEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: TfPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: TfDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface TrendFiboInput {
  currentPrice: number;
  currentTime: number;
  /** 5-minute, 30-minute and 4-hour candles, ascending (the last one may still be forming). */
  m5: Candle[];
  m30: Candle[];
  h4: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  stopMode?: TfStopMode;
  /** Which kinds may open a position (all when omitted). */
  kinds?: readonly TfKind[];
}

export interface TrendFiboOutput {
  currentPrice: number;
  phase: TfPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: TfAnalysis;
  position: TfPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: TfEvent[];
  state: TrendFiboState;
}

export function createTrendFiboState(): TrendFiboState {
  return { activePosition: null, lastM5: null, lastM30: null, lastPrice: null, lastEntry: null, cache: null };
}

/* ---------- building blocks ---------- */

/** Price of the line at a time. */
export const tfLineAt = (line: TfLine, time: number) => line.p1 + ((line.p2 - line.p1) / (line.t2 - line.t1)) * (time - line.t1);

const sign = (d: TfDirection) => (d === 'BUY' ? 1 : -1);

/**
 * The newest trend line of one side on H4 candles (all closed): through the newest swing that has an earlier one to lean on
 * (lower highs for DOWN, higher lows for UP), the earliest such partner within a few swings, with no close beyond the line
 * between the two points. It is not dropped when price breaks it, so the retest can still be traded.
 */
export function findTfLine(h4: Candle[], side: 'DOWN' | 'UP'): TfLine | null {
  const recent = h4.slice(-LINE_LOOKBACK);
  const points = swings(recent, side === 'DOWN' ? 'high' : 'low', 2);
  for (let i = points.length - 1; i >= 1; i--) {
    const b = points[i];
    for (let j = Math.max(0, i - LINE_MAX_BACK); j < i; j++) {
      const a = points[j];
      if (side === 'DOWN' ? !(a.extreme > b.extreme) : !(a.extreme < b.extreme)) continue;
      if (b.index - a.index < LINE_MIN_SPAN) continue;
      const slope = (b.extreme - a.extreme) / (b.index - a.index);
      let clean = true;
      for (let k = a.index + 1; k < b.index && clean; k++) {
        const level = a.extreme + slope * (k - a.index);
        clean = side === 'DOWN' ? recent[k].close <= level : recent[k].close >= level;
      }
      if (clean) return { side, t1: a.time, p1: a.extreme, t2: b.time, p2: b.extreme };
    }
  }
  return null;
}

/** Both trend lines that exist, the one leaning on the newer swing first. */
export function findTfLines(h4: Candle[]): TfLine[] {
  const lines = [findTfLine(h4, 'DOWN'), findTfLine(h4, 'UP')].filter((l): l is TfLine => l !== null);
  return lines.sort((a, b) => b.t2 - a.t2);
}

/** Fibonacci in BUY space on 30m candles: the last swing high is a new maximum; 1 = the low of the move. */
function fiboBuy(candles: Candle[], atr: number): { zero: number; one: number; time: number } | null {
  const recent = candles.slice(-FIBO_LOOKBACK);
  const highs = swings(recent, 'high', 3);
  if (highs.length < 2) return null;
  const top = highs[highs.length - 1];
  const before = highs[highs.length - 2];
  if (!(top.extreme > before.extreme) || top.index < recent.length - FIBO_MAX_AGE) return null;
  let low = Infinity;
  for (let i = before.index; i <= top.index; i++) low = Math.min(low, recent[i].low);
  if (top.extreme - low < FIBO_MIN_ATR * atr) return null;
  // The move is dead when something already went under its start.
  if (recent.slice(top.index + 1).some((c) => c.low < low)) return null;
  // Zero sits on the real extreme: a newer high that is not yet a confirmed swing still moves it up (the shadow counts).
  let zero = top.extreme;
  let zeroTime = top.time;
  for (const c of recent.slice(top.index + 1)) {
    if (c.high > zero) {
      zero = c.high;
      zeroTime = c.time;
    }
  }
  return { zero, one: low, time: zeroTime };
}

/** The Fibonacci for a direction on closed 30m candles, or null. */
export function findTfFibo(m30: Candle[], direction: TfDirection): TfFibo | null {
  const atr = zsAtr(m30);
  if (atr <= 0) return null;
  if (direction === 'BUY') {
    const f = fiboBuy(m30, atr);
    return f ? { direction, ...f } : null;
  }
  const f = fiboBuy(mirror(m30), atr);
  return f ? { direction, zero: -f.zero, one: -f.one, time: f.time } : null;
}

/** A Fibonacci level: 0 = the new extreme, 1 = the start of the move. */
export const tfFiboLevel = (fibo: TfFibo, ratio: number) => fibo.zero - ratio * (fibo.zero - fibo.one);

interface Signal {
  pattern: ZsPattern;
  /** The far end of the candles that made the pattern (low for BUY, high for SELL). */
  extreme: number;
  candle: Candle;
}

/** The pattern completed by the LAST candle of `closed` (5m) for a direction, or null. */
export function tfSignal(closed: Candle[], direction: TfDirection): Signal | null {
  if (closed.length < 20) return null;
  const view = direction === 'BUY' ? closed : mirror(closed);
  const i = view.length - 1;
  const found = shapeAt(view, i);
  if (!found) return null;
  const atr = zsAtr(view);
  const span = view.slice(i - found.span + 1, i + 1);
  const low = Math.min(...span.map((c) => c.low));
  if (Math.max(...span.map((c) => c.high)) - low < PATTERN_MIN_ATR * atr) return null;
  const candle = closed[i];
  return { pattern: (direction === 'BUY' ? BUY_NAMES : SELL_NAMES)[found.shape], extreme: direction === 'BUY' ? low : -low, candle };
}

/** The nearest zone on the far side of the price in the trade direction, or null. */
function targetZone(zones: ZsZone[], price: number, direction: TfDirection): number | null {
  if (direction === 'BUY') return zones.filter((z) => z.bottom > price).sort((a, b) => a.bottom - b.bottom)[0]?.bottom ?? null;
  return zones.filter((z) => z.top < price).sort((a, b) => b.top - a.top)[0]?.top ?? null;
}

interface Context {
  direction: TfDirection | null;
  m5: Candle[];
  m30: Candle[];
  zones: ZsZone[];
  trend: ZsTrend;
  lines: TfLine[];
  fibo: TfFibo | null;
  price: number;
  time: number;
  stopMode: TfStopMode;
  atr30: number;
  atr5: number;
  freshM5: boolean;
  freshM30: boolean;
  /** Closed 4-hour candles, and whether the last one has just closed. */
  h4: Candle[];
  freshH4: boolean;
}

/** A line is broken by a close this far beyond it (up for a DOWN line, down for an UP line). */
function brokenAt(line: TfLine, c: Candle, atr30: number): boolean {
  const level = tfLineAt(line, c.time + TF_M30_MS);
  return line.side === 'DOWN' ? c.close > level + BREAK_BUFFER_ATR * atr30 : c.close < level - BREAK_BUFFER_ATR * atr30;
}

/** Price came back across the line by more than a little: the break was fake. */
function returnedAt(line: TfLine, c: Candle, atr30: number): boolean {
  const level = tfLineAt(line, c.time + TF_M30_MS);
  return line.side === 'DOWN' ? c.close < level - RETURN_ATR * atr30 : c.close > level + RETURN_ATR * atr30;
}

/**
 * The confirmed break of the line: a candle closed beyond it, the next one still holds, and price did not come back across
 * the line since. Returns the index of the confirming (second) candle, or -1. A return across is a fake breakout: -1.
 */
function confirmedBreak(line: TfLine, m30: Candle[], atr30: number): number {
  const from = Math.max(1, m30.length - BREAK_LOOKBACK);
  for (let j = m30.length - 2; j >= from; j--) {
    if (!brokenAt(line, m30[j], atr30) || !brokenAt(line, m30[j + 1], atr30) || brokenAt(line, m30[j - 1], atr30)) continue;
    return m30.slice(j).some((c) => returnedAt(line, c, atr30)) ? -1 : j + 1;
  }
  return -1;
}

function finish(ctx: Context, kind: TfKind, direction: TfDirection, entryStop: { candle: number; base: number }, target: number | null, signalTime: number, pattern: ZsPattern | null): TfSetup | null {
  const s = sign(direction);
  const buffer = STOP_BUFFER_ATR * ctx.atr30;
  const stopLoss = ctx.stopMode === 'CANDLE' ? entryStop.candle : entryStop.base - s * buffer;
  const risk = s * (ctx.price - stopLoss);
  if (target === null || risk <= 0) return null;
  const reward = s * (target - ctx.price);
  if (reward / risk < ZS_MIN_RR) return null;
  return { kind, direction, signalTime, entry: ctx.price, stopLoss, takeProfit: target, pattern, riskReward: reward / risk };
}

/** The extreme of the last two closed 5m candles beyond which the stop goes (low for BUY, high for SELL). */
function lastTwoExtreme(m5: Candle[], direction: TfDirection): number {
  const last = m5.slice(-2);
  return direction === 'BUY' ? Math.min(...last.map((c) => c.low)) : Math.max(...last.map((c) => c.high));
}

/** The swing of the last day on 30m: the start of the move for the line trades. */
function dayBase(m30: Candle[], direction: TfDirection): number {
  const last = m30.slice(-BASE_LOOKBACK);
  return direction === 'BUY' ? Math.min(...last.map((c) => c.low)) : Math.max(...last.map((c) => c.high));
}

/** The signal candle that just closed: on 5 minutes, on 30 minutes, or on 4 hours. */
function freshSignal(ctx: Context, direction: TfDirection): Signal | null {
  if (ctx.freshM5) {
    const s = tfSignal(ctx.m5, direction);
    if (s) return s;
  }
  if (ctx.freshM30) {
    const s = tfSignal(ctx.m30, direction);
    if (s) return s;
  }
  if (ctx.freshH4) return tfSignal(ctx.h4, direction);
  return null;
}

function detectFibo(ctx: Context): TfSetup | null {
  const direction = ctx.direction;
  const fibo = ctx.fibo;
  if (!direction || !fibo || fibo.direction !== direction) return null;
  const sig = freshSignal(ctx, direction);
  if (!sig) return null;
  const s = sign(direction);
  // The candle came down to the 0.5 level (its shadow reached it) and did not fall under 0.786 with its close.
  const reachedHalf = s * (direction === 'BUY' ? sig.candle.low : sig.candle.high) <= s * tfFiboLevel(fibo, 0.5);
  const holds = s * sig.candle.close >= s * tfFiboLevel(fibo, 0.786);
  if (!reachedHalf || !holds) return null;
  const target = targetZone(ctx.zones, ctx.price, direction) ?? (s * (fibo.zero - ctx.price) > 0 ? fibo.zero : null);
  return finish(ctx, 'FIBO', direction, { candle: sig.extreme, base: fibo.one }, target, sig.candle.time, sig.pattern);
}

function detectLine(ctx: Context, line: TfLine): TfSetup | null {
  if (ctx.m30.length < 20) return null;
  const breakDirection: TfDirection = line.side === 'DOWN' ? 'BUY' : 'SELL';
  const withTrend: TfDirection = breakDirection === 'BUY' ? 'SELL' : 'BUY';
  const broken = confirmedBreak(line, ctx.m30, ctx.atr30);
  const nowLevel = tfLineAt(line, ctx.time);
  const s = sign(breakDirection);

  if (broken >= 0) {
    const level = tfLineAt(line, ctx.m30[broken].time + TF_M30_MS);
    // RETEST: back to the line, a candle there.
    if (broken < ctx.m30.length - 1) {
      const sig = freshSignal(ctx, breakDirection);
      if (sig) {
        const near = s * (breakDirection === 'BUY' ? sig.candle.low : sig.candle.high) <= s * nowLevel + TOUCH_ATR * ctx.atr30 && s * sig.candle.close >= s * nowLevel - TOUCH_ATR * ctx.atr30;
        const target = targetZone(ctx.zones, ctx.price, breakDirection);
        const setup = near ? finish(ctx, 'RETEST', breakDirection, { candle: sig.extreme, base: dayBase(ctx.m30, breakDirection) }, target, sig.candle.time, sig.pattern) : null;
        if (setup) return setup;
      }
    }
    // PROBOY: the break was just confirmed, near a zone, in at once.
    if (broken === ctx.m30.length - 1 && ctx.freshM30) {
      const nearZone = ctx.zones.some((z) => z.bottom - NEAR_ZONE_ATR * ctx.atr30 <= level && level <= z.top + NEAR_ZONE_ATR * ctx.atr30);
      if (nearZone) {
        const target = targetZone(ctx.zones, ctx.price, breakDirection);
        return finish(ctx, 'PROBOY', breakDirection, { candle: lastTwoExtreme(ctx.m5, breakDirection), base: dayBase(ctx.m30, breakDirection) }, target, ctx.m30[broken].time, null);
      }
    }
    return null;
  }

  // OTBOY: nothing broke in the last hours, price touches the line from the trend side, a candle bounces.
  const recent = ctx.m30.slice(-8);
  const sw = sign(withTrend);
  if (recent.some((c) => brokenAt(line, c, ctx.atr30))) return null;
  const sig = freshSignal(ctx, withTrend);
  if (!sig) return null;
  const touch = sw * (withTrend === 'BUY' ? sig.candle.low : sig.candle.high) <= sw * nowLevel + TOUCH_ATR * ctx.atr30 && sw * (withTrend === 'BUY' ? sig.candle.low : sig.candle.high) >= sw * nowLevel - 2 * TOUCH_ATR * ctx.atr30;
  if (!touch) return null;
  // The trend-side order: a DOWN line is a ceiling (SELL under it), an UP line a floor (BUY above it).
  if (withTrend === 'SELL' ? sig.candle.close > nowLevel + TOUCH_ATR * ctx.atr30 : sig.candle.close < nowLevel - TOUCH_ATR * ctx.atr30) return null;
  const target = targetZone(ctx.zones, ctx.price, withTrend);
  return finish(ctx, 'OTBOY', withTrend, { candle: sig.extreme, base: dayBase(ctx.m30, withTrend) }, target, sig.candle.time, sig.pattern);
}

/** What the screens draw and how close an entry is. */
function watchOf(ctx: Context): TfWatch {
  const direction: TfDirection = ctx.direction ?? (ctx.trend === 'DOWN' ? 'SELL' : 'BUY');
  const s = sign(direction);
  const fibo = ctx.fibo && ctx.fibo.direction === direction ? ctx.fibo : null;
  const atZone = !!fibo && s * ctx.price <= s * tfFiboLevel(fibo, 0.382) && s * ctx.price >= s * tfFiboLevel(fibo, 0.786);
  const atLine = ctx.lines.some((l) => Math.abs(ctx.price - tfLineAt(l, ctx.time)) <= NEAR_ZONE_ATR * ctx.atr30);
  const signal = (ctx.m5.length > 20 && tfSignal(ctx.m5, direction) !== null) || (ctx.m30.length > 20 && tfSignal(ctx.m30, direction) !== null) || (ctx.h4.length > 20 && tfSignal(ctx.h4, direction) !== null);
  const target = targetZone(ctx.zones, ctx.price, direction) ?? fibo?.zero ?? null;
  const base = fibo ? fibo.one : dayBase(ctx.m30, direction);
  const risk = s * (ctx.price - base);
  const enough = target !== null && risk > 0 && (s * (target - ctx.price)) / risk >= ZS_MIN_RR;
  return { direction, done: [ctx.direction !== null, !!fibo || ctx.lines.length > 0, atZone || atLine, signal, enough] };
}

function buildContext(input: TrendFiboInput, cache: TfCache, freshM5: boolean, freshM30: boolean, m5: Candle[], m30: Candle[], h4: Candle[] = [], freshH4 = false): Context {
  return { direction: cache.direction, m5, m30, zones: cache.zones, trend: cache.trend, lines: cache.lines, fibo: cache.fibo, price: input.currentPrice, time: input.currentTime, stopMode: input.stopMode ?? 'CANDLE', atr30: zsAtr(m30), atr5: zsAtr(m5), freshM5, freshM30, h4, freshH4 };
}

/** Everything the screens need, without stepping the position. */
export function analyzeTrendFibo(input: TrendFiboInput, known?: TfCache): TfAnalysis {
  const m5 = input.m5.filter((c) => c.time + TF_M5_MS <= input.currentTime);
  const m30 = input.m30.filter((c) => c.time + TF_M30_MS <= input.currentTime);
  const h4 = input.h4.filter((c) => c.time + TF_H4_MS <= input.currentTime);
  const cache = known ?? makeCache(m30, h4);
  const ctx = buildContext(input, cache, false, false, m5, m30, h4);
  return { trend: cache.trend, direction: cache.direction, zones: cache.zones, lines: cache.lines, fibo: cache.fibo, watch: watchOf(ctx) };
}

function makeCache(m30: Candle[], h4: Candle[]): TfCache {
  const trend = findZsTrend(h4);
  const lines = findTfLines(h4);
  const atr30 = zsAtr(m30);
  // The newest confirmed break of any line decides the direction: a broken line is the new trend.
  let latest: { time: number; direction: TfDirection } | null = null;
  for (const line of lines) {
    const at = atr30 > 0 && m30.length > 20 ? confirmedBreak(line, m30, atr30) : -1;
    if (at >= 0 && (!latest || m30[at].time > latest.time)) latest = { time: m30[at].time, direction: line.side === 'DOWN' ? 'BUY' : 'SELL' };
  }
  const direction: TfDirection | null = latest?.direction ?? (trend === 'UP' ? 'BUY' : trend === 'DOWN' ? 'SELL' : null);
  return {
    key: `${m30.at(-1)?.time ?? 0}|${m30.length}|${h4.at(-1)?.time ?? 0}`,
    zones: findZsZones(m30),
    trend,
    direction,
    lines,
    fibo: direction ? findTfFibo(m30, direction) : null,
  };
}

/* ---------- position ---------- */

export const tfPnl = (position: Pick<TfPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: TfPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): TfEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: tfPnl(position, price) };
}

export function stepTrendFibo(state: TrendFiboState, input: TrendFiboInput): { state: TrendFiboState; output: TrendFiboOutput } {
  const { currentPrice, currentTime } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const events: TfEvent[] = [];
  let { activePosition, lastM5, lastM30, lastEntry } = state;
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

  const m5 = input.m5.filter((c) => c.time + TF_M5_MS <= currentTime);
  const m30 = input.m30.filter((c) => c.time + TF_M30_MS <= currentTime);
  const h4 = input.h4.filter((c) => c.time + TF_H4_MS <= currentTime);
  const key = `${m30.at(-1)?.time ?? 0}|${m30.length}|${h4.at(-1)?.time ?? 0}`;
  const cache = state.cache?.key === key ? state.cache : makeCache(m30, h4);

  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const new5 = m5.at(-1)?.time ?? null;
  const new30 = m30.at(-1)?.time ?? null;
  const freshM5 = lastM5 !== null && new5 !== null && new5 > lastM5 && currentTime - (new5 + TF_M5_MS) < FRESH_M5_MS;
  const freshM30 = lastM30 !== null && new30 !== null && new30 > lastM30 && currentTime - (new30 + TF_M30_MS) < FRESH_M30_MS;
  if (new5 !== null) lastM5 = new5;
  if (new30 !== null) lastM30 = new30;

  const lastH4 = h4.at(-1);
  const freshH4 = lastH4 !== undefined && currentTime - (lastH4.time + TF_H4_MS) < FRESH_M30_MS;
  const ctx = buildContext(input, cache, freshM5, freshM30, m5, m30, h4, freshH4);
  const analysis: TfAnalysis = { trend: cache.trend, direction: cache.direction, zones: cache.zones, lines: cache.lines, fibo: cache.fibo, watch: watchOf(ctx) };

  if (!activePosition && !closedThisTick && !input.paused && !newsBlocked && m30.length >= 40 && m5.length >= 20) {
    const allowed = input.kinds ?? ['RETEST', 'FIBO', 'PROBOY', 'OTBOY'];
    // Order of strength: the retest first.
    const found = [...ctx.lines.map((l) => detectLine(ctx, l)), detectFibo(ctx)].filter((x): x is TfSetup => x !== null && allowed.includes(x.kind));
    const setup = found.sort((a, b) => ['RETEST', 'FIBO', 'PROBOY', 'OTBOY'].indexOf(a.kind) - ['RETEST', 'FIBO', 'PROBOY', 'OTBOY'].indexOf(b.kind))[0] ?? null;
    if (setup) {
      const entryKey = `${setup.kind}:${setup.direction}`;
      const s = sign(setup.direction);
      const risk = s * (currentPrice - setup.stopLoss);
      const reward = s * (setup.takeProfit - currentPrice);
      if (!(lastEntry && lastEntry.key === entryKey && currentTime - lastEntry.time < COOLDOWN_MS) && risk > 0 && reward / risk >= FILL_RR) {
        activePosition = {
          signalId: `${setup.signalTime}-${setup.kind}-${setup.direction}`,
          kind: setup.kind,
          direction: setup.direction,
          entryPrice: currentPrice,
          stopLoss: setup.stopLoss,
          takeProfit: setup.takeProfit,
          signalTime: setup.signalTime,
          confirmationTime: currentTime,
          pattern: setup.pattern,
        };
        lastEntry = { key: entryKey, time: currentTime };
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
      }
    }
  }

  const nextState: TrendFiboState = { activePosition, lastM5, lastM30, lastPrice: currentPrice, lastEntry, cache };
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
      pnlPoints: activePosition ? tfPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeTfPosition(state: TrendFiboState, currentPrice: number, currentTime: number): { state: TrendFiboState; event: TfEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
