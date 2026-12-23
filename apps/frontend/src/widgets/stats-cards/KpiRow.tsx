import { Skeleton } from 'antd';
import type { PnlCurvePoint, SummaryStats } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';

/** Largest peak-to-trough drop of the cumulative P&L curve; computed from real closed trades only. */
export function maxDrawdown(curve: PnlCurvePoint[] | undefined): number {
  let peak = 0;
  let worst = 0;
  for (const p of curve ?? []) {
    peak = Math.max(peak, p.cumulative);
    worst = Math.max(worst, peak - p.cumulative);
  }
  return worst;
}

interface KpiRowProps {
  stats: SummaryStats | undefined;
  curve: PnlCurvePoint[] | undefined;
  loading?: boolean;
}

/** The headline numbers: big Space Grotesk values, colored only once there is a result. */
export function KpiRow({ stats, curve, loading }: KpiRowProps) {
  const t = useT();
  const net = stats?.net ?? 0;
  const items = [
    { key: 'net', label: t('stats.net'), value: `${net > 0 ? '+' : ''}${net.toFixed(2)}`, unit: t('stats.pt'), tone: net === 0 ? '' : net > 0 ? 'pos' : 'neg', primary: true, hint: t('kpi.net') },
    { key: 'win', label: t('stats.winRate'), value: (stats?.winRate ?? 0).toFixed(1), unit: '%', tone: '', hint: t('kpi.win') },
    { key: 'trades', label: t('stats.trades'), value: String(stats?.trades ?? 0), unit: '', tone: '', hint: t('kpi.trades') },
    { key: 'dd', label: t('stats.maxDrawdown'), value: maxDrawdown(curve).toFixed(2), unit: t('stats.pt'), tone: maxDrawdown(curve) > 0 ? 'neg' : '', hint: t('kpi.drawdown') },
  ];

  return (
    <div className="kpi-grid">
      {items.map((it) => (
        <div key={it.key} className={`kpi${it.primary ? ' kpi--primary' : ''}`}>
          <div className="kpi__label">{it.label}</div>
          {loading ? (
            <Skeleton.Input active size="small" style={{ width: 120 }} />
          ) : (
            <div className={`kpi__value display-font ${it.tone ? `kpi__value--${it.tone}` : ''}`}>
              {it.value}
              {it.unit && <span className="kpi__unit">{it.unit}</span>}
            </div>
          )}
          <div className="kpi__hint">{it.hint}</div>
        </div>
      ))}
    </div>
  );
}
