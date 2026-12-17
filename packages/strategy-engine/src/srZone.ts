/**
 * «Klassik zona» — support/resistance zones + candle patterns + trend-line retest + Fibonacci. Pure like the
 * other engines: no I/O, no clocks; the caller carries SrZoneState between ticks. Shares nothing with them.
 *
 * The lesson is half discretionary (zones and lines are drawn by eye). This is how it is made exact:
 *  - zones: swing highs and lows of the last 120 H1 candles (a pivot beats SR_ZONE_STRENGTH candles on each
 *    side) that lie within 0.6·ATR(H1) of each other form one rectangle; at least two touches. A zone under
 *    the price is support, above it resistance;
 *  - entry A «zone»: price comes to a support zone from above, a closed M15 candle makes a bullish pattern
 *    there (hammer, inverted hammer, bullish engulfing, morning doji star);
 *  - entry B «retest»: a falling line over the last two M15 swing highs is broken by a close, price comes back
 *    to the line without closing under it (a fake break), and the same kind of pattern appears;
 *  - stop beyond the zone (or the pattern) by 0.3·ATR(M15); target = the near edge of the next zone on the
 *    other side; no trade unless the target is at least 2× the risk;
 *  - strength marks, never required: the zone overlaps the 0.5–0.618 retracement of the last H1 leg, and the
 *    last H1 candle shows a pattern too;
 *  - no new entry while important news is due (the caller says so).
 * SELL is the exact mirror: resistance, falling patterns (shooting star, bearish engulfing, dark cloud cover,
 * evening doji star) and a rising line under the lows.
 */
import type { Candle } from './types';

export const SR_TIMEFRAME_MS = 15 * 60 * 1000;
const H1_MS = 60 * 60 * 1000;
export const SR_ZONE_STRENGTH = 3;
const ZONE_LOOKBACK = 120;
const CLUSTER_ATR = 0.6;
const ZONE_MIN_ATR = 0.2;
const ATR_PERIOD = 14;
export const SR_MIN_RR = 2;
/** The order is filled a moment after the candle closes: this much of the reward:risk must still be there. */
const SR_FILL_RR = 1.6;
const STOP_BUFFER_ATR = 0.3;
/** A pattern smaller than this part of the average candle is noise. */
const PATTERN_MIN_ATR = 0.6;
const RETEST_WINDOW = 20;

export interface SrZone {
  top: number;
  bottom: number;
  touches: number;
  /** Time of the oldest swing in it: where the rectangle starts. */
  since: number;
}

export type SrPattern =
  | 'HAMMER' | 'INVERTED_HAMMER' | 'BULLISH_ENGULFING' | 'MORNING_DOJI_STAR'
  | 'SHOOTING_STAR' | 'BEARISH_ENGULFING' | 'EVENING_DOJI_STAR' | 'DARK_CLOUD_COVER';

export interface SrPoint {
  time: number;
  price: number;
}

/** `FALLING` connects two swing highs (a break of it means BUY), `RISING` two swing lows. */
export interface SrTrendLine {
  kind: 'FALLING' | 'RISING';
  a: SrPoint;
  b: SrPoint;
}

/** The last H1 leg: level 1 at its start, level 0 at its end; 0.5–0.618 is where a retracement is strongest. */
export interface SrFib {
  from: SrPoint;
  to: SrPoint;
  l50: number;
  l618: number;
}

export interface SrSetup {
  direction: 'BUY' | 'SELL';
  kind: 'ZONE' | 'RETEST';
  pattern: SrPattern;
  /** Open time of the candle that completed the pattern. */
  candleTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  zone: SrZone | null;
  fibConfluence: boolean;
  h1Confirmed: boolean;
  riskReward: number;
}

export interface SrPosition {
  signalId: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  zoneTop: number;
  zoneBottom: number;
  confirmationTime: number;
  /** Unknown for a position restored from the database. */
  kind: 'ZONE' | 'RETEST' | null;
  pattern: SrPattern | null;
  fibConfluence: boolean;
  h1Confirmed: boolean;
}

export type SrPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface SrZoneState {
  activePosition: SrPosition | null;
  lastClosedCandleTime: number | null;
}

/** How close an entry is at the nearest zone: [zone found, price at it, candle pattern, target ≥ 2× risk]. */
export interface SrWatch {
  direction: 'BUY' | 'SELL';
  zone: SrZone | null;
  done: [boolean, boolean, boolean, boolean];
}

