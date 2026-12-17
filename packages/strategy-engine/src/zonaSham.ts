/**
 * «Zona + Sham» (zone + candle) — the lesson of Brokers Killers turned into exact rules. Pure like the other engines:
 * no I/O, no clocks; the caller carries ZonaShamState between ticks. Shares nothing with them.
 *
 * Trend → zones → candle at the zone. Two ways to trade the same zones:
 *  - DAY (30-minute candles): price comes to a zone, a candle signal closes there, the NEXT candle is the entry.
 *    Stop = the far end of the signal candle(s), target = the opposite zone.
 *  - SCALP (5-minute): price touches a zone, the entry is at once, no candle needed.
 *    Stop = just beyond the far edge of the zone, target = the opposite zone.
 *
 * The lesson is drawn by eye; this is how it is made exact:
 *  - trend: the DAILY swings. Higher highs and higher lows = UP, lower both = DOWN, anything else = RANGE.
 *    A BUY is not taken against a DOWN trend, a SELL not against an UP trend (RANGE allows both);
 *  - zones are built on 30-minute candles from the candle BODIES (not the shadows): pivots (a pivot beats
 *    ZS_STRENGTH candles on each side) lying within 0.6·ATR of each other form one rectangle with at least two
 *    touches. GLOBAL zones look at the last 300 candles, LOCAL ones (the flat inside) at the last 48. A level that was
 *    broken by an impulse (a close ≥ 1 ATR beyond it) is a zone too, with one touch. A zone below the price is support,
 *    above it resistance, so a broken resistance becomes support by itself, and zones are rebuilt as the highs renew;
 *  - candles (BUY, SELL is the exact mirror): hammer, inverted hammer, bullish engulfing, bullish harami, piercing
 *    line, morning doji star; for SELL also shooting star, hanging man, bearish engulfing, bearish harami, dark cloud
 *    cover, evening doji star;
 *  - no new entry while important news is due (the caller says so).
 */
import type { Candle } from './types';

export const ZS_DAY_MS = 30 * 60 * 1000;
export const ZS_SCALP_MS = 5 * 60 * 1000;
export const ZS_STRENGTH = 3;
const GLOBAL_LOOKBACK = 300;
const LOCAL_LOOKBACK = 48;
const CLUSTER_ATR = 0.6;
const ZONE_MIN_ATR = 0.2;
const BROKEN_ATR = 1;
const ATR_PERIOD = 14;
/** Target must be at least this many risks away, or the trade is not worth its spread. */
export const ZS_MIN_RR = 1.5;
/** The order is filled a moment after the signal; this much of the reward:risk must still be there. */
const FILL_RR = 1.2;
/** Scalp stop: this part of the 30-minute ATR beyond the zone. */
const SCALP_BUFFER_ATR = 0.15;
const PATTERN_MIN_ATR = 0.5;
const SCALP_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const DAILY_LOOKBACK = 60;

export type ZsVariant = 'DAY' | 'SCALP';
export type ZsTrend = 'UP' | 'DOWN' | 'RANGE';

export interface ZsZone {
  top: number;
  bottom: number;
  touches: number;
  /** Time of the oldest pivot in it: where the rectangle starts. */
  since: number;
  scope: 'GLOBAL' | 'LOCAL';
  /** A single level that an impulse broke through (it now works from the other side). */
  broken: boolean;
}

export type ZsPattern =
  | 'HAMMER' | 'INVERTED_HAMMER' | 'BULLISH_ENGULFING' | 'BULLISH_HARAMI' | 'PIERCING_LINE' | 'MORNING_DOJI_STAR'
  | 'SHOOTING_STAR' | 'HANGING_MAN' | 'BEARISH_ENGULFING' | 'BEARISH_HARAMI' | 'DARK_CLOUD_COVER' | 'EVENING_DOJI_STAR'
  | 'TWEEZER_BOTTOM' | 'TWEEZER_TOP' | 'THREE_SOLDIERS' | 'THREE_CROWS';

export interface ZsSetup {
  variant: ZsVariant;
  direction: 'BUY' | 'SELL';
  /** Open time of the candle that completed the pattern (DAY) or of the touch (SCALP). */
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  zone: ZsZone;
  pattern: ZsPattern | null;
  riskReward: number;
}

