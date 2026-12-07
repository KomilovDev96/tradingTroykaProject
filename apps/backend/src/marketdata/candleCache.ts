import { fetchCandles } from './derivClient';

/** The timeframes a strategy chart may be viewed on. Display only: every engine keeps its own candles. */
export const CHART_TIMEFRAMES: Record<string, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };

// Deriv counts back in time, so a weekend eats part of the window: ask for more than one screen needs.
const COUNT = 600;
const TTL_MS = 10_000;

type Candles = Awaited<ReturnType<typeof fetchCandles>>;
const cache = new Map<string, { at: number; candles: Promise<Candles> }>();

/** Deriv history for one timeframe, shared by every viewer for a few seconds; a failed fetch is not kept. */
export function chartCandles(symbol: string, timeframe: string): Promise<Candles> {
  const key = `${symbol}|${timeframe}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.candles;
  const candles = fetchCandles(symbol, CHART_TIMEFRAMES[timeframe], COUNT);
  cache.set(key, { at: Date.now(), candles });
  candles.catch(() => cache.delete(key));
  return candles;
}
