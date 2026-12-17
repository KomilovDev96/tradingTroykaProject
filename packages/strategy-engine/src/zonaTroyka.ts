/**
 * «Zona + Troyka» — the Troika candle pattern, but only inside the support / resistance zones of the 4-hour chart and only with the
 * 4-hour trend. Pure like the other engines: no I/O, no clocks; the caller carries ZtState between ticks.
 *
 *  1. Zones (4-hour candles): a pivot high / low over 20 candles on each side (known 20 candles later) is a level; the zone is a
 *     band of 0.5 × ATR(14) of the 4-hour chart from that extreme towards the inside. Broken zones are not thrown away: a broken
 *     support is a resistance now (the retest).
 *  2. Trend (4-hour): the last two pivot highs AND the last two pivot lows both lower = DOWN, both higher = UP, otherwise none.
 *  3. Entry: the Troika — three closed candles of one colour in a row, the run starting with them (a 4th/5th candle never signals) —
 *     on 5-minute candles AND on 1-hour candles, each a separate trade. It must go with the trend (SELL in a down trend, BUY in an up
 *     trend), start in a zone (its first candle opens inside the zone, or the entry price is inside it) and the last closed 4-hour
 *     candle must not have closed beyond the zone. Entry at the open of the 4th candle.
 *  4. Stop: beyond the FIRST candle of the Troika (its low for BUY, its high for SELL) by one price point.
 *  5. No take profit. The stop follows the steps of the Troika rules: step = average daily range of 8 days / 3; at step 1 the stop goes
 *     to the entry, at step 2 to the price of step 1, at step 3 to the price of step 2, and so on. The position is closed only by its stop.
 *  6. Positions pile up: every new Troika that qualifies opens one more (at most 10 at once). News stops new entries.
 */
import type { Candle } from './types';

export const ZT_M5_MS = 5 * 60 * 1000;
export const ZT_H1_MS = 60 * 60 * 1000;
export const ZT_H4_MS = 4 * 60 * 60 * 1000;
export const ZT_PIVOT = 20;
export const ZT_ZONE_ATR = 0.5;
export const ZT_ATR_PERIOD = 14;
export const ZT_STOP_BUFFER_POINTS = 1;
export const ZT_MAX_POSITIONS = 10;
/** Pivots kept per side, and how many 4-hour candles back a zone still counts. */
const KEEP_PIVOTS = 6;
const ZONE_AGE = 600;
/** The order is filled a moment after the candle closes; a signal older than this is not entered. */
const FRESH_MS = 60_000;
/** The 4-hour candles needed before any zone can exist. */
export const ZT_MIN_H4 = ZT_PIVOT * 2 + 2;

export type ZtDirection = 'BUY' | 'SELL';
export type ZtTimeframe = 'M5' | 'H1';
export type ZtTrend = 'UP' | 'DOWN' | null;

export interface ZtZone {
  kind: 'HIGH' | 'LOW';
  /** Open time of the pivot candle. */
  time: number;
  top: number;
  bottom: number;
}

export interface ZtAnalysis {
  trend: ZtTrend;
  zones: ZtZone[];
  /** The zone that holds the price now, if any. */
  zoneNow: ZtZone | null;
  atr4h: number | null;
  /** 5-minute and 1-hour troika in progress: the number of same-colour candles at the end (0..3) and their direction. */
  run: Record<ZtTimeframe, { direction: ZtDirection | null; count: number }>;
}

export interface ZtPosition {
  signalId: string;
  timeframe: ZtTimeframe;
  direction: ZtDirection;
  entryPrice: number;
  stopLoss: number;
  initialStopLoss: number;
  /** 0 = stop at the start; k >= 1 = step k reached (stop at the entry for 1, at step k-1 after that). */
  stage: number;
  step: number;
  dailySpeed: number;
  /** Open time of the first candle of the Troika. */
  signalTime: number;
  confirmationTime: number;
  zoneTop: number;
  zoneBottom: number;
}