export interface ZsPosition {
  signalId: string;
  variant: ZsVariant;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  zoneTop: number;
  zoneBottom: number;
  confirmationTime: number;
  /** Unknown for a position restored from the database. */
  pattern: ZsPattern | null;
  scope: 'GLOBAL' | 'LOCAL' | null;
}

export type ZsPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface ZonaShamState {
  activePosition: ZsPosition | null;
  lastClosedDayTime: number | null;
  lastPrice: number | null;
  /** The last scalp entry: the same zone is not entered again for a while. */
  lastScalp: { key: string; time: number } | null;
  /** Zones and trend only change when a 30-minute or a daily candle closes: kept between ticks. */
  cache: { key: string; zones: ZsZone[]; trend: ZsTrend } | null;
}

/** How close an entry is at the nearest zone: [zone found, price at it, trend allows, candle (DAY), target ≥ 1.5× risk]. */
export interface ZsWatch {
  direction: 'BUY' | 'SELL';
  zone: ZsZone | null;
  done: [boolean, boolean, boolean, boolean, boolean];
}

export interface ZsAnalysis {
  trend: ZsTrend;
  zones: ZsZone[];
  watch: ZsWatch;
}

export type ZsEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: ZsPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: 'BUY' | 'SELL'; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface ZonaShamInput {
  currentPrice: number;
  currentTime: number;
  /** 30-minute candles, ascending, open times aligned to the half hour (the last one may still be forming). */
  m30: Candle[];
  /** Daily candles, ascending (the last one may still be forming). */
  daily: Candle[];
  /** 5-minute candles, ascending (the last one may still be forming): lets SCALP also enter on a signal candle in a zone. */
  m5?: Candle[];
  paused?: boolean;
  /** Important news is due or just out: no new entry. */
  newsBlocked?: boolean;
  /** Which variants may open a position (both when omitted). */
  variants?: readonly ZsVariant[];
}

export interface ZonaShamOutput {
  currentPrice: number;
  phase: ZsPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: ZsAnalysis;
  position: ZsPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: ZsEvent[];
  state: ZonaShamState;
}

export function createZonaShamState(): ZonaShamState {
  return { activePosition: null, lastClosedDayTime: null, lastPrice: null, lastScalp: null, cache: null };
}

/* ---------- building blocks ---------- */

export interface Swing {
  index: number;
  time: number;
  /** The extreme of the whole candle (shadow). */
  extreme: number;
  /** The extreme of the body: this is what the zone is built from. */
  body: number;
}

export function swings(candles: Candle[], kind: 'high' | 'low', strength = ZS_STRENGTH): Swing[] {
  const out: Swing[] = [];
  for (let j = strength; j + strength < candles.length; j++) {
    const v = candles[j][kind];
    let pivot = true;
    for (let m = 1; m <= strength && pivot; m++) {
      if (kind === 'high' ? !(v > candles[j - m].high && v >= candles[j + m].high) : !(v < candles[j - m].low && v <= candles[j + m].low)) pivot = false;
    }
    if (pivot) out.push({ index: j, time: candles[j].time, extreme: v, body: kind === 'high' ? Math.max(candles[j].open, candles[j].close) : Math.min(candles[j].open, candles[j].close) });
  }
  return out;
}

export function zsAtr(candles: Candle[], period = ATR_PERIOD): number {
  const from = Math.max(1, candles.length - period);
  let sum = 0;
  for (let i = from; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    sum += Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - prev), Math.abs(candles[i].low - prev));
  }
  return candles.length > from ? sum / (candles.length - from) : 0;
}

/** Zones of one lookback on 30-minute candles (all closed). */
function zonesOf(candles: Candle[], scope: 'GLOBAL' | 'LOCAL', atr: number, strength: number): ZsZone[] {
  const recent = candles.slice(-(scope === 'GLOBAL' ? GLOBAL_LOOKBACK : LOCAL_LOOKBACK));
  if (atr <= 0 || recent.length < 2 * strength + 2) return [];
  const highs = swings(recent, 'high', strength);
  const lows = swings(recent, 'low', strength);
  const points = [...highs.map((s) => ({ ...s, side: 'high' as const })), ...lows.map((s) => ({ ...s, side: 'low' as const }))].sort((a, b) => a.body - b.body);
  const zones: ZsZone[] = [];
  for (let i = 0; i < points.length; ) {
    let j = i + 1;
    // Measured from the first point, so a chain of near points can't grow into a huge zone.
    while (j < points.length && points[j].body - points[i].body <= CLUSTER_ATR * atr) j++;
    const group = points.slice(i, j);
    i = j;
    let broken = false;
    if (group.length < 2) {
      // One level counts when an impulse went through it: a close far beyond, after the pivot.
      const p = group[0];
      const later = recent.slice(p.index + 1);
      broken = later.some((c) => (p.side === 'high' ? c.close >= p.extreme + BROKEN_ATR * atr : c.close <= p.extreme - BROKEN_ATR * atr));
      if (!broken) continue;
    }
    const pad = Math.max(0, ZONE_MIN_ATR * atr - (group[group.length - 1].body - group[0].body)) / 2;
    zones.push({ bottom: group[0].body - pad, top: group[group.length - 1].body + pad, touches: group.length, since: Math.min(...group.map((p) => p.time)), scope, broken });
  }
  return zones;
}

