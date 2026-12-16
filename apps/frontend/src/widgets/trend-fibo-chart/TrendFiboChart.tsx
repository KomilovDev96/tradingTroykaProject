import type { ReactNode } from 'react';
import { tfFiboLevel, tfLineAt, type TfFibo, type TfLine, type ZsZone } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';
import { nearestZones } from './nearestZones';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 130;
const FUTURE = 12;
const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GOLD = '#e0a62b';

interface Drawn {
  zones: ZsZone[];
  lines: TfLine[];
  fibo: TfFibo | null;
  labels: { line: string; support: string; resistance: string; global: string; local: string };
}

/** The markup for any timeframe: positions come from times, so the same drawing fits M30 and H4. */
export function trendFiboMarkup(candles: Candle[], { zones, lines, fibo, labels }: Drawn): ((p: Projector) => ReactNode) | undefined {
  if (candles.length < 2) return undefined;
  const last = candles.length - 1;
  const price = candles[last].close;
  // The chart's x axis counts candles (weekends are skipped), so a time becomes the number of the first candle at or after it.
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
  // The usual gap between candles (the middle one, so a weekend or a short first candle does not matter).
  const gaps = candles.slice(1).map((c, i) => c.time - candles[i].time).sort((a, b) => a - b);
  const stepMs = gaps[Math.floor(gaps.length / 2)] || 1;
  const timeAt = (index: number) => (index <= last ? candles[Math.max(0, index)].time : candles[last].time + (index - last) * stepMs);
  const shown = nearestZones(zones, price, 2, candles);
  return ({ x, y, width }: Projector) => (
    <g>
      {shown.map((z) => {
        const support = price >= (z.top + z.bottom) / 2;
        const color = support ? GREEN : RED;
        const from = x(Math.max(0, indexOf(z.since)));
        const height = Math.max(3, y(z.bottom) - y(z.top));
        return (
          <g key={`${z.scope}-${z.bottom}-${z.top}`}>
            <rect x={from} y={y(z.top)} width={Math.max(0, width - from)} height={height} fill={color} fillOpacity={z.scope === 'GLOBAL' ? 0.14 : 0.08} stroke={color} strokeOpacity={0.5} strokeDasharray={z.scope === 'LOCAL' ? '4 3' : undefined} />
            <text x={width - 6} y={support ? y(z.top) + height + 11 : y(z.top) - 4} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>
              {z.scope === 'GLOBAL' ? labels.global : labels.local} · {support ? labels.support : labels.resistance}
            </text>
          </g>
        );
      })}
      {lines.map((line) => {
        const from = indexOf(line.t1);
        const end = last + FUTURE;
        const at = (index: number) => tfLineAt(line, timeAt(index));
        return (
          <g key={line.side}>
            <line x1={x(from)} y1={y(at(from))} x2={x(end)} y2={y(at(end))} stroke={GOLD} strokeWidth={1.8} />
            <text x={x(Math.max(from, last - 14))} y={y(at(Math.max(from, last - 14))) - 6} fill={GOLD} fontSize={11} fontWeight={700}>
              {labels.line}
            </text>
          </g>
        );
      })}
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
}

/** Prices the scale must keep in view, so a trend line far from the candles is not cut off. */
export function trendFiboInclude(candles: Candle[], lines: TfLine[], fibo: TfFibo | null): number[] {
  const out: number[] = [];
  const time = candles.at(-1)?.time;
  const price = candles.at(-1)?.close ?? 0;
  // A line far from the price would squash the candles, so only the near ones widen the scale.
  if (time !== undefined) for (const line of lines) if (Math.abs(tfLineAt(line, time) - price) <= price * 0.04) out.push(tfLineAt(line, time));
  if (fibo) out.push(fibo.zero, fibo.one);
  return out;
}

export function useTrendFiboLabels(): Drawn['labels'] {
  const t = useT();
  return { line: t('tf.line'), support: t('zs.support'), resistance: t('zs.resistance'), global: t('zs.scope.GLOBAL'), local: t('zs.scope.LOCAL') };
}

/** «Trend + Fibo» on the live chart: zones, the main trend lines from the 4-hour swings and the Fibonacci of the last move. */
export function TrendFiboChart({ candles, zones, lines, fibo, levels }: { candles: Candle[]; zones: ZsZone[]; lines: TfLine[]; fibo: TfFibo | null; levels: ChartLevel[] }) {
  const labels = useTrendFiboLabels();
  return (
    <TradingChart
      candles={candles}
      levels={levels}
      drawing={trendFiboMarkup(candles, { zones, lines, fibo, labels })}
      include={trendFiboInclude(candles, lines, fibo)}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
