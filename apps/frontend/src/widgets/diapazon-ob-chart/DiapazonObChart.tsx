import type { ReactNode } from 'react';
import type { DoGrid } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GOLD = '#e0a62b';

/**
 * The range grid as a drawing: the buy zone (L1…L2) under the centre, the sell zone (U1…U2) over it, and the centre L0.
 * Positions come from times, so the same drawing fits any timeframe.
 */
export function diapazonObMarkup(candles: Candle[], grid: DoGrid | null): ((p: Projector) => ReactNode) | undefined {
  if (!grid || candles.length < 2) return undefined;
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
  const from = indexOf(grid.time);
  const zones = [
    { z: grid.sellZone, color: RED, names: ['U1', 'U2'] },
    { z: grid.buyZone, color: GREEN, names: ['L1', 'L2'] },
  ];
  return ({ x, y, width }: Projector) => {
    const left = x(from);
    return (
      <g>
        {zones.map(({ z, color, names }) => {
          const top = y(Math.max(z.inner, z.outer));
          const bottom = y(Math.min(z.inner, z.outer));
          const innerY = y(z.inner);
          const outerY = y(z.outer);
          return (
            <g key={color}>
              <rect x={left} y={top} width={Math.max(0, width - left)} height={Math.max(3, bottom - top)} fill={color} fillOpacity={0.1} stroke={color} strokeOpacity={0.45} />
              <text x={width - 6} y={innerY + (innerY < outerY ? 11 : -3)} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>{names[0]}</text>
              <text x={width - 6} y={outerY + (outerY < innerY ? 11 : -3)} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>{names[1]}</text>
            </g>
          );
        })}
        <line x1={left} y1={y(grid.center)} x2={width} y2={y(grid.center)} stroke={GOLD} strokeWidth={1.4} strokeDasharray="6 4" />
        <text x={width - 6} y={y(grid.center) - 4} textAnchor="end" fill={GOLD} fontSize={10} fontWeight={700}>L0</text>
      </g>
    );
  };
}

/** Prices the scale must keep in view: both outer edges of the grid. */
export const diapazonObInclude = (grid: DoGrid | null): number[] => (grid ? [grid.buyZone.outer, grid.sellZone.outer] : []);

/** «Diapazon-OB» on the live chart: the grid around the last hour close with its two zones. */
export function DiapazonObChart({ candles, grid, levels }: { candles: Candle[]; grid: DoGrid | null; levels: ChartLevel[] }) {
  return (
    <TradingChart
      candles={candles}
      levels={levels}
      drawing={diapazonObMarkup(candles, grid)}
      include={diapazonObInclude(grid)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