/** Global zones plus the local ones that are not already inside a global one. */
export function findZsZones(m30: Candle[]): ZsZone[] {
  const atr = zsAtr(m30);
  const global = zonesOf(m30, 'GLOBAL', atr, ZS_STRENGTH);
  const local = zonesOf(m30, 'LOCAL', atr, 2).filter((l) => !global.some((g) => l.bottom <= g.top && l.top >= g.bottom));
  return [...global, ...local].sort((a, b) => a.bottom - b.bottom);
}

export function findZsTrend(daily: Candle[]): ZsTrend {
  const recent = daily.slice(-DAILY_LOOKBACK);
  const highs = swings(recent, 'high', 2).slice(-2);
  const lows = swings(recent, 'low', 2).slice(-2);
  if (highs.length < 2 || lows.length < 2) return 'RANGE';
  const upHighs = highs[1].extreme > highs[0].extreme;
  const upLows = lows[1].extreme > lows[0].extreme;
  return upHighs && upLows ? 'UP' : !upHighs && !upLows ? 'DOWN' : 'RANGE';
}

/** Mirror a candle series (prices negated, high/low swapped) so SELL is found by the BUY code. */
export function mirror(candles: Candle[]): Candle[] {
  return candles.map((c) => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close }));
}
export const flipZone = (z: ZsZone): ZsZone => ({ ...z, top: -z.bottom, bottom: -z.top });

const body = (c: Candle) => Math.abs(c.close - c.open);
const range = (c: Candle) => c.high - c.low;
const upperShadow = (c: Candle) => c.high - Math.max(c.open, c.close);
const lowerShadow = (c: Candle) => Math.min(c.open, c.close) - c.low;

/** Shapes in BUY space. Mirrored they are the SELL ones: HAMMER → shooting star, INVERTED_HAMMER → hanging man, PIERCING → dark cloud cover. */
export type Shape = 'HAMMER' | 'INVERTED_HAMMER' | 'ENGULFING' | 'HARAMI' | 'PIERCING' | 'DOJI_STAR' | 'TWEEZER' | 'SOLDIERS';

/**
 * A hammer is a bottom signal (the cheat sheet: "appears in a downtrend"): the candle's low must be at the low of the last five
 * candles (within a tenth of its range). After a rise the same shape is a hanging man, not a buy. In SELL space (mirrored) the same
 * check says the shooting star / hanging man stands at a top.
 */
function atFallLow(candles: Candle[], i: number): boolean {
  if (i < 5) return true;
  return candles[i].low <= Math.min(...candles.slice(i - 5, i).map((x) => x.low)) + 0.1 * range(candles[i]);
}

