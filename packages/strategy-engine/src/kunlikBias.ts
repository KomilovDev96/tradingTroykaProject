/**
 * «Kunlik Bias» (Daily Bias, the three-floor model) — the anonymous author's lesson turned into exact rules. Pure like the
 * other engines: no I/O, no clocks; the caller carries KunlikBiasState between ticks.
 *
 *  Floor 1 — D1, «where?». The bias of the day (BUY described, SELL is the exact mirror):
 *     the previous day is bearish and made a low `Low1`; today's shadow went under `Low1` (liquidity taken) while the price
 *     is back above `Low1`. Then the day is expected to go up.
 *  Floor 2 — H1, «when?». The shadow must be worked off: take the range from today's extreme (the bottom of the shadow)
 *     to the previous day's high (the structure); its middle is the equilibrium EQ. A closed 1-hour candle after the extreme
 *     must close above EQ (below for SELL); the price may then come back to the POI. A shadow deeper than `maxShadowAtr`
 *     daily ATRs has used up the move: skipped. The setup is dead when the price already reached the structure.
 *  Floor 3 — M15, «from where?». The POI is the 15-minute candle that made today's extreme (its wick down and its body).
 *     Entry on a freshly closed 15-minute candle: a falling series (at least `seriesMin` bearish candles among the
 *     `seriesLookback` before it, the net move down) → the candle touched the POI (low ≤ top of the POI) → it is bullish
 *     and closed above the POI. Stop under the POI, target the previous day's high; at least `minRr` risks.
 *
 *  A new low under the POI (the candle that makes it is the new POI) cancels the wait: the next retest of the new POI counts.
 *  One position at a time, one entry per direction per day, no entry while important news is due (the caller says so).
 */
import type { Candle } from './types';
import { zsAtr } from './zonaSham';

export const KB_M15_MS = 15 * 60 * 1000;
export const KB_H1_MS = 60 * 60 * 1000;
export const KB_D1_MS = 24 * 60 * 60 * 1000;

const FRESH_M15_MS = 30_000;
const MIN_BODY = 0.4;

export type KbDirection = 'BUY' | 'SELL';

export interface KbConfig {
  /** The shadow (previous low − today's low) may be at most this many daily ATRs. */
  maxShadowAtr: number;
  seriesMin: number;
  seriesLookback: number;
  /** Stop distance under the POI, in 15-minute ATRs. */
  slBufferAtr: number;
  minRr: number;
}

export const DEFAULT_KB_CONFIG: KbConfig = { maxShadowAtr: 1, seriesMin: 3, seriesLookback: 5, slBufferAtr: 0.3, minRr: 1.5 };

/** The point of interest: the candle that made the extreme of the day. */
export interface KbPoi {
  time: number;
  /** The extreme itself (the bottom of the shadow for BUY, its top for SELL). */
  extreme: number;
  /** The far side of the zone: top of the body for BUY, bottom of the body for SELL. */
  edge: number;
}

export interface KbBias {
  direction: KbDirection;
  /** Start of the day (UTC) the bias is for, and the open time of the previous daily candle. */
  dayStart: number;
  prevTime: number;
  /** Low1 (BUY) or High1 (SELL) of the previous day: the liquidity that was taken. */
  sweepLevel: number;
  /** Today's extreme: the bottom (BUY) or top (SELL) of the shadow. */
  extreme: number;
  /** The structure the move travels to: previous day's high (BUY) or low (SELL). */
  structure: number;
  /** Equilibrium: the middle of extreme…structure. */
  eq: number;
  /** Depth of the shadow past the swept level and the limit it is checked against (0 = no limit, ATR unknown). */
  shadow: number;
  shadowLimit: number;
  shadowOk: boolean;
  /** A closed 1-hour candle after the extreme closed on the right side of EQ. */
  shadowDone: boolean;
  /** The price has already reached the structure. */
  exhausted: boolean;
  poi: KbPoi | null;
}

export interface KbSetup {
  direction: KbDirection;
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
}

export interface KbPosition {
  signalId: string;
  direction: KbDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  confirmationTime: number;
}

export type KbPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

/** How close an entry is: [bias with a normal shadow, EQ passed on H1, series into the POI, candle closed away from it, reward ≥ minRr]. */
export interface KbWatch {
  direction: KbDirection;
  done: [boolean, boolean, boolean, boolean, boolean];
}

export interface KbAnalysis {
  bias: KbBias | null;
  watch: KbWatch;
}

export type KbEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: KbPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: KbDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface KunlikBiasState {
  activePosition: KbPosition | null;
  lastM15: number | null;
  lastPrice: number | null;
  /** The day and side of the last entry: one entry per direction per day. */
  lastEntry: { direction: KbDirection; day: number } | null;
}

