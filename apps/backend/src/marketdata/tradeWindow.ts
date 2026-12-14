const STEPS = [300, 900, 1800, 3600, 14_400, 86_400];
/** The finest candles worth showing for a strategy's own timeframe. */
const FINEST: Record<string, number> = { '15m': 900, '30m': 1800, '1h': 3600, '4h': 3600 };
const BEFORE = 45;
const AFTER = 25;

/** Which candles show one trade: some before the entry, the trade itself (at most ~120 candles), some after the exit. */
export function tradeWindow(entryTime: number, exitTime: number | null, timeframe: string, now: number) {
  const end = exitTime ?? now;
  const seconds = Math.max(0, (end - entryTime) / 1000);
  const finest = FINEST[timeframe] ?? 300;
  const granularity = STEPS.find((g) => g >= finest && seconds / g <= 120) ?? STEPS[STEPS.length - 1]!;
  const after = Math.floor(end / 1000) + AFTER * granularity;
  return {
    granularity,
    count: Math.min(500, Math.ceil(seconds / granularity) + BEFORE + AFTER),
    /** Undefined = up to the latest candle. */
    endEpoch: after * 1000 < now ? after : undefined,
  };
}