export function shapeAt(candles: Candle[], i: number): { shape: Shape; span: number } | null {
  const c = candles[i];
  const p = candles[i - 1];
  const pp = candles[i - 2];
  if (!c || !p || range(c) <= 0) return null;
  const up = c.close > c.open;
  const prevDown = p.close < p.open;
  if (pp && pp.close < pp.open && body(pp) >= 0.5 * range(pp) && body(p) <= 0.1 * range(p) && up && c.close > (pp.open + pp.close) / 2) return { shape: 'DOJI_STAR', span: 3 };
  // Three white soldiers: three rising candles with real bodies, each opening inside the previous body and closing higher (mirrored: three black crows).
  if (pp && up && p.close > p.open && pp.close > pp.open && [c, p, pp].every((x) => body(x) >= 0.5 * range(x)) && c.close > p.close && p.close > pp.close && c.open >= p.open && c.open <= p.close && p.open >= pp.open && p.open <= pp.close) return { shape: 'SOLDIERS', span: 3 };
  if (prevDown && up && c.open <= p.close + 0.05 * body(p) && c.close >= p.open && body(c) > body(p)) return { shape: 'ENGULFING', span: 2 };
  // A big falling candle with a small one inside its body: the fall is losing its strength.
  if (prevDown && body(p) >= 0.5 * range(p) && c.close >= c.open && Math.max(c.open, c.close) <= p.open && Math.min(c.open, c.close) >= p.close && body(c) <= 0.6 * body(p)) return { shape: 'HARAMI', span: 2 };
  if (lowerShadow(c) >= 2 * body(c) && lowerShadow(c) >= 2 * upperShadow(c) && upperShadow(c) <= 0.25 * range(c) && atFallLow(candles, i)) return { shape: 'HAMMER', span: 1 };
  if (upperShadow(c) >= 2 * body(c) && upperShadow(c) >= 2 * lowerShadow(c) && lowerShadow(c) <= 0.25 * range(c) && atFallLow(candles, i)) return { shape: 'INVERTED_HAMMER', span: 1 };
  if (prevDown && body(p) >= 0.5 * range(p) && up && c.open <= p.close + 0.1 * body(p) && c.close > (p.open + p.close) / 2 && c.close < p.open) return { shape: 'PIERCING', span: 2 };
  // Tweezer bottom: a falling candle, then a rising one with the same low and an open where the first closed; both have a real body.
  // (The page gives no tolerance: the lows may differ by 10% of the larger range, the open by 25% of the larger body.)
  if (prevDown && up && body(p) >= 0.3 * range(p) && body(c) >= 0.3 * range(c) && Math.abs(c.low - p.low) <= 0.1 * Math.max(range(p), range(c)) && Math.abs(c.open - p.close) <= 0.25 * Math.max(body(p), body(c)) && c.close > p.close) return { shape: 'TWEEZER', span: 2 };
  return null;
}

export const BUY_NAMES: Record<Shape, ZsPattern> = { HAMMER: 'HAMMER', INVERTED_HAMMER: 'INVERTED_HAMMER', ENGULFING: 'BULLISH_ENGULFING', HARAMI: 'BULLISH_HARAMI', PIERCING: 'PIERCING_LINE', DOJI_STAR: 'MORNING_DOJI_STAR', TWEEZER: 'TWEEZER_BOTTOM', SOLDIERS: 'THREE_SOLDIERS' };
export const SELL_NAMES: Record<Shape, ZsPattern> = { HAMMER: 'SHOOTING_STAR', INVERTED_HAMMER: 'HANGING_MAN', ENGULFING: 'BEARISH_ENGULFING', HARAMI: 'BEARISH_HARAMI', PIERCING: 'DARK_CLOUD_COVER', DOJI_STAR: 'EVENING_DOJI_STAR', TWEEZER: 'TWEEZER_TOP', SOLDIERS: 'THREE_CROWS' };

/** Where the price is, in BUY space: the zone it came down to, and the nearest zone above for the target. */
const above = (zones: ZsZone[], price: number) => zones.filter((z) => z.bottom > price).sort((x, y) => x.bottom - y.bottom)[0] ?? null;

const trendAllows = (trend: ZsTrend, direction: 'BUY' | 'SELL') => (direction === 'BUY' ? trend !== 'DOWN' : trend !== 'UP');

/** DAY, one side in BUY space; `candles` end with the candle being judged. */
function dayBuy(candles: Candle[], zones: ZsZone[]): (Omit<ZsSetup, 'direction' | 'pattern' | 'variant'> & { shape: Shape }) | null {
  const i = candles.length - 1;
  const c = candles[i];
  const found = shapeAt(candles, i);
  if (!found) return null;
  const atr = zsAtr(candles);
  const span = candles.slice(i - found.span + 1, i + 1);
  const low = Math.min(...span.map((x) => x.low));
  if (Math.max(...span.map((x) => x.high)) - low < PATTERN_MIN_ATR * atr || c.close <= c.open - 0.5 * range(c)) return null;

  const before = candles.slice(Math.max(0, i - found.span - 7), i - found.span + 1);
  const zone =
    zones
      // Price came down to it from above and did not close through it.
      .filter((z) => low <= z.top && c.close > z.bottom && c.close < z.top + 2 * atr && before.some((x) => x.close > z.top))
      .sort((x, y) => y.top - x.top)[0] ?? null;
  if (!zone) return null;

  const entry = c.close;
  // The lesson: the stop sits exactly at the lowest price of the signal candle.
  const stopLoss = low;
  const next = above(zones, entry);
  const risk = entry - stopLoss;
  if (!next || risk <= 0 || (next.bottom - entry) / risk < ZS_MIN_RR) return null;
  return { shape: found.shape, signalTime: c.time, entry, stopLoss, takeProfit: next.bottom, zone, riskReward: (next.bottom - entry) / risk };
}

