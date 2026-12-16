import type { ZsZone } from '@troyka/strategy-engine';

/** A zone that price has not come near for this long is an old one and is not drawn. */
const WORKING_DAYS = 14;

/** Only the zones that matter now: touched by price in the last two weeks, the nearest few above and below it. */
export function nearestZones(zones: ZsZone[], price: number, perSide = 2, candles: Array<{ time: number; high: number; low: number }> = []): ZsZone[] {
  const mid = (z: ZsZone) => (z.top + z.bottom) / 2;
  const since = (candles.at(-1)?.time ?? 0) - WORKING_DAYS * 86_400_000;
  const working = candles.length === 0 ? zones : zones.filter((z) => candles.some((c) => c.time >= since && c.low <= z.top && c.high >= z.bottom));
  const above = working.filter((z) => mid(z) > price).sort((a, b) => mid(a) - mid(b)).slice(0, perSide);
  const below = working.filter((z) => mid(z) <= price).sort((a, b) => mid(b) - mid(a)).slice(0, perSide);
  return [...above, ...below];
}