export interface KunlikBiasInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute, 1-hour and daily candles, ascending (the last one may still be forming). */
  m15: Candle[];
  h1: Candle[];
  d1: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  config?: Partial<KbConfig>;
}

export interface KunlikBiasOutput {
  currentPrice: number;
  phase: KbPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: KbAnalysis;
  position: KbPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: KbEvent[];
  state: KunlikBiasState;
}

export function createKunlikBiasState(): KunlikBiasState {
  return { activePosition: null, lastM15: null, lastPrice: null, lastEntry: null };
}

const sign = (d: KbDirection) => (d === 'BUY' ? 1 : -1);
const configOf = (input: { config?: Partial<KbConfig> }): KbConfig => ({ ...DEFAULT_KB_CONFIG, ...input.config });
const dayStartOf = (time: number) => Math.floor(time / KB_D1_MS) * KB_D1_MS;
const bearish = (c: Candle) => c.close < c.open;

/**
 * The bias of the day at `now`, or null when the previous day and today do not make the sweep. `m15` carries today's
 * extremes (it may end with the forming candle), `h1` must hold closed candles only.
 */
export function kbBias(d1: Candle[], m15: Candle[], h1: Candle[], price: number, now: number, config: KbConfig): KbBias | null {
  const dayStart = dayStartOf(now);
  const closedDaily = d1.filter((c) => c.time + KB_D1_MS <= now && c.time < dayStart);
  const prev = closedDaily.at(-1);
  if (!prev) return null;
  const today = m15.filter((c) => c.time >= dayStart && c.time <= now);
  if (today.length === 0) return null;

  const direction: KbDirection = bearish(prev) ? 'BUY' : 'SELL';
  if (prev.close === prev.open) return null;
  const s = sign(direction);
  const sweepLevel = direction === 'BUY' ? prev.low : prev.high;
  const extreme = direction === 'BUY' ? Math.min(...today.map((c) => c.low)) : Math.max(...today.map((c) => c.high));
  // Liquidity taken (the shadow went past the level) and the price is back on the inner side of it.
  if (!(s * extreme < s * sweepLevel) || !(s * price > s * sweepLevel)) return null;

  const structure = direction === 'BUY' ? prev.high : prev.low;
  const eq = (extreme + structure) / 2;
  const shadow = Math.abs(sweepLevel - extreme);
  const atr = zsAtr(closedDaily);
  const shadowLimit = atr > 0 ? atr * config.maxShadowAtr : 0;
  const shadowOk = shadowLimit === 0 || shadow <= shadowLimit;
  const exhausted = s * price >= s * structure;

  // The POI: the 15-minute candle that made the extreme (the first one when several did).
  const holder = today.find((c) => (direction === 'BUY' ? c.low : c.high) === extreme);
  // The shadow is worked off once a closed 1-hour candle after the extreme closed beyond EQ.
  const shadowDone = !!holder && h1.some((c) => c.time >= dayStart && c.time + KB_H1_MS <= now && c.time + KB_H1_MS > holder.time && s * c.close > s * eq);
  let poi: KbPoi | null = null;
  if (holder) {
    const atr15 = zsAtr(m15.filter((c) => c.time <= now));
    const body = direction === 'BUY' ? Math.max(holder.open, holder.close) : Math.min(holder.open, holder.close);
    const minEdge = extreme + s * 0.25 * atr15;
    poi = { time: holder.time, extreme, edge: s * body >= s * minEdge ? body : minEdge };
  }
  return { direction, dayStart, prevTime: prev.time, sweepLevel, extreme, structure, eq, shadow, shadowLimit, shadowOk, shadowDone, exhausted, poi };
}

/** The series → touch → closed-away check on the candle that has just closed (`m15` ends with it). */
export function kbCandleChecks(bias: KbBias, m15: Candle[], config: KbConfig): { series: boolean; touched: boolean; away: boolean } {
  const c = m15.at(-1);
  const poi = bias.poi;
  if (!c || !poi || c.time <= poi.time) return { series: false, touched: false, away: false };
  const s = sign(bias.direction);
  const before = m15.slice(-1 - config.seriesLookback, -1);
  const against = before.filter((x) => (bias.direction === 'BUY' ? bearish(x) : x.close > x.open)).length;
  const net = before.length > 0 ? s * (before[0].open - before[before.length - 1].close) : 0;
  const series = before.length >= config.seriesMin && against >= config.seriesMin && net > 0;
  const touched = s * (bias.direction === 'BUY' ? c.low : c.high) <= s * poi.edge;
  const range = c.high - c.low;
  const body = Math.abs(c.close - c.open);
  const mine = bias.direction === 'BUY' ? c.close > c.open : c.close < c.open;
  const away = mine && range > 0 && body >= MIN_BODY * range && s * c.close > s * poi.edge;
  return { series, touched, away };
}

