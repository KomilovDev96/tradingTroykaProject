import type { ReactNode } from 'react';
import type { KbBias } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GOLD = '#e0a62b';
const BLUE = '#5b9bff';

/**
 * The daily bias as a drawing: the swept level of the previous day, today's extreme, the equilibrium (EQ), the structure
 * the move travels to, and the POI band (the candle that made the extreme). Positions come from times, so the same
 * drawing fits any timeframe.
 */
export function kunlikBiasMarkup(candles: Candle[], bias: KbBias | null): ((p: Projector) => ReactNode) | undefined {
  if (!bias || candles.length < 2) return undefined;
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
  const from = indexOf(bias.dayStart);
  const buy = bias.direction === 'BUY';
  const mine = buy ? GREEN : RED;
  const poi = bias.poi;
  const lines: { price: number; color: string; label: string; dash?: string }[] = [
    { price: bias.structure, color: mine, label: 'HIGH1' },
    { price: bias.eq, color: GOLD, label: 'EQ', dash: '6 4' },
    { price: bias.sweepLevel, color: BLUE, label: buy ? 'LOW1' : 'HIGH1', dash: '2 4' },
  ];
  if (!buy) lines[0].label = 'LOW1';
  return ({ x, y, width }: Projector) => {
    const left = x(from);
    return (
      <g>
        {poi && (
          <rect x={x(indexOf(poi.time))} y={y(Math.max(poi.extreme, poi.edge))} width={Math.max(0, width - x(indexOf(poi.time)))} height={Math.max(3, Math.abs(y(poi.extreme) - y(poi.edge)))} fill={mine} fillOpacity={0.14} stroke={mine} strokeOpacity={0.55} />
        )}
        {lines.map((l) => (
          <g key={l.label + l.price}>
            <line x1={left} y1={y(l.price)} x2={width} y2={y(l.price)} stroke={l.color} strokeWidth={1.3} strokeDasharray={l.dash} />
            <text x={width - 6} y={y(l.price) - 4} textAnchor="end" fill={l.color} fontSize={10} fontWeight={700}>{l.label}</text>
          </g>
        ))}
        {poi && (
          <text x={width - 6} y={y(poi.extreme) + (buy ? 12 : -4)} textAnchor="end" fill={mine} fontSize={10} fontWeight={700}>POI</text>
        )}
      </g>
    );
  };
}

/** Prices the scale must keep in view: the structure and today's extreme. */
export const kunlikBiasInclude = (bias: KbBias | null): number[] => (bias ? [bias.structure, bias.extreme] : []);

/** «Kunlik Bias» on the live chart. */
export function KunlikBiasChart({ candles, bias, levels }: { candles: Candle[]; bias: KbBias | null; levels: ChartLevel[] }) {
  return (
    <TradingChart
      candles={candles}
      levels={levels}
      drawing={kunlikBiasMarkup(candles, bias)}
      include={kunlikBiasInclude(bias)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
