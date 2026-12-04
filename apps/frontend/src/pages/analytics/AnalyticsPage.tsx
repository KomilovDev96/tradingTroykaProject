import { useState } from 'react';
import { Segmented, Space } from 'antd';
import {
  useByDayStatsQuery,
  useByDirectionStatsQuery,
  usePnlCurveQuery,
  useStopLossStatsQuery,
  useSummaryStatsQuery,
} from '../../entities/trade/api/queries';
import { useAiStats } from '../../entities/ai/api/ai';
import { useMeQuery } from '../../entities/session/api/session';
import { AiStatsCard } from '../../widgets/ai-stats/AiStatsCard';
import { useMarketStore } from '../../entities/market/model/store';
import { AI, AI_LONG, LONG_TERM, SCALPING, type StrategyId } from '../../entities/strategy/model/types';
import { PeriodSelector } from '../../shared/ui/PeriodSelector';
import { resolvePeriod, type PeriodKey, type PeriodRange } from '../../shared/lib/period';
import { KpiRow } from '../../widgets/stats-cards/KpiRow';
import { SummaryStatCards } from '../../widgets/stats-cards/SummaryStatCards';
import { ByDirectionStatsCard, DayOfWeekTable, StopLossStatsCard } from '../../widgets/stats-cards/BreakdownStats';
import { PnlChart } from '../../widgets/pnl-chart/PnlChart';
import { useT } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';

export function AnalyticsPage() {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [customRange, setCustomRange] = useState<PeriodRange>();
  const [strategy, setStrategy] = useState<StrategyId | 'ALL'>('ALL');
  const isSuperAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const selected = strategy === 'ALL' ? undefined : strategy;

  const { from, to } = resolvePeriod(period, timezone, customRange);

  const summary = useSummaryStatsQuery(from, to, selected);
  const byDirection = useByDirectionStatsQuery(from, to, selected);
  const stopLoss = useStopLossStatsQuery(from, to, selected);
  const byDay = useByDayStatsQuery(from, to, timezone, selected);
  const pnlCurve = usePnlCurveQuery(selected);
  const aiSelected = isSuperAdmin && strategy === AI;
  const aiStats = useAiStats(from, to, aiSelected);

  return (
    <Space orientation="vertical" size="large" className="page analytics-page">
      <PageTitle>{t('nav.analytics')}</PageTitle>
      <Segmented
        value={strategy}
        onChange={(v) => setStrategy(v as StrategyId | 'ALL')}
        options={[
          { value: 'ALL', label: t('trades.allStrategies') },
          { value: SCALPING, label: t('strategyName.scalping') },
          { value: LONG_TERM, label: t('strategyName.longTerm') },
          ...(isSuperAdmin ? [{ value: AI, label: t('strategyName.ai') }, { value: AI_LONG, label: t('strategyName.aiLong') }] : []),
        ]}
      />
      <PeriodSelector period={period} onPeriodChange={setPeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />

      {aiSelected && <AiStatsCard stats={aiStats.data} loading={aiStats.isLoading} trades={summary.data?.trades ?? 0} net={summary.data?.net ?? 0} />}
      <KpiRow stats={summary.data} curve={pnlCurve.data} loading={summary.isLoading} />
      <PnlChart data={pnlCurve.data} loading={pnlCurve.isLoading} height={300} />
      <SummaryStatCards title={t('stats.title')} stats={summary.data} loading={summary.isLoading} />
      <ByDirectionStatsCard stats={byDirection.data} loading={byDirection.isLoading} />
      <StopLossStatsCard stats={stopLoss.data} loading={stopLoss.isLoading} />
      <DayOfWeekTable data={byDay.data} loading={byDay.isLoading} />
    </Space>
  );
}
