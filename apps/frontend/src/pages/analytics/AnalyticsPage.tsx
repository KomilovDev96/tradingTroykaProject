import { Button, Card, Empty, Space } from 'antd';
import {
  useByDayStatsQuery,
  useByDirectionStatsQuery,
  usePnlCurveQuery,
  usePnlCurvesQuery,
  useStopLossStatsQuery,
  useSummaryStatsQuery,
} from '../../entities/trade/api/queries';
import { useAiStats } from '../../entities/ai/api/ai';
import { useMeQuery } from '../../entities/session/api/session';
import { AiStatsCard } from '../../widgets/ai-stats/AiStatsCard';
import { AI, strategyHex, strategyNameKey } from '../../entities/strategy/model/types';
import { KpiRow } from '../../widgets/stats-cards/KpiRow';
import { SummaryStatCards } from '../../widgets/stats-cards/SummaryStatCards';
import { ByDirectionStatsCard, DayOfWeekTable, StopLossStatsCard } from '../../widgets/stats-cards/BreakdownStats';
import { PnlChart, type PnlSeries } from '../../widgets/pnl-chart/PnlChart';
import { PnlCalendar } from '../../widgets/pnl-calendar/PnlCalendar';
import { PairSwitch } from '../../widgets/pair-switch/PairSwitch';
import { TradeFeed } from '../../widgets/trade-feed/TradeFeed';
import { AnalyticsFilterBar } from '../../widgets/analytics-filters/AnalyticsFilterBar';
import { useAnalyticsFilters } from '../../features/analytics-filters/model/useAnalyticsFilters';
import { useMarketStore } from '../../entities/market/model/store';
import { useT } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';

export function AnalyticsPage() {
  const t = useT();
  const filters = useAnalyticsFilters();
  const symbol = useMarketStore((s) => s.symbol);
  const { range, apiStrategies, splitStrategies, timezone } = filters;
  const isSuperAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const { from, to } = range;

  const summary = useSummaryStatsQuery(from, to, apiStrategies);
  const byDirection = useByDirectionStatsQuery(from, to, apiStrategies);
  const stopLoss = useStopLossStatsQuery(from, to, apiStrategies);
  const byDay = useByDayStatsQuery(from, to, timezone, apiStrategies);
  const pnlCurve = usePnlCurveQuery(apiStrategies, range);
  const splitCurves = usePnlCurvesQuery(splitStrategies, range);
  const aiSelected = isSuperAdmin && apiStrategies?.length === 1 && apiStrategies[0] === AI;
  const aiStats = useAiStats(from, to, aiSelected);

  const series: PnlSeries[] | undefined = splitStrategies?.map((id, i) => ({
    key: id,
    label: t(strategyNameKey(id)),
    color: strategyHex(id),
    points: splitCurves[i]?.data ?? [],
  }));

  const loading = summary.isLoading;
  const busy = summary.isFetching || pnlCurve.isFetching;
  const empty = !loading && summary.data !== undefined && summary.data.trades === 0;

  return (
    <div className="page analytics-page af-page">
      <PageTitle>{t('nav.analytics')}</PageTitle>
      <PairSwitch />
      <AnalyticsFilterBar filters={filters} />

      <div className={`af-content${busy ? ' af-content--busy' : ''}`} aria-busy={busy}>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          {isSuperAdmin && <PnlCalendar symbol={symbol} strategies={apiStrategies} timezone={timezone} />}
          {empty ? (
            <Card className="af-empty">
              <Empty
                description={
                  <>
                    <div className="af-empty__title">{t('af.emptyTitle')}</div>
                    <div className="af-empty__hint">{t('af.emptyHint')}</div>
                  </>
                }
              >
                {filters.activeCount > 0 && <Button onClick={filters.reset}>{t('af.reset')}</Button>}
              </Empty>
            </Card>
          ) : (
            <>
              <TradeFeed title={t('af.history')} filters={{ from, to, strategies: apiStrategies, closedOnly: true, symbol }} />
              <h2 className="home-heading" style={{ margin: '8px 0 0' }}>
                {t('feed.stats')}
              </h2>
              {aiSelected && <AiStatsCard stats={aiStats.data} loading={aiStats.isLoading} trades={summary.data?.trades ?? 0} net={summary.data?.net ?? 0} />}
              <KpiRow stats={summary.data} curve={pnlCurve.data} loading={loading} />
              <PnlChart data={pnlCurve.data} series={series} loading={loading || pnlCurve.isLoading} height={300} />
              <SummaryStatCards title={t('stats.title')} stats={summary.data} loading={loading} />
              <ByDirectionStatsCard stats={byDirection.data} loading={byDirection.isLoading} />
              <StopLossStatsCard stats={stopLoss.data} loading={stopLoss.isLoading} />
              <DayOfWeekTable data={byDay.data} loading={byDay.isLoading} />
            </>
          )}
        </Space>
      </div>
    </div>
  );
}