export interface ZtState {
  positions: ZtPosition[];
  lastClosed: Record<ZtTimeframe, number | null>;
}

export type ZtEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: ZtPosition }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; stopLoss: number; stage: number }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'MANUAL'; direction: ZtDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface ZtInput {
  currentPrice: number;
  currentTime: number;
  /** Ascending candles of each timeframe (the last one may still be forming). 4-hour: at least ~600 for the zones. */
  m5: Candle[];
  h1: Candle[];
  h4: Candle[];
  /** Average daily range of the last 8 completed days (null = unknown: no new entries). */
  dailySpeed: number | null;
  paused?: boolean;
  newsBlocked?: boolean;
  /** Price points per 1.0 (the stop buffer is one point). */
  unit?: number;
}

export interface ZtOutput {
  currentPrice: number;
  newsBlocked: boolean;
  analysis: ZtAnalysis;
  positions: ZtPosition[];
  /** Sum of the open positions' profit in points. */
  pnlPoints: number | null;
  events: ZtEvent[];
  state: ZtState;
}

export function createZtState(): ZtState {
  return { positions: [], lastClosed: { M5: null, H1: null } };
}

/* ---------- 4-hour structure ---------- */

interface Structure {
  trend: ZtTrend;
  zones: ZtZone[];
  atr: number | null;
}

const cache = new Map<string, Structure>();

/** Forgets the remembered structures (the key is the last candle, so only changed history needs this: tests). */
export const clearZtCache = () => cache.clear();

function trueRangeMean(candles: Candle[], period: number): number | null {
  if (candles.length < period + 1) return null;
  let sum = 0;
  for (let i = candles.length - period; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return sum / period;
}

/** Zones and trend from the CLOSED 4-hour candles. */
export function h4Structure(closed: Candle[], pivot = ZT_PIVOT): Structure {
  const last = closed.at(-1);
  const key = last ? `${pivot}:${last.time}:${closed.length}` : '';
  const hit = key ? cache.get(key) : undefined;
  if (hit) return hit;

  const n = closed.length;
  const highs: { i: number; price: number }[] = [];
  const lows: { i: number; price: number }[] = [];
  for (let p = Math.max(pivot, n - ZONE_AGE); p < n - pivot; p++) {
    let isHigh = true;
    let isLow = true;
    for (let m = 1; m <= pivot && (isHigh || isLow); m++) {
      if (!(closed[p].high > closed[p - m].high && closed[p].high >= closed[p + m].high)) isHigh = false;
      if (!(closed[p].low < closed[p - m].low && closed[p].low <= closed[p + m].low)) isLow = false;
    }
    if (isHigh) highs.push({ i: p, price: closed[p].high });
    if (isLow) lows.push({ i: p, price: closed[p].low });
  }
  const atr = trueRangeMean(closed, ZT_ATR_PERIOD);
  const width = atr === null ? 0 : atr * ZT_ZONE_ATR;
  const zones: ZtZone[] = [
    ...highs.slice(-KEEP_PIVOTS).map((h): ZtZone => ({ kind: 'HIGH', time: closed[h.i].time, top: h.price, bottom: h.price - width })),
    ...lows.slice(-KEEP_PIVOTS).map((l): ZtZone => ({ kind: 'LOW', time: closed[l.i].time, top: l.price + width, bottom: l.price })),
  ];
  let trend: ZtTrend = null;
  if (highs.length >= 2 && lows.length >= 2) {
    const [h0, h1] = highs.slice(-2);
    const [l0, l1] = lows.slice(-2);
    if (h1.price < h0.price && l1.price < l0.price) trend = 'DOWN';
    else if (h1.price > h0.price && l1.price > l0.price) trend = 'UP';
  }
  const result: Structure = { trend, zones, atr };
  if (cache.size > 64) cache.clear();
  if (key) cache.set(key, result);
  return result;
}

/* ---------- the Troika ---------- */

interface Troika {
  direction: ZtDirection;
  /** Open time and open price of the first candle. */
  startTime: number;
  startOpen: number;
  firstLow: number;
  firstHigh: number;
}

const colour = (c: Candle): 'UP' | 'DOWN' | null => (c.close > c.open ? 'UP' : c.close < c.open ? 'DOWN' : null);

/** The run of same-colour candles at the end of `closed`: its colour and length. */
function endRun(closed: Candle[]): { dir: 'UP' | 'DOWN' | null; count: number } {
  const last = closed.at(-1);
  const dir = last ? colour(last) : null;
  if (!dir) return { dir: null, count: 0 };
  let count = 0;
  for (let i = closed.length - 1; i >= 0 && colour(closed[i]) === dir; i--) count++;
  return { dir, count };
}

/** A Troika has just completed: the run of one colour is exactly three candles long. */
export function troikaAt(closed: Candle[]): Troika | null {
  const run = endRun(closed);
  if (!run.dir || run.count !== 3) return null;
  const first = closed[closed.length - 3];
  return { direction: run.dir === 'UP' ? 'BUY' : 'SELL', startTime: first.time, startOpen: first.open, firstLow: first.low, firstHigh: first.high };
}

const inside = (z: ZtZone, price: number) => price >= z.bottom && price <= z.top;

/** What the screens show. */
export function analyzeZt(input: Pick<ZtInput, 'currentPrice' | 'currentTime' | 'm5' | 'h1' | 'h4'>): ZtAnalysis {
  const closed4 = input.h4.filter((c) => c.time + ZT_H4_MS <= input.currentTime);
  const s = closed4.length >= ZT_MIN_H4 ? h4Structure(closed4) : { trend: null as ZtTrend, zones: [] as ZtZone[], atr: null };
  const run = (candles: Candle[], ms: number) => {
    const r = endRun(candles.filter((c) => c.time + ms <= input.currentTime));
    return { direction: r.dir === null ? null : r.dir === 'UP' ? ('BUY' as const) : ('SELL' as const), count: Math.min(3, r.count) };
  };
  return {
    trend: s.trend,
    zones: s.zones,
    zoneNow: s.zones.find((z) => inside(z, input.currentPrice)) ?? null,
    atr4h: s.atr,
    run: { M5: run(input.m5, ZT_M5_MS), H1: run(input.h1, ZT_H1_MS) },
  };
}

/* ---------- positions ---------- */

export const ztPnl = (position: Pick<ZtPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: ZtPosition, reason: 'STOP_LOSS' | 'MANUAL', price: number, time: number): ZtEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: ztPnl(position, price) };
}

