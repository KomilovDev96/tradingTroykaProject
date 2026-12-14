import type { ReactNode } from 'react';
import type { SrTrendLine, SrZone } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { TradingChart, type ChartLevel, type ChartMarker, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 12;

/** «Klassik zona» on the live chart: support and resistance as rectangles, the trend lines over the swings. */
export function SrZoneChart({ candles, zones, lines, levels, symbol, height, markers }: { candles: Candle[]; zones: SrZone[]; lines: SrTrendLine[]; levels: ChartLevel[]; symbol?: string; height?: number; markers?: ChartMarker[] }) {
  const t = useT();
  const price = candles.at(-1)?.close ?? 0;
  const indexFrom = (time: number) => Math.max(0, candles.findIndex((c) => c.time >= time));

  const markup = ({ x, y, width }: Projector): ReactNode => (
    <g>
      {zones.map((z) => {
        const support = price >= (z.top + z.bottom) / 2;
        const color = support ? '#3ddc97' : '#ff5d6c';
        const from = x(indexFrom(z.since));
        const height = Math.max(3, y(z.bottom) - y(z.top));
        return (
          <g key={`${z.bottom}-${z.top}`}>
            <rect x={from} y={y(z.top)} width={Math.max(0, width - from)} height={height} fill={color} fillOpacity={0.16} stroke={color} strokeOpacity={0.55} />
            <text x={width - 6} y={support ? y(z.top) + height + 12 : y(z.top) - 4} textAnchor="end" fill={color} fontSize={11} fontWeight={700}>
              {t(support ? 'sr.support' : 'sr.resistance')} ×{z.touches}
            </text>
          </g>
        );
      })}
      {lines.map((line) => {
        const a = candles.findIndex((c) => c.time === line.a.time);
        const b = candles.findIndex((c) => c.time === line.b.time);
        if (a < 0 || b <= a) return null;
        const end = candles.length - 1;
        const slope = (line.b.price - line.a.price) / (b - a);
        return <line key={line.kind} x1={x(a)} y1={y(line.a.price)} x2={x(end)} y2={y(line.a.price + slope * (end - a))} stroke="#e0a62b" strokeWidth={1.5} />;
      })}
    </g>
  );

  return (
    <TradingChart
      symbol={symbol}
      height={height}
      markers={markers}
      candles={candles}
      levels={levels}
      drawing={markup}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