/** The DAY setup completed by the last candle of `closed` (30m), or null. The trend is not asked here. */
export function detectDaySetup(closed: Candle[], zones: ZsZone[] = findZsZones(closed)): ZsSetup | null {
  if (closed.length < 40) return null;
  const buy = dayBuy(closed, zones);
  if (buy) {
    const { shape, ...rest } = buy;
    return { ...rest, variant: 'DAY', direction: 'BUY', pattern: BUY_NAMES[shape] };
  }
  const sell = dayBuy(mirror(closed), zones.map(flipZone));
  if (!sell) return null;
  const { shape, ...rest } = sell;
  return { ...rest, variant: 'DAY', direction: 'SELL', pattern: SELL_NAMES[shape], entry: -rest.entry, stopLoss: -rest.stopLoss, takeProfit: -rest.takeProfit, zone: flipZone(rest.zone) };
}

const zoneKey = (z: ZsZone) => `${z.scope}:${z.bottom.toFixed(5)}`;

/**
 * The touch scalp enters without a candle of its own, but it does not enter against a strong one: the last closed 5-minute candle
 * ran against the trade (a falling one for a BUY, a rising one for a SELL) with a body of at least half of its range.
 * Without 5-minute candles in the input the check is skipped.
 */
export function candleAgainst(m5: Candle[] | undefined, currentTime: number, direction: 'BUY' | 'SELL'): boolean {
  const last = m5?.filter((c) => c.time + ZS_SCALP_MS <= currentTime).at(-1);
  if (!last || range(last) <= 0) return false;
  const against = direction === 'BUY' ? last.close < last.open : last.close > last.open;
  return against && body(last) >= 0.5 * range(last);
}

/**
 * SCALP: the price `previous` was outside a zone and `price` is inside it, having come from its near side.
 * `m30Atr` sizes the stop buffer. Returns the setup at `price`, or null.
 */
export function detectScalpTouch(previous: number, price: number, time: number, zones: ZsZone[], m30Atr: number): ZsSetup | null {
  // A gap over the weekend or a news spike is not a touch: the price jumped, it did not come to the zone.
  if (m30Atr <= 0 || Math.abs(price - previous) > m30Atr) return null;
  const buyZone = zones.find((z) => previous > z.top && price <= z.top && price >= z.bottom);
  const sellZone = zones.find((z) => previous < z.bottom && price >= z.bottom && price <= z.top);
  const zone = buyZone ?? sellZone;
  if (!zone) return null;
  const buy = zone === buyZone;
  const stopLoss = buy ? zone.bottom - SCALP_BUFFER_ATR * m30Atr : zone.top + SCALP_BUFFER_ATR * m30Atr;
  const target = buy ? above(zones, price) : zones.filter((z) => z.top < price).sort((x, y) => y.top - x.top)[0] ?? null;
  const takeProfit = target ? (buy ? target.bottom : target.top) : null;
  const risk = Math.abs(price - stopLoss);
  if (takeProfit === null || risk <= 0 || Math.abs(takeProfit - price) / risk < ZS_MIN_RR) return null;
  return { variant: 'SCALP', direction: buy ? 'BUY' : 'SELL', signalTime: time, entry: price, stopLoss, takeProfit, zone, pattern: null, riskReward: Math.abs(takeProfit - price) / risk };
}

