import type { ReactNode } from 'react';
import type { BsAnalysis } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 120;
const FUTURE = 8;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

/**
 * «Bank manipulyatsiyasi» as a drawing: the newest swing high and swing low (the liquidity that banks hunt) as lines from the candle
 * where they formed, and the sweep (the shadow that went beyond a level) circled. Positions come from times, so the drawing fits any timeframe.
 */
export function bankSweepMarkup(candles: Candle[], analysis: BsAnalysis | null): ((p: Projector) => ReactNode) | undefined {
  if (!analysis || candles.length < 2) return undefined;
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
  const { swingHigh, swingLow, sweep } = analysis;
  return ({ x, y, width }: Projector) => (
    <g>
      {[
        { swing: swingHigh, color: RED, label: 'SWING HIGH' },
        { swing: swingLow, color: GREEN, label: 'SWING LOW' },
      ].map(({ swing, color, label }) =>
        swing ? (
          <g key={label}>
            <line x1={Math.max(0, x(indexOf(swing.time)))} y1={y(swing.price)} x2={width} y2={y(swing.price)} stroke={color} strokeWidth={1.2} strokeDasharray="5 4" strokeOpacity={0.85} />
            <text x={width - 6} y={y(swing.price) - 4} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>{label}</text>
          </g>
        ) : null,
      )}
      {sweep &&
        (() => {
          const cx = x(indexOf(sweep.time));
          if (cx < 0 || cx > width) return null;
          return (
            <g>
              <circle cx={cx} cy={y(sweep.extreme)} r={6} fill="none" stroke={BLUE} strokeWidth={1.6} />
              <text x={cx + 9} y={y(sweep.extreme) + (sweep.direction === 'BUY' ? 12 : -6)} fill={BLUE} fontSize={10} fontWeight={700}>SWEEP</text>
            </g>
          );
        })()}
    </g>
  );
}

/** Prices the scale must keep in view: both swing levels. */
export const bankSweepInclude = (analysis: BsAnalysis | null): number[] => [analysis?.swingHigh?.price, analysis?.swingLow?.price].filter((p): p is number => typeof p === 'number');

/** «Bank manipulyatsiyasi» on the live chart. */
export function BankSweepChart({ candles, analysis, chartLevels }: { candles: Candle[]; analysis: BsAnalysis | null; chartLevels: ChartLevel[] }) {
  return (
    <TradingChart
      candles={candles}
      levels={chartLevels}
      drawing={bankSweepMarkup(candles, analysis)}
      include={bankSweepInclude(analysis)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
