import { fetchCandles } from '../marketdata/derivClient';
import { tradeWindow } from '../marketdata/tradeWindow';
import { chartPng } from './chart';
import type { Language, SignalTrade } from './messages';

/** Enough to show what led to the entry and the trade itself, few enough to stay readable on a phone. */
const SHOWN = 90;

/**
 * The picture of one signal (or, with `trade` null, of the market right now). Null when it cannot be made:
 * the post then goes out as text, a signal is never held back for its picture.
 */
export async function signalChart(symbol: string, timeframe: string, trade: (SignalTrade & { exitTime: number | null }) | null, lang: Language): Promise<Buffer | null> {
  try {
    const now = Date.now();
    const { granularity, count, endEpoch } = tradeWindow(trade?.confirmationTime ?? now, trade ? trade.exitTime : null, timeframe, now);
    // Deriv counts the closed weekend in the requested span, so ask for more and keep the latest.
    const shown = Math.min(150, Math.max(SHOWN, count));
    const candles = (await fetchCandles(symbol, granularity, shown + 200, endEpoch)).slice(-shown);
    if (candles.length === 0) return null;
    return chartPng({ candles, symbol, timeframe, lang, trade });
  } catch (err) {
    console.error('[signals] chart failed:', err instanceof Error ? err.message : err);
    return null;
  }
}
