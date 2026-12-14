import { Col, Row, Space } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { LONG_TERM, SCALPING, type StrategyId } from '../../entities/strategy/model/types';
import { usePnlCurveQuery, useSummaryStatsQuery } from '../../entities/trade/api/queries';
import { useT } from '../../shared/i18n';
import { resolvePeriod } from '../../shared/lib/period';
import { LongTermSignalPanel } from '../../widgets/long-term-signal/LongTermSignalPanel';
import { MarketHeader } from '../../widgets/market-header/MarketHeader';
import { OpenTrades } from '../../widgets/open-trades/OpenTrades';
import { PnlChart } from '../../widgets/pnl-chart/PnlChart';
import { SignalPanel } from '../../widgets/signal-panel/SignalPanel';
import { SpeedometerCard } from '../../widgets/speedometer/SpeedometerCard';
import { PerformanceCard } from '../../widgets/stats-cards/PerformanceCard';
import { StrategyPanel } from '../../widgets/strategy-panel/StrategyPanel';

/** Open positions, today and week results and the profit curve of one strategy. */
export function DeskResults({ strategy }: { strategy: StrategyId }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const today = resolvePeriod('today', timezone);
  const week = resolvePeriod('this_week', timezone);
  const todayStats = useSummaryStatsQuery(today.from, today.to, strategy);
  const weekStats = useSummaryStatsQuery(week.from, week.to, strategy);
  const pnlCurve = usePnlCurveQuery(strategy);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <OpenTrades strategy={strategy} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <PerformanceCard title={t('dashboard.today')} stats={todayStats.data} loading={todayStats.isLoading} />
        </Col>
        <Col xs={24} lg={12}>
          <PerformanceCard title={t('dashboard.week')} stats={weekStats.data} loading={weekStats.isLoading} />
        </Col>
      </Row>
      <PnlChart data={pnlCurve.data} loading={pnlCurve.isLoading} />
    </Space>
  );
}

/** What the separate trading panel of a Troika strategy showed, now part of its real-time trading tab. */
export function TradingDesk({ strategy }: { strategy: typeof SCALPING | typeof LONG_TERM }) {
  const longTerm = strategy === LONG_TERM;

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <MarketHeader strategy={strategy} />
      {longTerm ? <LongTermSignalPanel /> : <SignalPanel />}
      {longTerm ? <SpeedometerCard /> : <StrategyPanel />}
      <DeskResults strategy={strategy} />
    </Space>
  );
}