/** Where the stop stands once step `stage` has been reached. */
export const ztStopAt = (position: Pick<ZtPosition, 'direction' | 'entryPrice' | 'step'>, stage: number) => position.entryPrice + (position.direction === 'BUY' ? 1 : -1) * (stage - 1) * position.step;

function manage(position: ZtPosition, price: number, time: number, events: ZtEvent[]): ZtPosition | null {
  const buy = position.direction === 'BUY';
  if (buy ? price <= position.stopLoss : price >= position.stopLoss) {
    events.push(closedEvent(position, 'STOP_LOSS', price, time));
    return null;
  }
  const reached = Math.floor(ztPnl(position, price) / position.step);
  if (reached > position.stage && reached >= 1) {
    const stopLoss = ztStopAt(position, reached);
    events.push({ type: 'STOP_LOSS_MOVED', signalId: position.signalId, stopLoss, stage: reached });
    return { ...position, stage: reached, stopLoss };
  }
  return position;
}

function newPosition(timeframe: ZtTimeframe, troika: Troika, zone: ZtZone, price: number, time: number, dailySpeed: number, unit: number): ZtPosition | null {
  const buy = troika.direction === 'BUY';
  const stop = buy ? troika.firstLow - ZT_STOP_BUFFER_POINTS * unit : troika.firstHigh + ZT_STOP_BUFFER_POINTS * unit;
  // A gap through the first candle's extreme would put the stop on the wrong side of the entry: no trade.
  if ((buy ? price - stop : stop - price) <= 0) return null;
  return {
    signalId: `${timeframe}-${troika.startTime}-${troika.direction}`,
    timeframe,
    direction: troika.direction,
    entryPrice: price,
    stopLoss: stop,
    initialStopLoss: stop,
    stage: 0,
    step: dailySpeed / 3,
    dailySpeed,
    signalTime: troika.startTime,
    confirmationTime: time,
    zoneTop: zone.top,
    zoneBottom: zone.bottom,
  };
}

