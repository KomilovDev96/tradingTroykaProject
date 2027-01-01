/**
 * «SnR Strategy» — the course «My "Rare" SnR Course» (levels from candle bodies, flipping, fresh GAP SNR) turned into exact
 * rules. Pure like the other engines: no I/O, no clocks; the caller carries SfState between ticks. BUY described, SELL is
 * the mirror.
 *
 *  1. GAP SNR: two candles of one colour, the second one with momentum (body at least half of the candle) and closing
 *     further. The level is the close of the first one (where the second one opened): an old resistance that is now a
 *     fresh support. Its limit is the low of the second candle. A doji between the two is allowed (DOJI SNR).
 *  2. Flip (change of the storyline): a candle closes above the newest unbroken bearish level — the direction is BUY until
 *     a close under the newest unbroken bullish level turns it to SELL.
 *  3. Direction: the 4-hour AND the 1-hour storyline both point the same way.
 *  4. Entry (1 hour): the first return to a fresh level of that direction — the candle's shadow reaches it and the candle
 *     closes back above it (the rejection). One chance per level; a close under the limit kills the level.
 *  5. Stop Loss behind the limit (plus a tenth of ATR), Take Profit 5 risks (the course's 1R:5R). One position at a time;
 *     no entry while important news is due (the caller says so).
 */
import type { Candle } from './types';
import { zsAtr } from './zonaSham';

export const SF_H1_MS = 60 * 60 * 1000;
export const SF_H4_MS = 4 * SF_H1_MS;

/** The signal candle must have closed this recently: history is never replayed into late entries. */
const FRESH_MS = 60_000;
/** «Momentum»: body of at least half of the candle. */
const MIN_BODY = 0.5;
/** A doji: body of at most a quarter of the candle. */
const DOJI_BODY = 0.25;

export type SfDirection = 'BUY' | 'SELL';
export type SfKind = 'GAP' | 'DOJI';

export interface SfConfig {
  /** Take profit in risks. */
  rr: number;
  slBufferAtr: number;
  /** A level older than this many 1-hour candles is no longer traded. */
  maxAge: number;
}

export const DEFAULT_SF_CONFIG: SfConfig = { rr: 5, slBufferAtr: 0.1, maxAge: 200 };

export interface SfLevel {
  direction: SfDirection;
  kind: SfKind;
  price: number;
  /** Low of the breaking candle (BUY) or its high (SELL): a close beyond it kills the level. */
  limit: number;
  /** Open time of the candle whose close is the level. */
  originTime: number;
  /** Open time of the momentum candle that made it. */
  time: number;
}

export interface SfStory {
  direction: SfDirection;
  /** The candle that flipped it and the level it took out. */
  time: number;
  level: number;
}

export interface SfSetup {
  direction: SfDirection;
  level: SfLevel;
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
}

export interface SfPosition {
  signalId: string;
  direction: SfDirection;
  kind: SfKind;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  level: number;
  limit: number;
  /** The candle that made the level. */
  signalTime: number;
  confirmationTime: number;
}

export interface SfAnalysis {
  h4: SfStory | null;
  h1: SfStory | null;
  /** Set only when both storylines agree. */
  direction: SfDirection | null;
  /** Levels not yet touched and not broken, newest first. */
  fresh: SfLevel[];
}

export type SfEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: SfPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: SfDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface SfState {
  activePosition: SfPosition | null;
  /** Open time of the last closed 1-hour candle already looked at. */
  lastH1: number | null;
}

export interface SfInput {
  currentPrice: number;
  currentTime: number;
  /** 1-hour and 4-hour candles, ascending (the last one may still be forming). */
  h1: Candle[];
  h4: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  config?: Partial<SfConfig>;
}

export interface SfOutput {
  currentPrice: number;
  phase: 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';
  signal: 'WAIT' | SfDirection;
  analysis: SfAnalysis;
  position: SfPosition | null;
  pnlPoints: number | null;
  newsBlocked: boolean;
  events: SfEvent[];
  state: SfState;
}

export function createSfState(): SfState {
  return { activePosition: null, lastH1: null };
}

/* ---------- levels ---------- */

