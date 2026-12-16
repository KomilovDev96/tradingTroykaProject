import type { ReactNode } from 'react';
import type { ZsZone } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';
import { nearestZones } from '../trend-fibo-chart/nearestZones';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 12;

/** «Zona + Sham» on the live chart: support and resistance as rectangles (local ones dashed). */
export function ZonaShamChart({ candles, zones, levels }: { candles: Candle[]; zones: ZsZone[]; levels: ChartLevel[] }) {
  const t = useT();
  const price = candles.at(-1)?.close ?? 0;
  const indexFrom = (time: number) => Math.max(0, candles.findIndex((c) => c.time >= time));

  const markup = ({ x, y, width }: Projector): ReactNode => (
    <g>
      {nearestZones(zones, price, 2, candles).map((z) => {
        const support = price >= (z.top + z.bottom) / 2;
        const color = support ? '#3ddc97' : '#ff5d6c';
        const from = x(indexFrom(z.since));
        const height = Math.max(3, y(z.bottom) - y(z.top));
        return (
          <g key={`${z.scope}-${z.bottom}-${z.top}`}>
            <rect
              x={from}
              y={y(z.top)}
              width={Math.max(0, width - from)}
              height={height}
              fill={color}
              fillOpacity={z.scope === 'GLOBAL' ? 0.16 : 0.1}
              stroke={color}
              strokeOpacity={0.6}
              strokeDasharray={z.scope === 'LOCAL' ? '4 3' : undefined}
            />
            <text x={width - 6} y={support ? y(z.top) + height + 12 : y(z.top) - 4} textAnchor="end" fill={color} fontSize={11} fontWeight={700}>
              {t(z.scope === 'GLOBAL' ? 'zs.scope.GLOBAL' : 'zs.scope.LOCAL')} · {t(support ? 'zs.support' : 'zs.resistance')}
            </text>
          </g>
        );
      })}
    </g>
  );

  return (
    <TradingChart
      candles={candles}
      levels={levels}
      drawing={markup}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