/** The entry for the candle that has just closed, or null. `price` is where the order is filled. */
export function detectKbSetup(bias: KbBias, m15: Candle[], price: number, config: KbConfig): KbSetup | null {
  const c = m15.at(-1);
  const poi = bias.poi;
  if (!c || !poi || !bias.shadowOk || !bias.shadowDone || bias.exhausted) return null;
  const checks = kbCandleChecks(bias, m15, config);
  if (!checks.series || !checks.touched || !checks.away) return null;
  const s = sign(bias.direction);
  const stopLoss = poi.extreme - s * config.slBufferAtr * zsAtr(m15);
  const takeProfit = bias.structure;
  const risk = s * (price - stopLoss);
  const reward = s * (takeProfit - price);
  if (risk <= 0 || reward <= 0 || reward / risk < config.minRr) return null;
  return { direction: bias.direction, signalTime: c.time, entry: price, stopLoss, takeProfit, riskReward: reward / risk };
}

function watchOf(bias: KbBias | null, m15: Candle[], price: number, config: KbConfig): KbWatch {
  if (!bias) return { direction: 'BUY', done: [false, false, false, false, false] };
  const checks = kbCandleChecks(bias, m15, config);
  const s = sign(bias.direction);
  const poi = bias.poi;
  let enough = false;
  if (poi) {
    const stop = poi.extreme - s * config.slBufferAtr * zsAtr(m15);
    const risk = s * (price - stop);
    enough = risk > 0 && (s * (bias.structure - price)) / risk >= config.minRr;
  }
  return { direction: bias.direction, done: [bias.shadowOk, bias.shadowDone && !bias.exhausted, checks.series && checks.touched, checks.away, enough] };
}

/** Everything the screens need, without stepping the position. */
export function analyzeKunlikBias(input: KunlikBiasInput): KbAnalysis {
  const config = configOf(input);
  const m15 = input.m15.filter((c) => c.time + KB_M15_MS <= input.currentTime);
  const h1 = input.h1.filter((c) => c.time + KB_H1_MS <= input.currentTime);
  const bias = kbBias(input.d1, input.m15, h1, input.currentPrice, input.currentTime, config);
  return { bias, watch: watchOf(bias, m15, input.currentPrice, config) };
}

/* ---------- position ---------- */

export const kbPnl = (position: Pick<KbPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: KbPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): KbEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: kbPnl(position, price) };
}

export function stepKunlikBias(state: KunlikBiasState, input: KunlikBiasInput): { state: KunlikBiasState; output: KunlikBiasOutput } {
  const { currentPrice, currentTime } = input;
  const config = configOf(input);
  const newsBlocked = input.newsBlocked ?? false;
  const events: KbEvent[] = [];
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

  const m15 = input.m15.filter((c) => c.time + KB_M15_MS <= currentTime);
  const h1 = input.h1.filter((c) => c.time + KB_H1_MS <= currentTime);
  const bias = kbBias(input.d1, input.m15, h1, currentPrice, currentTime, config);

  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const newest = m15.at(-1)?.time ?? null;
  const fresh = lastM15 !== null && newest !== null && newest > lastM15 && currentTime - (newest + KB_M15_MS) < FRESH_M15_MS;
  if (newest !== null) lastM15 = newest;

  const analysis: KbAnalysis = { bias, watch: watchOf(bias, m15, currentPrice, config) };

  if (!activePosition && !closedThisTick && !input.paused && !newsBlocked && fresh && bias && m15.length >= 20) {
    const found = detectKbSetup(bias, m15, currentPrice, config);
    if (found && !(lastEntry && lastEntry.direction === found.direction && lastEntry.day === bias.dayStart)) {
      activePosition = {
        signalId: `${found.signalTime}-${found.direction}`,
        direction: found.direction,
        entryPrice: currentPrice,
        stopLoss: found.stopLoss,
        takeProfit: found.takeProfit,
        signalTime: found.signalTime,
        confirmationTime: currentTime,
      };
      lastEntry = { direction: found.direction, day: bias.dayStart };
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
    }
  }

  const nextState: KunlikBiasState = { activePosition, lastM15, lastPrice: currentPrice, lastEntry };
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
      pnlPoints: activePosition ? kbPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeKbPosition(state: KunlikBiasState, currentPrice: number, currentTime: number): { state: KunlikBiasState; event: KbEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