const side = (c: Candle) => (c.close > c.open ? 1 : c.close < c.open ? -1 : 0);
const bodyShare = (c: Candle) => (c.high > c.low ? Math.abs(c.close - c.open) / (c.high - c.low) : 0);

/** The level the candle at `i` completes, if it is the momentum candle of a gap (or doji) pair. */
export function levelAt(candles: Candle[], i: number): SfLevel | null {
  const c = candles[i];
  if (!c || bodyShare(c) < MIN_BODY) return null;
  const s = side(c);
  let first = candles[i - 1];
  let kind: SfKind = 'GAP';
  const between = candles[i - 1];
  if (between && bodyShare(between) <= DOJI_BODY) {
    first = candles[i - 2];
    kind = 'DOJI';
  }
  if (!first || s === 0 || side(first) !== s || (c.close - first.close) * s <= 0) return null;
  const wicks = kind === 'DOJI' ? [c, between!] : [c];
  return {
    direction: s > 0 ? 'BUY' : 'SELL',
    kind,
    price: first.close,
    // Never on the wrong side of the level: after a price jump (weekend) the momentum candle may not reach back to it.
    limit: s > 0 ? Math.min(first.close, ...wicks.map((w) => w.low)) : Math.max(first.close, ...wicks.map((w) => w.high)),
    originTime: first.time,
    time: c.time,
  };
}

/** The storyline of a closed series after each candle: which side took out the other's newest level last. */
export function storyline(candles: Candle[]): (SfStory | null)[] {
  const out: (SfStory | null)[] = [];
  const open: Record<SfDirection, SfLevel[]> = { BUY: [], SELL: [] };
  let story: SfStory | null = null;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    for (const direction of ['BUY', 'SELL'] as const) {
      // A close over a bearish level turns the story up; a close under a bullish one turns it down.
      const levels = open[direction];
      const beyond = (l: SfLevel) => (direction === 'SELL' ? c.close > l.price : c.close < l.price);
      const newest = levels[levels.length - 1];
      if (newest && beyond(newest)) story = { direction: direction === 'SELL' ? 'BUY' : 'SELL', time: c.time, level: newest.price };
      open[direction] = levels.filter((l) => !beyond(l));
    }
    const level = levelAt(candles, i);
    if (level) open[level.direction].push(level);
    out.push(story);
  }
  return out;
}

/** What happens to a level after it was made: the index of the first candle that reaches it, or -1 while it is fresh. */
function firstTouch(candles: Candle[], level: SfLevel, made: number): number {
  const buy = level.direction === 'BUY';
  for (let i = made + 1; i < candles.length; i++) {
    const c = candles[i]!;
    if (buy ? c.low <= level.price : c.high >= level.price) return i;
  }
  return -1;
}

/** The fresh levels of a closed series (newest first). */
export function freshLevels(candles: Candle[], maxAge = DEFAULT_SF_CONFIG.maxAge): SfLevel[] {
  const out: SfLevel[] = [];
  for (let i = candles.length - 1; i >= Math.max(0, candles.length - maxAge); i--) {
    const level = levelAt(candles, i);
    if (level && firstTouch(candles, level, i) < 0) out.push(level);
  }
  return out;
}

const closedBy = (candles: Candle[], tf: number, moment: number) => candles.filter((c) => c.time + tf <= moment);

export function analyzeSf(h1: Candle[], h4: Candle[], moment: number, config: SfConfig = DEFAULT_SF_CONFIG): SfAnalysis {
  const hours = closedBy(h1, SF_H1_MS, moment);
  const four = closedBy(h4, SF_H4_MS, moment);
  const s4 = storyline(four).at(-1) ?? null;
  const s1 = storyline(hours).at(-1) ?? null;
  const direction = s4 && s1 && s4.direction === s1.direction ? s4.direction : null;
  return { h4: s4, h1: s1, direction, fresh: freshLevels(hours, config.maxAge) };
}

