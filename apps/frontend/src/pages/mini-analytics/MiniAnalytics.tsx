import { useMemo, useState } from 'react';
import { Segmented, Skeleton, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { usePnlCurveQuery, useSummaryStatsQuery } from '../../entities/trade/api/queries';
import { useT } from '../../shared/i18n';
import { PnlChart } from '../../widgets/pnl-chart/PnlChart';
import { PairSwitch } from '../../widgets/pair-switch/PairSwitch';

const DAY = 86_400_000;
const HOUR = 3_600_000;
type Days = 7 | 30 | 90;

/**
 * The Mini App's analytics, simplified: a period, four big numbers (result, trades, share in profit, wins/losses)
 * and one curve. Everything else stays on the site.
 */
export function MiniAnalytics() {
  const t = useT();
  const [days, setDays] = useState<Days>(30);
  // Rounded to the hour so the query keys stay the same between renders.
  const range = useMemo(() => {
    const to = Math.ceil(Date.now() / HOUR) * HOUR;
    return { from: to - days * DAY, to };
  }, [days]);
  const summary = useSummaryStatsQuery(range.from, range.to);
  const curve = usePnlCurveQuery(undefined, range);
  const s = summary.data;
  const net = s?.net ?? 0;
  const losses = s ? s.stopLoss : 0;

  return (
    <div className="ma">
      <h1 className="ma-title">{t('nav.analytics')}</h1>
      <Typography.Text type="secondary">{t('mini.an.sub')}</Typography.Text>
      <PairSwitch />
      <Segmented<Days>
        block
        value={days}
        onChange={setDays}
        options={[
          { value: 7, label: t('mini.an.d7') },
          { value: 30, label: t('mini.an.d30') },
          { value: 90, label: t('mini.an.d90') },
        ]}
      />

      {summary.isLoading || !s ? (
        <Skeleton active />
      ) : s.trades === 0 ? (
        <div className="ma-empty">
          <b>{t('af.emptyTitle')}</b>
          <span>{t('mini.an.empty')}</span>
        </div>
      ) : (
        <>
          <div className="ma-hero" style={{ color: net >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
            <span>
              {net > 0 ? '+' : ''}
              {net.toFixed(2)}
              <small> {t('stats.pt')}</small>
            </span>
            <span className="ma-hero__label">{t('mini.an.result')}</span>
          </div>
          <div className="ma-grid">
            <div className="ma-tile"><b>{s.trades}</b><span>{t('mini.an.trades')}</span></div>
            <div className="ma-tile"><b>{Math.round(s.winRate)}%</b><span>{t('mini.an.win')}</span></div>
            <div className="ma-tile"><b style={{ color: 'var(--pos)' }}>{s.profit}</b><span>{t('mini.an.plus')}</span></div>
            <div className="ma-tile"><b style={{ color: 'var(--neg)' }}>{losses}</b><span>{t('mini.an.minus')}</span></div>
          </div>
          <PnlChart data={curve.data} loading={curve.isLoading} height={200} />
        </>
      )}
      <Link to="/trades" className="ma-link">{t('mini.an.all')} →</Link>
    </div>
  );
}
