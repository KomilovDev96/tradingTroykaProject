import { useId } from 'react';
import { Card, Empty } from 'antd';
import type { PnlCurvePoint } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';

export interface PnlSeries {
  key: string;
  label: string;
  color: string;
  points: PnlCurvePoint[];
}

interface PnlChartProps {
  data: PnlCurvePoint[] | undefined;
  loading?: boolean;
  height?: number;
  /** Two or more lines (one per strategy) instead of the single combined curve. */
  series?: PnlSeries[];
  /** Shown when there is nothing to plot; defaults to «no closed trades yet». */
  emptyText?: string;
}

const fmtSigned = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;

/** One line per strategy on a shared time axis, with a legend (never synthetic: each point is a closed trade). */
function MultiSeriesChart({ series, loading, height, title, ariaLabel }: { series: PnlSeries[]; loading?: boolean; height: number; title: string; ariaLabel: string }) {
  const width = 800;
  const padding = 32;
  const all = series.flatMap((s) => s.points);
  const times = all.map((p) => p.time);
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const values = all.map((p) => p.cumulative);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = max - min || 1;
  const xFor = (time: number) => padding + (t1 === t0 ? 0.5 : (time - t0) / (t1 - t0)) * (width - padding * 2);
  const yFor = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);

  return (
    <Card title={title} loading={loading} className="pnl-card">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={ariaLabel}>
        <line x1={padding} y1={yFor(0)} x2={width - padding} y2={yFor(0)} style={{ stroke: 'var(--border-strong)' }} strokeDasharray="4 4" />
        {series.map((s) => (
          <g key={s.key}>
            <path
              className="pnl-line"
              pathLength={1}
              d={s.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.time)} ${yFor(p.cumulative)}`).join(' ')}
              fill="none"
              style={{ stroke: s.color }}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {s.points.map((p, i) => (
              <circle key={i} cx={xFor(p.time)} cy={yFor(p.cumulative)} r={2.5} style={{ fill: s.color }}>
                <title>{`${s.label}: ${fmtSigned(p.pnlPoints)} → ${p.cumulative.toFixed(2)}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <ul className="pnl-legend">
        {series.map((s) => {
          const last = s.points[s.points.length - 1];
          return (
            <li key={s.key}>
              <i style={{ background: s.color }} />
              <span>{s.label}</span>
              <b className={last.cumulative >= 0 ? 'pos' : 'neg'}>{fmtSigned(last.cumulative)}</b>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Section 36 — cumulative P&L curve, built strictly from real closed trades (never synthetic). */
export function PnlChart({ data, loading, height = 220, series, emptyText }: PnlChartProps) {
  const points = data ?? [];
  const t = useT();
  const gradId = useId().replace(/:/g, '');
  const drawn = (series ?? []).filter((s) => s.points.length > 0);

  if (drawn.length > 1) {
    return <MultiSeriesChart series={drawn} loading={loading} height={height} title={t('pnl.title')} ariaLabel={t('pnl.ariaMulti')} />;
  }

  if (!loading && points.length === 0) {
    return (
      <Card title={t('pnl.title')}>
        <Empty description={emptyText ?? t('pnl.empty')} />
      </Card>
    );
  }

  const width = 800;
  const padding = 32;
  const values = points.map((p) => p.cumulative);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = max - min || 1;

  const xFor = (i: number) => padding + (i / Math.max(1, points.length - 1)) * (width - padding * 2);
  const yFor = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);
  const zeroY = yFor(0);

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(p.cumulative)}`).join(' ');
  const last = points[points.length - 1];
  const lineColor = last && last.cumulative >= 0 ? 'var(--pos)' : 'var(--neg)';

  return (
    <Card title={t('pnl.title')} loading={loading} className="pnl-card">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={t('pnl.aria')}>
        <line x1={padding} y1={zeroY} x2={width - padding} y2={zeroY} style={{ stroke: 'var(--border-strong)' }} strokeDasharray="4 4" />
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: lineColor, stopOpacity: 0.35 }} />
            <stop offset="100%" style={{ stopColor: lineColor, stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        {points.length > 1 && (
          <path className="pnl-area" d={`${path} L ${xFor(points.length - 1)} ${zeroY} L ${xFor(0)} ${zeroY} Z`} fill={`url(#${gradId})`} stroke="none" />
        )}
        <path className="pnl-line" pathLength={1} d={path} fill="none" style={{ stroke: lineColor }} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={i} cx={xFor(i)} cy={yFor(p.cumulative)} r={2.5} style={{ fill: lineColor }}>
            <title>{t('pnl.point', { n: p.tradeIndex, pnl: `${p.pnlPoints >= 0 ? '+' : ''}${p.pnlPoints.toFixed(2)}`, total: p.cumulative.toFixed(2) })}</title>
          </circle>
        ))}
      </svg>
    </Card>
  );
}
