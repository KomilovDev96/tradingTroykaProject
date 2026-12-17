import type { ReactNode } from 'react';
import type { ZtAnalysis } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 160;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';

/**
 * «Zona + Troyka» as a drawing: the 4-hour zones as bands from the candle where the pivot formed to the right edge (red for the
 * highs, green for the lows). Positions come from times, so the drawing fits any timeframe.
 */
export function zonaTroykaMarkup(candles: Candle[], analysis: ZtAnalysis | null): ((p: Projector) => ReactNode) | undefined {
  if (!analysis || analysis.zones.length === 0 || candles.length < 2) return undefined;
  const last = candles.length - 1;
  const indexOf = (time: number) => {
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time >= time) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  return ({ x, y, width }: Projector) => (
    <g>
      {analysis.zones.map((z) => {
        const color = z.kind === 'HIGH' ? RED : GREEN;
        const top = y(z.top);
        const bottom = y(z.bottom);
        return (
          <g key={`${z.kind}-${z.time}`}>
            <rect x={Math.max(0, x(indexOf(z.time)))} y={Math.min(top, bottom)} width={Math.max(0, width - Math.max(0, x(indexOf(z.time))))} height={Math.max(2, Math.abs(bottom - top))} fill={color} fillOpacity={0.14} stroke={color} strokeOpacity={0.55} strokeWidth={1} />
            <text x={width - 6} y={Math.min(top, bottom) - 3} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>
              H4
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Prices the scale must keep in view: the zones next to the price. */
export const zonaTroykaInclude = (analysis: ZtAnalysis | null, price: number): number[] =>
  (analysis?.zones ?? []).flatMap((z) => [z.top, z.bottom]).filter((p) => Math.abs(p - price) < price * 0.02);

/** «Zona + Troyka» on the live chart. */
export function ZonaTroykaChart({ candles, analysis, chartLevels }: { candles: Candle[]; analysis: ZtAnalysis | null; chartLevels: ChartLevel[] }) {
  const price = candles.at(-1)?.close ?? 0;
  return (
    <TradingChart
      candles={candles}
      levels={chartLevels}
      drawing={zonaTroykaMarkup(candles, analysis)}
      include={zonaTroykaInclude(analysis, price)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
