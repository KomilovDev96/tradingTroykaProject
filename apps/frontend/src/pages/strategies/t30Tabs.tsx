import type { T30Output } from '@troyka/strategy-engine';
import { Alert, Card, Space, Table, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { TROYKA_30 } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';
const GOLD = '#e0a62b';
const GREY = '#8c8c8c';

/** The four levels, the fixed price, and — when a signal is armed — its three extremes and entry level. */
function chartLevels(o: T30Output, t: ReturnType<typeof useT>): ChartLevel[] {
  const { grid, setup } = o;
  if (!grid) return [];
  const kind = setup?.direction === 'BUY' ? 'Low' : 'High';
  return [
    { price: grid.upper2, color: RED, title: t('t30.up2'), lineStyle: 0 },
    { price: grid.upper1, color: RED, title: t('t30.up1'), lineStyle: 2 },
    { price: grid.fixedPrice, color: GOLD, title: t('t30.fixed'), lineStyle: 0 },
    { price: grid.lower1, color: GREEN, title: t('t30.low1'), lineStyle: 2 },
    { price: grid.lower2, color: GREEN, title: t('t30.low2'), lineStyle: 0 },
    ...(setup
      ? [
          ...setup.extremes.map((e, i) => ({ price: e.price, color: GREY, title: t('t30.extreme', { kind, n: i + 1 }), lineStyle: 2 })),
          { price: setup.level, color: BLUE, title: t('t30.level', { direction: setup.direction }), lineStyle: 0 },
        ]
      : []),
  ];
}

/** Analysis: the reference candle, the levels, today's figures and the recalculation history. */
export function T30AnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.t30Output);
  const candles = useMarketStore((s) => s.t30Candles);
  const timezone = useMarketStore((s) => s.timezone);
  if (!o) return <Waiting />;
  const { grid, analytics } = o;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M30" liveCandles={candles} levels={chartLevels(o, t)} title={t('t30.chartTitle')} />
      {grid ? (
        <>
          <StatRow
            stats={[
              { label: t('strat.a.price'), value: fmt(o.currentPrice) },
              { label: t('t30.fixed'), value: fmt(grid.fixedPrice), color: GOLD },
              { label: t('t30.old'), value: fmt(grid.reference.range) },
              { label: t('t30.today'), value: o.todayRange === null ? t('t30.todayWait') : fmt(o.todayRange) },
            ]}
          />
          <StatRow
            stats={[
              { label: t('t30.up1'), value: fmt(grid.upper1), color: RED },
              { label: t('t30.up2'), value: fmt(grid.upper2), color: RED },
              { label: t('t30.low1'), value: fmt(grid.lower1), color: GREEN },
              { label: t('t30.low2'), value: fmt(grid.lower2), color: GREEN },
            ]}
          />
          <Typography.Text type="secondary">{t('t30.fixedAt', { time: formatDateTime(grid.fixedAt, timezone) })}</Typography.Text>
        </>
      ) : (
        <Alert type="warning" showIcon title={t('t30.noGrid')} />
      )}
      {analytics && (
        <Card size="small" title={t('t30.analytics')}>
          <StatRow
            stats={[
              { label: t('t30.max'), value: fmt(analytics.max) },
              { label: t('t30.min'), value: fmt(analytics.min) },
              { label: t('t30.mean'), value: fmt(analytics.mean) },
              { label: t('t30.range'), value: fmt(analytics.range) },
              { label: t('t30.boundUp'), value: fmt(analytics.upperBound) },
              { label: t('t30.boundDown'), value: fmt(analytics.lowerBound) },
            ]}
          />
        </Card>
      )}
      <Card size="small" title={t('t30.history')}>
        <Table
          size="small"
          rowKey={(h) => `${h.time}-${h.kind}`}
          dataSource={o.history}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          scroll={{ x: true }}
          locale={{ emptyText: t('t30.noHistory') }}
          columns={[
            { title: t('t30.time'), render: (_, h) => formatDateTime(h.time, timezone) },
            { title: t('t30.event'), render: (_, h) => t(`t30.k.${h.kind}` as const) },
            { title: t('t30.price'), render: (_, h) => fmt(h.price) },
            { title: t('t30.up2'), render: (_, h) => fmt(h.upper2) },
            { title: t('t30.low2'), render: (_, h) => fmt(h.lower2) },
          ]}
        />
      </Card>
    </Space>
  );
}

/** Real time: the armed signal or the open position with its trailing stop. */
export function T30EntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.t30Output);
  const candles = useMarketStore((s) => s.t30Candles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(TROYKA_30).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { setup } = o;
  const levels: ChartLevel[] = [
    ...chartLevels(o, t),
    ...(mine
      ? [
          { price: mine.entryPrice, color: BLUE, title: t('fibo.d.entry'), lineStyle: 0 },
          { price: mine.stopLoss, color: RED, title: t('fibo.d.stop'), lineStyle: 0 },
          { price: mine.takeProfit1, color: GREEN, title: 'TP1', lineStyle: 2 },
        ]
      : []),
  ];
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const status = mine ? t('t30.status.position') : setup ? t('t30.status.setup', { direction: setup.direction, level: priceText(setup.level) }) : t('t30.status.levels');

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M30" liveCandles={candles} levels={levels} title={t('t30.chartTitle')} />

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('signal.title')}</span>
          <Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
            {mine ? mine.direction : t('phase.WAITING')}
          </Tag>
        </div>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert type="info" showIcon title={`${t('t30.status')}: ${status}`} />
          {mine ? (
            <>
              <Typography.Text>{t('fibo.q.entryAt', { price: priceText(mine.entryPrice), time: formatDateTime(mine.confirmationTime, timezone) })}</Typography.Text>
              <PlanLadder
                entry={mine.entryPrice}
                rows={[
                  { label: t('strat.e.entry'), price: mine.entryPrice, color: BLUE },
                  { label: t('strat.e.stop'), price: mine.stopLoss, color: RED },
                  { label: 'TP1', price: mine.takeProfit1, color: GREEN },
                  { label: 'TP2', price: mine.takeProfit2, color: GREEN },
                  { label: 'TP3', price: mine.takeProfit3, color: GREEN },
                ]}
              />
              <Typography.Text type="secondary">{t('t30.trail')}</Typography.Text>
              {pnl !== null && (
                <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                  {pnl >= 0 ? '+' : ''}
                  {priceText(pnl)}
                </Typography.Text>
              )}
              <ClosePositionButton strategy={TROYKA_30} />
            </>
          ) : setup ? (
            <>
              <Typography.Text>{t('t30.setup', { direction: setup.direction })}</Typography.Text>
              <StatRow
                stats={[
                  ...setup.extremes.map((e, i) => ({ label: `${t('t30.extreme', { kind: setup.direction === 'BUY' ? 'Low' : 'High', n: i + 1 })} · ${formatDateTime(e.time, timezone)}`, value: fmt(e.price) })),
                  { label: t('t30.level', { direction: setup.direction }), value: fmt(setup.level), color: BLUE },
                ]}
              />
            </>
          ) : (
            <Typography.Text type="secondary">{t('t30.noSetup')}</Typography.Text>
          )}
        </Space>
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.t30.when1', 'strat.e.t30.when2', 'strat.e.t30.when3']} />
        <RecentTrades strategy={TROYKA_30} />
      </div>
      <DeskResults strategy={TROYKA_30} />
    </Space>
  );
}