export interface SrAnalysis {
  zones: SrZone[];
  lines: SrTrendLine[];
  fib: SrFib | null;
  watch: SrWatch;
}

export type SrEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: SrPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: 'BUY' | 'SELL'; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface SrZoneInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute candles, ascending, open times aligned to the quarter hour (the last one may still be forming). */
  candles: Candle[];
  paused?: boolean;
  /** Important news is due or just out: no new entry. */
  newsBlocked?: boolean;
}

export interface SrZoneOutput {
  currentPrice: number;
  phase: SrPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: SrAnalysis;
  position: SrPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: SrEvent[];
  state: SrZoneState;
}

export function createSrZoneState(): SrZoneState {
  return { activePosition: null, lastClosedCandleTime: null };
}

/* ---------- building blocks ---------- */

interface Swing {
  index: number;
  time: number;
  price: number;
}

function swings(candles: Candle[], kind: 'high' | 'low', strength = SR_ZONE_STRENGTH): Swing[] {
  const out: Swing[] = [];
  for (let j = strength; j + strength < candles.length; j++) {
    const v = candles[j][kind];
    let pivot = true;
    for (let m = 1; m <= strength && pivot; m++) {
      if (kind === 'high' ? !(v > candles[j - m].high && v >= candles[j + m].high) : !(v < candles[j - m].low && v <= candles[j + m].low)) pivot = false;
    }
    if (pivot) out.push({ index: j, time: candles[j].time, price: v });
  }
  return out;
}

export function srAtr(candles: Candle[], period = ATR_PERIOD): number {
  const from = Math.max(1, candles.length - period);
  let sum = 0;
  for (let i = from; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return candles.length > from ? sum / (candles.length - from) : 0;
}

/** H1 candles built from the M15 ones. */
export function toH1(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const time = Math.floor(c.time / H1_MS) * H1_MS;
    const last = out[out.length - 1];
    if (last && last.time === time) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
    } else out.push({ time, open: c.open, high: c.high, low: c.low, close: c.close });
  }
  return out;
}

export function findSrZones(h1: Candle[]): SrZone[] {
  const recent = h1.slice(-ZONE_LOOKBACK);
  const atr = srAtr(recent);
  if (atr <= 0) return [];
  const points = [...swings(recent, 'high'), ...swings(recent, 'low')].sort((a, b) => a.price - b.price);
  const zones: SrZone[] = [];
  for (let i = 0; i < points.length; ) {
    let j = i + 1;
    // Measured from the first point, so a chain of near points can't grow into a huge zone.
    while (j < points.length && points[j].price - points[i].price <= CLUSTER_ATR * atr) j++;
    const group = points.slice(i, j);
    i = j;
    if (group.length < 2) continue;
    const pad = Math.max(0, ZONE_MIN_ATR * atr - (group[group.length - 1].price - group[0].price)) / 2;
    zones.push({ bottom: group[0].price - pad, top: group[group.length - 1].price + pad, touches: group.length, since: Math.min(...group.map((p) => p.time)) });
  }
  return zones;
}

/** Mirror a candle series (prices negated, high/low swapped) so SELL is found by the BUY code. */
function mirror(candles: Candle[]): Candle[] {
  return candles.map((c) => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close }));
}
const flipZone = (z: SrZone): SrZone => ({ ...z, top: -z.bottom, bottom: -z.top });

const body = (c: Candle) => Math.abs(c.close - c.open);
const range = (c: Candle) => c.high - c.low;
const upperShadow = (c: Candle) => c.high - Math.max(c.open, c.close);
const lowerShadow = (c: Candle) => Math.min(c.open, c.close) - c.low;

/** Shapes in BUY space. `PIERCING` is only used mirrored (dark cloud cover), `INVERTED_HAMMER` only upright. */
type Shape = 'HAMMER' | 'INVERTED_HAMMER' | 'ENGULFING' | 'DOJI_STAR' | 'PIERCING';

/**
 * A hammer is a bottom signal (the cheat sheet: "appears in a downtrend"): the candle's low must be at the low of the last five
 * candles (within a tenth of its range). After a rise the same shape is a hanging man, not a buy.
 */
function atFallLow(candles: Candle[], i: number): boolean {
  if (i < 5) return true;
  return candles[i].low <= Math.min(...candles.slice(i - 5, i).map((x) => x.low)) + 0.1 * range(candles[i]);
}

