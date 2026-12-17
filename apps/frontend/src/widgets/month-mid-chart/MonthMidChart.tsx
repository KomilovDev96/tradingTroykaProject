import type { ReactNode } from 'react';
import type { MmLevels } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 160;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GOLD = '#e0a62b';
const BLUE = '#5b9bff';

/**
 * The month as a drawing: the four prices the strategy trades at (upper demand level, zone /2, zone /4, lower demand level),
 * the highest and the lowest price of the period with their second ones, and the end of the analysis day. Positions come from
 * times, so the same drawing fits any timeframe.
 */
export function monthMidMarkup(candles: Candle[], levels: MmLevels | null): ((p: Projector) => ReactNode) | undefined {
  if (!levels || candles.length < 2) return undefined;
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
  const lines: { price: number; color: string; label: string; dash?: string; width: number }[] = [
    { price: levels.upper, color: GREEN, label: 'UP', dash: '2 4', width: 1.3 },
    { price: levels.half, color: GOLD, label: '/2', width: 1.6 },
    { price: levels.quarter, color: GOLD, label: '/4', dash: '6 4', width: 1.3 },
    { price: levels.lower, color: RED, label: 'DOWN', dash: '2 4', width: 1.3 },
  ];
  const marks = [
    { time: levels.max1Time, price: levels.max1, label: 'MAX1' },
    { time: levels.max2Time, price: levels.max2, label: 'MAX2' },
    { time: levels.min1Time, price: levels.min1, label: 'MIN1' },
    { time: levels.min2Time, price: levels.min2, label: 'MIN2' },
  ];
  return ({ x, y, width }: Projector) => {
    const analysisX = x(indexOf(levels.analysisEnd));
    return (
      <g>
        {analysisX > 0 && analysisX < width && (
          <g>
            <line x1={analysisX} y1={0} x2={analysisX} y2={9999} stroke={BLUE} strokeOpacity={0.5} strokeDasharray="3 5" />
            <text x={analysisX + 4} y={12} fill={BLUE} fontSize={10} fontWeight={700}>15</text>
          </g>
        )}
        {lines.map((l) => (
          <g key={l.label}>
            <line x1={0} y1={y(l.price)} x2={width} y2={y(l.price)} stroke={l.color} strokeWidth={l.width} strokeDasharray={l.dash} />
            <text x={width - 6} y={y(l.price) - 4} textAnchor="end" fill={l.color} fontSize={10} fontWeight={700}>{l.label}</text>
          </g>
        ))}
        {marks.map((m) => {
          const cx = x(indexOf(m.time));
          if (cx < 0 || cx > width) return null;
          return (
            <g key={m.label}>
              <circle cx={cx} cy={y(m.price)} r={3.5} fill="none" stroke={BLUE} strokeWidth={1.4} />
              <text x={cx + 6} y={y(m.price) + (m.label.startsWith('MAX') ? -5 : 12)} fill={BLUE} fontSize={9} fontWeight={700}>{m.label}</text>
            </g>
          );
        })}
      </g>
    );
  };
}

/** Prices the scale must keep in view: all four prices and the extremes. */
export const monthMidInclude = (levels: MmLevels | null): number[] => (levels ? [levels.upper, levels.lower, levels.max1, levels.min1] : []);

/** «Month Mid» on the live chart. */
export function MonthMidChart({ candles, levels, chartLevels }: { candles: Candle[]; levels: MmLevels | null; chartLevels: ChartLevel[] }) {
  return (
    <TradingChart
      candles={candles}
      levels={chartLevels}
      drawing={monthMidMarkup(candles, levels)}
      include={monthMidInclude(levels)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