/** SCALP with a candle, one side in BUY space: a signal candle closed on 5 minutes inside or at a zone (local ones too). */
function scalpCandleBuy(candles: Candle[], zones: ZsZone[], m30Atr: number): ZsSetup | null {
  if (candles.length < 40 || m30Atr <= 0) return null;
  const i = candles.length - 1;
  const c = candles[i];
  const found = shapeAt(candles, i);
  if (!found) return null;
  const atr5 = zsAtr(candles);
  const span = candles.slice(i - found.span + 1, i + 1);
  const low = Math.min(...span.map((x) => x.low));
  if (Math.max(...span.map((x) => x.high)) - low < PATTERN_MIN_ATR * atr5 || c.close <= c.open - 0.5 * range(c)) return null;
  const before = candles.slice(Math.max(0, i - found.span - 11), i - found.span + 1);
  const zone =
    zones
      // Came down to it from above and did not close through it.
      .filter((z) => low <= z.top && c.close > z.bottom && c.close < z.top + 0.5 * m30Atr && before.some((x) => x.close > z.top))
      .sort((x, y) => y.top - x.top)[0] ?? null;
  if (!zone) return null;
  const entry = c.close;
  const next = above(zones, entry);
  const risk = entry - low;
  if (!next || risk <= 0 || (next.bottom - entry) / risk < ZS_MIN_RR) return null;
  return { variant: 'SCALP', direction: 'BUY', signalTime: c.time, entry, stopLoss: low, takeProfit: next.bottom, zone, pattern: BUY_NAMES[found.shape], riskReward: (next.bottom - entry) / risk };
}

/** The 5-minute candle entry completed by the last candle of `closed5` (either direction), or null. `m30Atr` sizes the reach to the zone. */
export function detectScalpCandle(closed5: Candle[], zones: ZsZone[], m30Atr: number): ZsSetup | null {
  const buy = scalpCandleBuy(closed5, zones, m30Atr);
  if (buy) return buy;
  const sell = scalpCandleBuy(mirror(closed5), zones.map(flipZone), m30Atr);
  if (!sell || !sell.pattern) return null;
  // Name the mirrored pattern by its SELL name.
  const shape = (Object.keys(BUY_NAMES) as Shape[]).find((k) => BUY_NAMES[k] === sell.pattern)!;
  return { ...sell, direction: 'SELL', pattern: SELL_NAMES[shape], entry: -sell.entry, stopLoss: -sell.stopLoss, takeProfit: -sell.takeProfit, zone: flipZone(sell.zone) };
}

export interface ZsMap {
  zones: ZsZone[];
  trend: ZsTrend;
}

/** What the screens draw and how close an entry is. `known` is the zones and trend already found for these candles. */
export function analyzeZonaSham(m30: Candle[], daily: Candle[], currentPrice: number, currentTime: number, known?: ZsMap): ZsAnalysis {
  const closed = m30.filter((c) => c.time + ZS_DAY_MS <= currentTime);
  const zones = known?.zones ?? findZsZones(closed);
  const trend = known?.trend ?? findZsTrend(daily.filter((c) => c.time + 86_400_000 <= currentTime));
  const atr = zsAtr(closed);
  const price = currentPrice;

  const distance = (z: ZsZone) => (price > z.top ? price - z.top : price < z.bottom ? z.bottom - price : 0);
  const nearest = [...zones].sort((a, b) => distance(a) - distance(b))[0] ?? null;
  const direction: 'BUY' | 'SELL' = nearest && price < (nearest.top + nearest.bottom) / 2 ? 'SELL' : 'BUY';
  const atZone = !!nearest && distance(nearest) <= 0.5 * atr;
  const i = closed.length - 1;
  const pattern = atZone && (direction === 'BUY' ? shapeAt(closed, i) : shapeAt(mirror(closed), i)) !== null;
  let enough = false;
  if (nearest) {
    const buy = direction === 'BUY';
    const stop = buy ? nearest.bottom - SCALP_BUFFER_ATR * atr : nearest.top + SCALP_BUFFER_ATR * atr;
    const next = zones.filter((z) => (buy ? z.bottom > price : z.top < price) && z !== nearest).sort((a, b) => (buy ? a.bottom - b.bottom : b.top - a.top))[0];
    const risk = Math.abs(price - stop);
    enough = !!next && risk > 0 && Math.abs((buy ? next.bottom : next.top) - price) / risk >= ZS_MIN_RR;
  }
  return { trend, zones, watch: { direction, zone: nearest, done: [!!nearest, atZone, !!nearest && trendAllows(trend, direction), pattern, enough] } };
}

/* ---------- position ---------- */

export const zsPnl = (position: Pick<ZsPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: ZsPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): ZsEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: zsPnl(position, price) };
}