function shapeAt(candles: Candle[], i: number, allowed: readonly Shape[]): { shape: Shape; span: number } | null {
  const c = candles[i];
  const p = candles[i - 1];
  const pp = candles[i - 2];
  if (!c || !p || range(c) <= 0) return null;
  const up = c.close > c.open;
  const prevDown = p.close < p.open;
  if (allowed.includes('DOJI_STAR') && pp && pp.close < pp.open && body(pp) >= 0.5 * range(pp) && body(p) <= 0.1 * range(p) && up && c.close > (pp.open + pp.close) / 2)
    return { shape: 'DOJI_STAR', span: 3 };
  if (allowed.includes('ENGULFING') && prevDown && up && c.open <= p.close + 0.05 * body(p) && c.close >= p.open && body(c) > body(p)) return { shape: 'ENGULFING', span: 2 };
  if (allowed.includes('HAMMER') && lowerShadow(c) >= 2 * body(c) && lowerShadow(c) >= 2 * upperShadow(c) && upperShadow(c) <= 0.25 * range(c) && atFallLow(candles, i)) return { shape: 'HAMMER', span: 1 };
  if (allowed.includes('INVERTED_HAMMER') && upperShadow(c) >= 2 * body(c) && upperShadow(c) >= 2 * lowerShadow(c) && lowerShadow(c) <= 0.25 * range(c) && atFallLow(candles, i))
    return { shape: 'INVERTED_HAMMER', span: 1 };
  // Last: a single candle with a long shadow says more than a half-way recovery.
  if (allowed.includes('PIERCING') && prevDown && body(p) >= 0.5 * range(p) && up && c.open <= p.close + 0.1 * body(p) && c.close > (p.open + p.close) / 2 && c.close < p.open)
    return { shape: 'PIERCING', span: 2 };
  return null;
}

const BUY_SHAPES: Shape[] = ['DOJI_STAR', 'ENGULFING', 'HAMMER', 'INVERTED_HAMMER'];
const SELL_SHAPES: Shape[] = ['DOJI_STAR', 'ENGULFING', 'PIERCING', 'HAMMER'];
const BUY_NAMES: Partial<Record<Shape, SrPattern>> = { HAMMER: 'HAMMER', INVERTED_HAMMER: 'INVERTED_HAMMER', ENGULFING: 'BULLISH_ENGULFING', DOJI_STAR: 'MORNING_DOJI_STAR' };
const SELL_NAMES: Partial<Record<Shape, SrPattern>> = { HAMMER: 'SHOOTING_STAR', ENGULFING: 'BEARISH_ENGULFING', DOJI_STAR: 'EVENING_DOJI_STAR', PIERCING: 'DARK_CLOUD_COVER' };

/** The last H1 leg (BUY space: an up leg, which price is retracing). */
function upLeg(h1: Candle[]): { low: Swing; high: Swing } | null {
  const high = swings(h1, 'high').at(-1);
  const low = high && swings(h1, 'low').filter((l) => l.index < high.index).at(-1);
  return high && low ? { low, high } : null;
}

/** A broken falling line that price has just come back to (BUY space). */
function retest(candles: Candle[], i: number, atr: number): { line: SrTrendLine; previousHigh: number } | null {
  const highs = swings(candles.slice(0, i), 'high');
  const b = highs.at(-1);
  const a = highs.at(-2);
  if (!a || !b || !(b.price < a.price)) return null;
  const at = (j: number) => b.price + ((b.price - a.price) * (j - b.index)) / (b.index - a.index);
  let broken = -1;
  for (let j = b.index + 1; j < i; j++) {
    if (broken < 0) {
      if (candles[j].close > at(j)) broken = j;
    } else if (candles[j].close < at(j) - STOP_BUFFER_ATR * atr) return null; // a fake break
  }
  if (broken < 0 || i - broken > RETEST_WINDOW) return null;
  const c = candles[i];
  if (!(c.low <= at(i) + 0.2 * atr && c.close > at(i))) return null;
  return { line: { kind: 'FALLING', a: { time: a.time, price: a.price }, b: { time: b.time, price: b.price } }, previousHigh: a.price };
}

