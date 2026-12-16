import type { ZsZone } from '@troyka/strategy-engine';

/** Only the zones that matter now: the nearest few above and below the price. Old ones far away are not drawn. */
export function nearestZones(zones: ZsZone[], price: number, perSide = 2): ZsZone[] {
  const mid = (z: ZsZone) => (z.top + z.bottom) / 2;
  const above = zones.filter((z) => mid(z) > price).sort((a, b) => mid(a) - mid(b)).slice(0, perSide);
  const below = zones.filter((z) => mid(z) <= price).sort((a, b) => mid(b) - mid(a)).slice(0, perSide);
  return [...above, ...below];
}