/** The entry the last closed 1-hour candle of `h1` gives, if any. `h1` and `h4` may include forming candles. */
export function detectSfSetup(h1: Candle[], h4: Candle[], moment: number, config: SfConfig = DEFAULT_SF_CONFIG): SfSetup | null {
  const hours = closedBy(h1, SF_H1_MS, moment);
  const last = hours.length - 1;
  const signal = hours[last];
  if (!signal) return null;
  const { direction } = analyzeSf(hours, h4, moment, config);
  if (!direction) return null;
  const buy = direction === 'BUY';

  // Newest level first: when one candle reaches several, the latest one is taken.
  for (let i = last - 1; i >= Math.max(0, last - config.maxAge); i--) {
    const level = levelAt(hours, i);
    if (!level || level.direction !== direction || firstTouch(hours, level, i) !== last) continue;
    // The rejection: back on the right side of the level, and no close beyond the limit.
    if (buy ? signal.close <= level.price : signal.close >= level.price) continue;
    const buffer = config.slBufferAtr * zsAtr(hours);
    const stopLoss = buy ? level.limit - buffer : level.limit + buffer;
    const entry = signal.close;
    const risk = Math.abs(entry - stopLoss);
    return { direction, level, signalTime: signal.time, entry, stopLoss, takeProfit: entry + (buy ? 1 : -1) * config.rr * risk };
  }
  return null;
}

/* ---------- position ---------- */

export const sfPnl = (p: Pick<SfPosition, 'direction' | 'entryPrice'>, price: number) => (p.direction === 'BUY' ? price - p.entryPrice : p.entryPrice - price);

function closedEvent(p: SfPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): SfEvent {
  return { type: 'POSITION_CLOSED', signalId: p.signalId, reason, direction: p.direction, entryPrice: p.entryPrice, stopLoss: p.stopLoss, exitPrice: price, exitTime: time, pnlPoints: sfPnl(p, price) };
}

export function stepSnrStrategy(state: SfState, input: SfInput): { state: SfState; output: SfOutput } {
  const { currentPrice: price, currentTime: now, h1, h4 } = input;
  const config = { ...DEFAULT_SF_CONFIG, ...input.config };
  const events: SfEvent[] = [];
  let { activePosition, lastH1 } = state;

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    if (buy ? price <= activePosition.stopLoss : price >= activePosition.stopLoss) {
      events.push(closedEvent(activePosition, 'STOP_LOSS', price, now));
      activePosition = null;
    } else if (buy ? price >= activePosition.takeProfit : price <= activePosition.takeProfit) {
      events.push(closedEvent(activePosition, 'TAKE_PROFIT', price, now));
      activePosition = null;
    }
  }

  const hours = closedBy(h1, SF_H1_MS, now);
  const signal = hours.at(-1);
  if (signal && signal.time !== lastH1) {
    lastH1 = signal.time;
    const recent = now - (signal.time + SF_H1_MS) <= FRESH_MS;
    if (recent && !activePosition && events.length === 0 && !input.paused && !input.newsBlocked) {
      const setup = detectSfSetup(hours, h4, now, config);
      // The price may have run on since the candle closed: only enter between the stop and the target.
      if (setup && (setup.direction === 'BUY' ? price > setup.stopLoss && price < setup.takeProfit : price < setup.stopLoss && price > setup.takeProfit)) {
        const buy = setup.direction === 'BUY';
        const risk = Math.abs(price - setup.stopLoss);
        activePosition = {
          signalId: `${setup.level.time}-${setup.direction}`,
          direction: setup.direction,
          kind: setup.level.kind,
          entryPrice: price,
          stopLoss: setup.stopLoss,
          takeProfit: price + (buy ? 1 : -1) * config.rr * risk,
          level: setup.level.price,
          limit: setup.level.limit,
          signalTime: setup.level.time,
          confirmationTime: now,
        };
        events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
      }
    }
  }

  const nextState: SfState = { activePosition, lastH1 };
  return {
    state: nextState,
    output: {
      currentPrice: price,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      analysis: analyzeSf(hours, h4, now, config),
      position: activePosition,
      pnlPoints: activePosition ? sfPnl(activePosition, price) : null,
      newsBlocked: !!input.newsBlocked,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeSfPosition(state: SfState, currentPrice: number, currentTime: number): { state: SfState; event: SfEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