/** Everything of one side, in BUY space; `candles` end with the candle being judged. */
function buySetup(candles: Candle[], h1: Candle[], allowed: readonly Shape[]): (Omit<SrSetup, 'direction' | 'pattern'> & { shape: Shape }) | null {
  const i = candles.length - 1;
  const c = candles[i];
  const found = shapeAt(candles, i, allowed);
  if (!found) return null;
  const atr = srAtr(candles);
  const span = candles.slice(i - found.span + 1, i + 1);
  const low = Math.min(...span.map((x) => x.low));
  if (Math.max(...span.map((x) => x.high)) - low < PATTERN_MIN_ATR * atr || c.close <= c.open - 0.5 * range(c)) return null;

  // Zones known before the pattern started.
  const h1Before = h1.filter((x) => x.time + H1_MS <= span[0].time);
  const zones = findSrZones(h1Before);
  const above = (price: number) => zones.filter((z) => z.bottom > price).sort((x, y) => x.bottom - y.bottom)[0] ?? null;
  const before = candles.slice(Math.max(0, i - found.span - 7), i - found.span + 1);
  const zone =
    zones
      // Price came down to it from above and did not close through it.
      .filter((z) => low <= z.top && c.close > z.bottom && c.close < z.top + 2 * atr && before.some((x) => x.close > z.top))
      .sort((x, y) => y.touches - x.touches)[0] ?? null;
  const back = zone ? null : retest(candles, i, atr);
  if (!zone && !back) return null;

  const entry = c.close;
  const stopLoss = Math.min(low, zone ? zone.bottom : low) - STOP_BUFFER_ATR * atr;
  const next = above(entry);
  const takeProfit = next ? next.bottom : (back?.previousHigh ?? null);
  const risk = entry - stopLoss;
  if (takeProfit === null || risk <= 0 || (takeProfit - entry) / risk < SR_MIN_RR) return null;

  const leg = upLeg(h1Before);
  const size = leg ? leg.high.price - leg.low.price : 0;
  const fibConfluence = !!zone && !!leg && zone.bottom <= leg.high.price - 0.5 * size && zone.top >= leg.high.price - 0.618 * size;
  return {
    kind: zone ? 'ZONE' : 'RETEST',
    shape: found.shape,
    candleTime: c.time,
    entry,
    stopLoss,
    takeProfit,
    zone,
    fibConfluence,
    h1Confirmed: shapeAt(h1Before, h1Before.length - 1, allowed) !== null,
    riskReward: (takeProfit - entry) / risk,
  };
}

/** The setup completed by the last candle of `closed` (M15), or null. */
export function detectSrSetup(closed: Candle[]): SrSetup | null {
  if (closed.length < 40) return null;
  const h1 = toH1(closed);
  const buy = buySetup(closed, h1, BUY_SHAPES);
  if (buy) {
    const { shape, ...rest } = buy;
    return { ...rest, direction: 'BUY', pattern: BUY_NAMES[shape]! };
  }
  const sell = buySetup(mirror(closed), mirror(h1), SELL_SHAPES);
  if (!sell) return null;
  const { shape, ...rest } = sell;
  return { ...rest, direction: 'SELL', pattern: SELL_NAMES[shape]!, entry: -rest.entry, stopLoss: -rest.stopLoss, takeProfit: -rest.takeProfit, zone: rest.zone && flipZone(rest.zone) };
}

