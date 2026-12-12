/**
 * Is the gold market trading right now? The source of truth is the price feed: spot gold ticks every
 * second, so a price older than a few minutes means the market is shut. The weekend window only tells
 * the user why, and when it opens (Friday ~22:00 UTC to Sunday ~22:00 UTC; a fresh price always wins).
 * Pure: the clock and the last tick time are passed in.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A price this old is no longer «live» (no analysis, no entry). */
export const MAX_PRICE_AGE_MS = 60_000;
/** No tick for this long = the market is closed (shorter silences are feed hiccups, not a closed market). */
export const CLOSED_AFTER_MS = 3 * 60_000;
/** A closed spell must last this long before the reopening is treated as an event (a fresh look at the market). */
export const REOPEN_AFTER_CLOSED_MS = 10 * 60_000;

export interface MarketState {
  open: boolean;
  /** Short reason in Russian when closed. */
  reason: string | null;
  /** When it is expected to open (only for the weekend), epoch ms. */
  reopensAt: number | null;
}

const WEEKEND_FROM_FRIDAY_HOUR = 22;
const WEEKEND_TO_SUNDAY_HOUR = 22;

/** Next Sunday 22:00 UTC after `now` if `now` falls into the weekend window, else null. */
export function weekendReopen(now: number): number | null {
  const d = new Date(now);
  const dow = d.getUTCDay(); // Sun=0 … Sat=6
  const hour = d.getUTCHours();
  const startOfDay = Math.floor(now / DAY) * DAY;
  if (dow === 6) return startOfDay + DAY + WEEKEND_TO_SUNDAY_HOUR * HOUR;
  if (dow === 5 && hour >= WEEKEND_FROM_FRIDAY_HOUR) return startOfDay + 2 * DAY + WEEKEND_TO_SUNDAY_HOUR * HOUR;
  if (dow === 0 && hour < WEEKEND_TO_SUNDAY_HOUR) return startOfDay + WEEKEND_TO_SUNDAY_HOUR * HOUR;
  return null;
}

export function marketState(now: number, lastPriceTime: number | null): MarketState {
  const silent = lastPriceTime === null ? Infinity : now - lastPriceTime;
  if (silent <= CLOSED_AFTER_MS) return { open: true, reason: null, reopensAt: null };
  const reopensAt = weekendReopen(now);
  return {
    open: false,
    reason: reopensAt !== null ? 'Выходные: рынок золота закрыт' : 'Нет котировок: перерыв или рынок закрыт',
    reopensAt,
  };
}