/** The entry a freshly closed candle of `timeframe` gives, if it passes the zone and trend rules. */
export function detectZtEntry(_timeframe: ZtTimeframe, closed: Candle[], structure: Structure, closed4: Candle[], price: number): { troika: Troika; zone: ZtZone } | null {
  const troika = troikaAt(closed);
  if (!troika || !structure.trend) return null;
  if ((structure.trend === 'DOWN') !== (troika.direction === 'SELL')) return null;
  const lastClose = closed4.at(-1)?.close;
  if (lastClose === undefined) return null;
  const sell = troika.direction === 'SELL';
  // The troika starts in a zone (the first candle opens in it, or the entry price is in it) that the last 4-hour candle did not close beyond.
  const zone = structure.zones.find((z) => (inside(z, troika.startOpen) || inside(z, price)) && (sell ? lastClose <= z.top : lastClose >= z.bottom));
  return zone ? { troika, zone } : null;
}

export function stepZonaTroyka(state: ZtState, input: ZtInput): { state: ZtState; output: ZtOutput } {
  const { currentPrice, currentTime } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const unit = input.unit ?? 1;
  const events: ZtEvent[] = [];
  const positions: ZtPosition[] = [];
  for (const p of state.positions) {
    const next = manage(p, currentPrice, currentTime, events);
    if (next) positions.push(next);
  }
  const lastClosed = { ...state.lastClosed };

  const closed4 = input.h4.filter((c) => c.time + ZT_H4_MS <= currentTime);
  const structure = closed4.length >= ZT_MIN_H4 ? h4Structure(closed4) : null;
  for (const [timeframe, candles, ms] of [['H1', input.h1, ZT_H1_MS], ['M5', input.m5, ZT_M5_MS]] as const) {
    const closed = candles.filter((c) => c.time + ms <= currentTime);
    const newest = closed.at(-1)?.time ?? null;
    // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
    const fresh = lastClosed[timeframe] !== null && newest !== null && newest > lastClosed[timeframe]!;
    if (newest !== null) lastClosed[timeframe] = newest;
    if (!fresh || !structure || input.paused || newsBlocked || input.dailySpeed === null || !(input.dailySpeed > 0)) continue;
    if (currentTime - (newest! + ms) >= FRESH_MS) continue;
    if (positions.length >= ZT_MAX_POSITIONS) continue;
    const hit = detectZtEntry(timeframe, closed, structure, closed4, currentPrice);
    if (!hit) continue;
    const position = newPosition(timeframe, hit.troika, hit.zone, currentPrice, currentTime, input.dailySpeed, unit);
    if (!position || positions.some((p) => p.signalId === position.signalId)) continue;
    positions.push(position);
    events.push({ type: 'SIGNAL_CONFIRMED', signalId: position.signalId, position });
  }

  const nextState: ZtState = { positions, lastClosed };
  return {
    state: nextState,
    output: {
      currentPrice,
      newsBlocked,
      analysis: analyzeZt(input),
      positions,
      pnlPoints: positions.length > 0 ? positions.reduce((sum, p) => sum + ztPnl(p, currentPrice), 0) : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price: one position by its id, or all of them. */
export function closeZtPosition(state: ZtState, signalId: string | null, currentPrice: number, currentTime: number): { state: ZtState; events: ZtEvent[] } {
  const events: ZtEvent[] = [];
  const positions = state.positions.filter((p) => {
    if (signalId !== null && p.signalId !== signalId) return true;
    events.push(closedEvent(p, 'MANUAL', currentPrice, currentTime));
    return false;
  });
  return { state: { ...state, positions }, events };
}