/** What the screens draw: zones, the two trend lines, the last H1 leg and how close an entry is. */
export function analyzeSrZone(candles: Candle[], currentTime: number): SrAnalysis {
  const closed = candles.filter((c) => c.time + SR_TIMEFRAME_MS <= currentTime);
  const h1 = toH1(closed).filter((x) => x.time + H1_MS <= currentTime);
  const zones = findSrZones(h1);
  const price = candles.at(-1)?.close ?? 0;
  const atr = srAtr(closed);

  const line = (kind: 'FALLING' | 'RISING'): SrTrendLine | null => {
    const points = swings(closed, kind === 'FALLING' ? 'high' : 'low');
    const b = points.at(-1);
    const a = points.at(-2);
    if (!a || !b || (kind === 'FALLING' ? !(b.price < a.price) : !(b.price > a.price))) return null;
    return { kind, a: { time: a.time, price: a.price }, b: { time: b.time, price: b.price } };
  };

  const high = swings(h1, 'high').at(-1);
  const low = swings(h1, 'low').at(-1);
  let fib: SrFib | null = null;
  if (high && low) {
    const [from, to] = high.index > low.index ? [low, high] : [high, low];
    fib = { from: { time: from.time, price: from.price }, to: { time: to.time, price: to.price }, l50: to.price + 0.5 * (from.price - to.price), l618: to.price + 0.618 * (from.price - to.price) };
  }

  const distance = (z: SrZone) => (price > z.top ? price - z.top : price < z.bottom ? z.bottom - price : 0);
  const nearest = [...zones].sort((a, b) => distance(a) - distance(b))[0] ?? null;
  const direction: 'BUY' | 'SELL' = nearest && price < (nearest.top + nearest.bottom) / 2 ? 'SELL' : 'BUY';
  const atZone = !!nearest && distance(nearest) <= 0.5 * atr;
  const i = closed.length - 1;
  const pattern = atZone && (direction === 'BUY' ? shapeAt(closed, i, BUY_SHAPES) : shapeAt(mirror(closed), i, SELL_SHAPES)) !== null;
  let enough = false;
  if (nearest) {
    const buy = direction === 'BUY';
    const stop = buy ? nearest.bottom - STOP_BUFFER_ATR * atr : nearest.top + STOP_BUFFER_ATR * atr;
    const next = zones.filter((z) => (buy ? z.bottom > price : z.top < price) && z !== nearest).sort((a, b) => (buy ? a.bottom - b.bottom : b.top - a.top))[0];
    const risk = Math.abs(price - stop);
    enough = !!next && risk > 0 && Math.abs((buy ? next.bottom : next.top) - price) / risk >= SR_MIN_RR;
  }

  return {
    zones,
    lines: [line('FALLING'), line('RISING')].filter((x): x is SrTrendLine => x !== null),
    fib,
    watch: { direction, zone: nearest, done: [!!nearest, atZone, pattern, enough] },
  };
}

/* ---------- position ---------- */

export const srPnl = (position: Pick<SrPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: SrPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): SrEvent {
  return {
    type: 'POSITION_CLOSED',
    signalId: position.signalId,
    reason,
    direction: position.direction,
    entryPrice: position.entryPrice,
    stopLoss: position.stopLoss,
    exitPrice: price,
    exitTime: time,
    pnlPoints: srPnl(position, price),
  };
}

export function stepSrZone(state: SrZoneState, input: SrZoneInput): { state: SrZoneState; output: SrZoneOutput } {
  const { currentPrice, currentTime, candles } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const events: SrEvent[] = [];
  let { activePosition, lastClosedCandleTime } = state;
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

  const closed = candles.filter((c) => c.time + SR_TIMEFRAME_MS <= currentTime);
  const newest = closed.at(-1)?.time ?? null;
  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const fresh = lastClosedCandleTime !== null && newest !== null && newest > lastClosedCandleTime;
  if (newest !== null) lastClosedCandleTime = newest;
  if (fresh && !activePosition && !closedThisTick && !input.paused && !newsBlocked && currentTime - (newest! + SR_TIMEFRAME_MS) < 60_000) {
    const setup = detectSrSetup(closed);
    if (setup) {
      const buy = setup.direction === 'BUY';
      const risk = buy ? currentPrice - setup.stopLoss : setup.stopLoss - currentPrice;
      const reward = buy ? setup.takeProfit - currentPrice : currentPrice - setup.takeProfit;
      if (risk > 0 && reward / risk >= SR_FILL_RR) {
        activePosition = {
          signalId: `${setup.candleTime}-${setup.direction}`,
          direction: setup.direction,
          entryPrice: currentPrice,
          stopLoss: setup.stopLoss,
          takeProfit: setup.takeProfit,
          signalTime: setup.candleTime,
          zoneTop: setup.zone?.top ?? Math.max(setup.entry, setup.stopLoss),
          zoneBottom: setup.zone?.bottom ?? Math.min(setup.entry, setup.stopLoss),
          confirmationTime: currentTime,
          kind: setup.kind,
          pattern: setup.pattern,
          fibConfluence: setup.fibConfluence,
          h1Confirmed: setup.h1Confirmed,
        };
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
      }
    }
  }

  const nextState: SrZoneState = { activePosition, lastClosedCandleTime };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.stopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis: analyzeSrZone(candles, currentTime),
      position: activePosition,
      pnlPoints: activePosition ? srPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeSrPosition(state: SrZoneState, currentPrice: number, currentTime: number): { state: SrZoneState; event: SrEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
