import type { ReactNode } from 'react';
import { tfFiboLevel, tfLineAt, TF_M30_MS, type TfFibo, type TfLine, type ZsZone } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 12;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';

/** «Trend + Fibo» on the live chart: zones, the main trend line from the 4-hour swings and the Fibonacci of the last move. */
export function TrendFiboChart({ candles, zones, line, fibo, levels }: { candles: Candle[]; zones: ZsZone[]; line: TfLine | null; fibo: TfFibo | null; levels: ChartLevel[] }) {
  const t = useT();
  const price = candles.at(-1)?.close ?? 0;
  const first = candles[0]?.time ?? 0;
  /** A fractional candle index for any time (the line starts hours before the shown candles). */
  const indexOf = (time: number) => (time - first) / TF_M30_MS;

  const markup = ({ x, y, width }: Projector): ReactNode => {
    const last = candles.length - 1;
    return (
      <g>
        {zones.map((z) => {
          const support = price >= (z.top + z.bottom) / 2;
          const color = support ? GREEN : RED;
          const from = x(Math.max(0, indexOf(z.since)));
          const height = Math.max(3, y(z.bottom) - y(z.top));
          return (
            <rect key={`${z.scope}-${z.bottom}-${z.top}`} x={from} y={y(z.top)} width={Math.max(0, width - from)} height={height} fill={color} fillOpacity={z.scope === 'GLOBAL' ? 0.14 : 0.08} stroke={color} strokeOpacity={0.5} strokeDasharray={z.scope === 'LOCAL' ? '4 3' : undefined} />
          );
        })}
        {line && last > 0 && (
          <g>
            <line x1={x(indexOf(line.t1))} y1={y(line.p1)} x2={x(last + FUTURE)} y2={y(tfLineAt(line, first + (last + FUTURE) * TF_M30_MS))} stroke="#e0a62b" strokeWidth={1.6} />
            <text x={x(last)} y={y(tfLineAt(line, first + last * TF_M30_MS)) - 6} fill="#e0a62b" fontSize={11} fontWeight={700}>
              {t('tf.line')}
            </text>
          </g>
        )}
        {fibo &&
          [0, 0.5, 0.618, 1].map((ratio) => {
            const level = tfFiboLevel(fibo, ratio);
            const key = ratio === 0.618;
            return (
              <g key={ratio}>
                <line x1={x(Math.max(0, indexOf(fibo.time)))} y1={y(level)} x2={width} y2={y(level)} stroke={key ? '#ffd666' : '#8899aa'} strokeWidth={key ? 1.6 : 1} strokeDasharray="5 4" />
                <text x={width - 6} y={y(level) - 3} textAnchor="end" fill={key ? '#ffd666' : '#8899aa'} fontSize={10} fontWeight={key ? 700 : 400}>
                  {ratio}
                </text>
              </g>
            );
          })}
      </g>
    );
  };

  return <TradingChart candles={candles} levels={levels} drawing={markup} focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined} />;
}
