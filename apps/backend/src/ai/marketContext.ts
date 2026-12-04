import type { Candle } from '@troyka/strategy-engine';
import { atr } from './indicators';

/**
 * Facts about the market computed in plain code (levels, session, volatility), so the model only
 * interprets them instead of guessing levels from raw candles. Pure: no I/O, no clocks (time is passed in).
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type SessionName = 'ASIA' | 'LONDON' | 'LONDON_NY_OVERLAP' | 'NEW_YORK' | 'LATE_LOW_LIQUIDITY';

export interface SessionInfo {
  name: SessionName;
  /** Thin liquidity / rollover: wide spreads and false moves, entries are discouraged. */
  lowLiquidity: boolean;
}

/** Gold sessions in UTC: Asia 00–07, London 07–12, overlap 12–16, New York 16–21, late 21–24. */
export function sessionAt(time: number): SessionInfo {
  const h = new Date(time).getUTCHours();
  if (h < 7) return { name: 'ASIA', lowLiquidity: false };
  if (h < 12) return { name: 'LONDON', lowLiquidity: false };
  if (h < 16) return { name: 'LONDON_NY_OVERLAP', lowLiquidity: false };
  if (h < 21) return { name: 'NEW_YORK', lowLiquidity: false };
  return { name: 'LATE_LOW_LIQUIDITY', lowLiquidity: true };
}

export interface NamedLevel {
  name: string;
  price: number;
}

export interface MarketContext {
  price: number;
  session: SessionInfo;
  levels: NamedLevel[];
  /** Round-number magnets ($50 and $10 grid) closest to price. */
  roundLevels: NamedLevel[];
  atrDaily: number | null;
  /** Today's range so far as a share of the daily ATR: >100% means the day's usual move is already spent. */
  dayRangeUsedPct: number | null;
}

const startOfUtcDay = (t: number) => Math.floor(t / DAY) * DAY;
/** Monday 00:00 UTC of the week containing t. */
const startOfUtcWeek = (t: number) => {
  const day = startOfUtcDay(t);
  const dow = (new Date(day).getUTCDay() + 6) % 7; // Mon=0
  return day - dow * DAY;
};

const hi = (c: Candle[]) => (c.length ? Math.max(...c.map((x) => x.high)) : null);
const lo = (c: Candle[]) => (c.length ? Math.min(...c.map((x) => x.low)) : null);

/** Swing points on H1: a candle whose high/low beats `wing` neighbours on each side. */
function swings(h1: Candle[], wing = 2): { highs: number[]; lows: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = wing; i < h1.length - wing; i++) {
    const window = h1.slice(i - wing, i + wing + 1);
    if (h1[i].high === Math.max(...window.map((c) => c.high))) highs.push(h1[i].high);
    if (h1[i].low === Math.min(...window.map((c) => c.low))) lows.push(h1[i].low);
  }
  return { highs, lows };
}

export function computeContext(input: { price: number; now: number; m5: Candle[]; h1: Candle[]; daily: Candle[] }): MarketContext {
  const { price, now, m5, h1, daily } = input;
  const today = startOfUtcDay(now);
  const weekStart = startOfUtcWeek(now);
  const levels: NamedLevel[] = [];
  const add = (name: string, value: number | null) => {
    if (value !== null && Number.isFinite(value)) levels.push({ name, price: value });
  };

  const completedDaily = daily.filter((c) => c.time < today);
  const prev = completedDaily[completedDaily.length - 1];
  if (prev) {
    add('PDH (previous day high)', prev.high);
    add('PDL (previous day low)', prev.low);
    add('PDC (previous day close)', prev.close);
  }

  const todayM5 = m5.filter((c) => c.time >= today);
  add('Today high', hi(todayM5));
  add('Today low', lo(todayM5));
  if (todayM5[0]) add('Today open', todayM5[0].open);

  const asia = m5.filter((c) => c.time >= today && c.time < today + 7 * HOUR);
  if (asia.length >= 6) {
    add('Asian range high', hi(asia));
    add('Asian range low', lo(asia));
  }

  const weekH1 = h1.filter((c) => c.time >= weekStart);
  if (weekH1.length) {
    add('Week open', weekH1[0].open);
    add('Week high', hi(weekH1));
    add('Week low', lo(weekH1));
  }
  const prevWeek = completedDaily.filter((c) => c.time >= weekStart - 7 * DAY && c.time < weekStart);
  if (prevWeek.length >= 3) {
    add('Previous week high', hi(prevWeek));
    add('Previous week low', lo(prevWeek));
  }

  const { highs, lows } = swings(h1.slice(-150));
  // Nearest three untouched-looking swing points on each side of the price.
  const above = [...new Set(highs.filter((p) => p > price))].sort((a, b) => a - b).slice(0, 3);
  const below = [...new Set(lows.filter((p) => p < price))].sort((a, b) => b - a).slice(0, 3);
  above.forEach((p, i) => add(`H1 swing high #${i + 1}`, p));
  below.forEach((p, i) => add(`H1 swing low #${i + 1}`, p));

  const roundLevels: NamedLevel[] = [];
  for (const step of [50, 10]) {
    const down = Math.floor(price / step) * step;
    const up = down + step;
    for (const p of [down, up]) if (!roundLevels.some((r) => r.price === p)) roundLevels.push({ name: `Round $${step}`, price: p });
  }

  const dailyWindow = completedDaily.slice(-30);
  // Deriv returns only ~13 completed daily bars: shrink the period instead of giving up.
  const atrD = dailyWindow.length >= 6 ? atr(dailyWindow, Math.min(14, dailyWindow.length - 1)) : null;
  const todayRange = todayM5.length ? (hi(todayM5) as number) - (lo(todayM5) as number) : null;
  return {
    price,
    session: sessionAt(now),
    levels: levels.sort((a, b) => b.price - a.price),
    roundLevels: roundLevels.sort((a, b) => b.price - a.price),
    atrDaily: atrD,
    dayRangeUsedPct: atrD && todayRange !== null ? Math.round((todayRange / atrD) * 100) : null,
  };
}

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;

/** Compact text for the prompt; each level is shown with its distance (points) from the live price. */
export function formatContext(ctx: MarketContext): string {
  const line = (l: NamedLevel) => `${l.name}: ${l.price.toFixed(2)} (${signed(l.price - ctx.price)})`;
  return [
    `Session (UTC): ${ctx.session.name}${ctx.session.lowLiquidity ? ' — thin liquidity, avoid new entries' : ''}`,
    `Daily ATR: ${ctx.atrDaily === null ? 'n/a' : ctx.atrDaily.toFixed(1)} pts; today's range used: ${ctx.dayRangeUsedPct === null ? 'n/a' : `${ctx.dayRangeUsedPct}%`}`,
    `Key levels (distance from price in points):\n${ctx.levels.map(line).join('\n')}`,
    `Round numbers: ${ctx.roundLevels.map(line).join('; ')}`,
  ].join('\n');
}
