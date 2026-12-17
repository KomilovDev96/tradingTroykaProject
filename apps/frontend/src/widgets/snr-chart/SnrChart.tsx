import type { ReactNode } from 'react';
import type { SnrCandidate } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

const SHOWN = 130;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GOLD = '#e0a62b';
const BLUE = '#5b9bff';

/**
 * The SNR candidate as a drawing: the level (green when it is a support, red a resistance), the sweep extreme under it, the
 * order block with its 50% mark and the target. Positions come from times, so the same drawing fits any timeframe.
 */
export function snrMarkup(candles: Candle[], c: SnrCandidate | null): ((p: Projector) => ReactNode) | undefined {
  if (!c || candles.length < 2) return undefined;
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
  const mine = c.direction === 'BUY' ? GREEN : RED;
  return ({ x, y, width }: Projector) => (
    <g>
      <line x1={0} y1={y(c.level)} x2={width} y2={y(c.level)} stroke={mine} strokeWidth={1.4} />
      <text x={width - 6} y={y(c.level) - 4} textAnchor="end" fill={mine} fontSize={10} fontWeight={700}>SNR</text>
      {c.sweepExtreme !== null && (
        <g>
          <line x1={0} y1={y(c.sweepExtreme)} x2={width} y2={y(c.sweepExtreme)} stroke={BLUE} strokeWidth={1} strokeDasharray="2 4" />
          <text x={width - 6} y={y(c.sweepExtreme) + (c.direction === 'BUY' ? 12 : -4)} textAnchor="end" fill={BLUE} fontSize={10} fontWeight={700}>SWEEP</text>
        </g>
      )}
      {c.ob && (
        <g>
          <rect x={x(indexOf(c.ob.time))} y={y(c.ob.high)} width={Math.max(0, width - x(indexOf(c.ob.time)))} height={Math.max(3, Math.abs(y(c.ob.low) - y(c.ob.high)))} fill={GOLD} fillOpacity={0.14} stroke={GOLD} strokeOpacity={0.55} />
          <line x1={x(indexOf(c.ob.time))} y1={y(c.ob.mid)} x2={width} y2={y(c.ob.mid)} stroke={GOLD} strokeWidth={1.2} strokeDasharray="6 4" />
          <text x={width - 6} y={y(c.ob.mid) - 3} textAnchor="end" fill={GOLD} fontSize={10} fontWeight={700}>OB 50%</text>
        </g>
      )}
      {c.target !== null && (
        <g>
          <line x1={0} y1={y(c.target)} x2={width} y2={y(c.target)} stroke={mine} strokeWidth={1} strokeDasharray="6 4" />
          <text x={width - 6} y={y(c.target) - 4} textAnchor="end" fill={mine} fontSize={10} fontWeight={700}>TP</text>
        </g>
      )}
    </g>
  );
}

/** Prices the scale must keep in view. */
export const snrInclude = (c: SnrCandidate | null): number[] => (c ? [c.level, ...(c.sweepExtreme !== null ? [c.sweepExtreme] : []), ...(c.target !== null ? [c.target] : [])] : []);

/** «SNR-Kvazimodo» on the live chart. */
export function SnrChart({ candles, candidate, levels }: { candles: Candle[]; candidate: SnrCandidate | null; levels: ChartLevel[] }) {
  return (
    <TradingChart
      candles={candles}
      levels={levels}
      drawing={snrMarkup(candles, candidate)}
      include={snrInclude(candidate)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