function openPosition(setup: ZsSetup, price: number, time: number): ZsPosition {
  return {
    signalId: `${setup.signalTime}-${setup.direction}`,
    variant: setup.variant,
    direction: setup.direction,
    entryPrice: price,
    stopLoss: setup.stopLoss,
    takeProfit: setup.takeProfit,
    signalTime: setup.signalTime,
    zoneTop: setup.zone.top,
    zoneBottom: setup.zone.bottom,
    confirmationTime: time,
    pattern: setup.pattern,
    scope: setup.zone.scope,
  };
}

export function stepZonaSham(state: ZonaShamState, input: ZonaShamInput): { state: ZonaShamState; output: ZonaShamOutput } {
  const { currentPrice, currentTime, m30, daily } = input;
  const newsBlocked = input.newsBlocked ?? false;
  const events: ZsEvent[] = [];
  let { activePosition, lastClosedDayTime, lastScalp } = state;
  const previousPrice = state.lastPrice;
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

  const closed = m30.filter((c) => c.time + ZS_DAY_MS <= currentTime);
  const newest = closed.at(-1)?.time ?? null;
  const closedDays = daily.filter((c) => c.time + 86_400_000 <= currentTime);
  const key = `${newest}|${closed.length}|${closedDays.at(-1)?.time ?? 0}`;
  const cache = state.cache?.key === key ? state.cache : { key, zones: findZsZones(closed), trend: findZsTrend(closedDays) };
  const analysis = analyzeZonaSham(m30, daily, currentPrice, currentTime, cache);
  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const freshDay = lastClosedDayTime !== null && newest !== null && newest > lastClosedDayTime;
  if (newest !== null) lastClosedDayTime = newest;
  const allowed = input.variants ?? ['DAY', 'SCALP'];
  const mayEnter = !activePosition && !closedThisTick && !input.paused && !newsBlocked;

  if (mayEnter) {
    let setup: ZsSetup | null = null;
    if (allowed.includes('DAY') && freshDay && currentTime - (newest! + ZS_DAY_MS) < 60_000) {
      const day = detectDaySetup(closed, analysis.zones);
      if (day && trendAllows(analysis.trend, day.direction)) setup = day;
    }
    if (!setup && allowed.includes('SCALP') && previousPrice !== null && analysis.zones.length > 0) {
      const scalp = detectScalpTouch(previousPrice, currentPrice, currentTime, analysis.zones, zsAtr(closed));
      if (scalp && trendAllows(analysis.trend, scalp.direction) && !candleAgainst(input.m5, currentTime, scalp.direction) && !(lastScalp && lastScalp.key === zoneKey(scalp.zone) && currentTime - lastScalp.time < SCALP_COOLDOWN_MS)) setup = scalp;
    }
    // SCALP with a candle: a signal candle has just closed on 5 minutes at a zone.
    if (!setup && allowed.includes('SCALP') && input.m5 && analysis.zones.length > 0) {
      const closed5 = input.m5.filter((c) => c.time + ZS_SCALP_MS <= currentTime);
      const last5 = closed5.at(-1);
      if (last5 && currentTime - (last5.time + ZS_SCALP_MS) < 60_000) {
        const candle = detectScalpCandle(closed5, analysis.zones, zsAtr(closed));
        if (candle && trendAllows(analysis.trend, candle.direction) && !(lastScalp && lastScalp.key === `c:${zoneKey(candle.zone)}` && currentTime - lastScalp.time < SCALP_COOLDOWN_MS)) setup = candle;
      }
    }
    if (setup) {
      const buy = setup.direction === 'BUY';
      const risk = buy ? currentPrice - setup.stopLoss : setup.stopLoss - currentPrice;
      const reward = buy ? setup.takeProfit - currentPrice : currentPrice - setup.takeProfit;
      if (risk > 0 && reward / risk >= FILL_RR) {
        activePosition = openPosition(setup, currentPrice, currentTime);
        if (setup.variant === 'SCALP') lastScalp = { key: `${setup.pattern ? 'c:' : ''}${zoneKey(setup.zone)}`, time: currentTime };
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
      }
    }
  }

  const nextState: ZonaShamState = { activePosition, lastClosedDayTime, lastPrice: currentPrice, lastScalp, cache };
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
      pnlPoints: activePosition ? zsPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeZsPosition(state: ZonaShamState, currentPrice: number, currentTime: number): { state: ZonaShamState; event: ZsEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
