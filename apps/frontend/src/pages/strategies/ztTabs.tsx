import { Alert, Card, Progress, Space, Table, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { ZONA_TROYKA } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT, type TranslationKey } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { ZonaTroykaChart } from '../../widgets/zona-troyka-chart/ZonaTroykaChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

const trendKey = (trend: 'UP' | 'DOWN' | null): TranslationKey => (trend === 'UP' ? 'zt.trendUp' : trend === 'DOWN' ? 'zt.trendDown' : 'zt.trendNone');
const trendColor = (trend: 'UP' | 'DOWN' | null) => (trend === 'UP' ? GREEN : trend === 'DOWN' ? RED : undefined);

/** Analysis: the 4-hour trend, the zones, and how the stop follows the price. */
export function ZtAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.ztOutput);
  const candles = useMarketStore((s) => s.ztCandles);
  if (!o) return <Waiting />;
  const a = o.analysis;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M5" liveCandles={candles} levels={[]} title={t('zt.chartTitle')} drawing={<ZonaTroykaChart candles={candles} analysis={a} chartLevels={[]} />} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('zt.trend'), value: t(trendKey(a.trend)), color: trendColor(a.trend) },
          { label: t('zt.atr4h'), value: fmt(a.atr4h) },
          { label: t('zt.zonesCount'), value: String(a.zones.length) },
        ]}
      />
      {a.trend === null ? <Alert type="warning" showIcon title={t('zt.noTrend')} /> : a.zoneNow ? <Alert type="success" showIcon title={t('zt.inZone', { top: fmt(a.zoneNow.top), bottom: fmt(a.zoneNow.bottom) })} /> : <Alert type="info" showIcon title={t('zt.outZone')} />}
      <Card size="small" title={t('zt.zonesTitle')}>
        <Table
          size="small"
          pagination={false}
          rowKey={(z) => `${z.kind}-${z.time}`}
          dataSource={[...a.zones].sort((x, y) => y.top - x.top)}
          columns={[
            { title: t('zt.col.kind'), dataIndex: 'kind', render: (k: string) => <Tag color={k === 'HIGH' ? 'red' : 'green'}>{k === 'HIGH' ? t('zt.kindHigh') : t('zt.kindLow')}</Tag> },
            { title: t('zt.col.top'), dataIndex: 'top', render: (v: number) => fmt(v) },
            { title: t('zt.col.bottom'), dataIndex: 'bottom', render: (v: number) => fmt(v) },
          ]}
          locale={{ emptyText: t('zt.noZones') }}
        />
      </Card>
      <Card size="small" title={t('zt.formulaTitle')}>
        <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8 }}>
          <li>{t('zt.f.stop')}</li>
          <li>{t('zt.f.step')}</li>
          <li>{t('zt.f.noTp')}</li>
        </ol>
      </Card>
      <Alert type="info" showIcon title={t('zt.hint')} />
    </Space>
  );
}

/** Real time: how close the next entry is, and the open positions. */
export function ZtEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.ztOutput);
  const candles = useMarketStore((s) => s.ztCandles);
  const open = useOpenTradesQuery(ZONA_TROYKA).data ?? [];
  if (!o) return <Waiting />;
  const a = o.analysis;
  const levels: ChartLevel[] = open.flatMap((trade) => [
    { price: trade.entryPrice, color: BLUE, title: `${trade.timeframe === '1h' ? 'H1' : 'M5'} ${t('strat.e.entry')}`, lineStyle: 2 },
    { price: trade.stopLoss, color: RED, title: `${trade.timeframe === '1h' ? 'H1' : 'M5'} ${t('strat.e.stop')}`, lineStyle: 0 },
  ]);
  const price = o.currentPrice;
  const pnlOf = (dir: string, entry: number) => (dir === 'BUY' ? price - entry : entry - price);
  const total = open.reduce((sum, trade) => sum + pnlOf(trade.direction, trade.entryPrice), 0);
  const run = (key: 'M5' | 'H1') => `${a.run[key].count} / 3${a.run[key].direction ? ` ${a.run[key].direction}` : ''}`;
  const steps: { label: string; done: boolean }[] = [
    { label: t('zt.p.trend'), done: a.trend !== null },
    { label: t('zt.p.zone'), done: a.zoneNow !== null },
    { label: t('zt.p.troika'), done: false },
  ];
  const count = steps.filter((s) => s.done).length;
  const next = steps.findIndex((s) => !s.done);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M5" strategy={ZONA_TROYKA} liveCandles={candles} levels={levels} title={t('zt.chartTitle')} drawing={<ZonaTroykaChart candles={candles} analysis={a} chartLevels={levels} />} />

      <StatRow
        stats={[
          { label: t('zt.trend'), value: t(trendKey(a.trend)), color: trendColor(a.trend) },
          { label: t('zt.zoneNow'), value: a.zoneNow ? `${fmt(a.zoneNow.bottom)} - ${fmt(a.zoneNow.top)}` : '-' },
          { label: t('zt.run5'), value: run('M5') },
          { label: t('zt.run1h'), value: run('H1') },
        ]}
      />

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('zt.positions')}</span>
          <Tag color={open.length > 0 ? 'processing' : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
            {open.length > 0 ? open.length : t('phase.WAITING')}
          </Tag>
        </div>
        {open.length > 0 ? (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {open.map((trade) => {
              const pnl = pnlOf(trade.direction, trade.entryPrice);
              return (
                <div key={trade.signalId} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                  <Space wrap>
                    <Tag color={trade.direction === 'BUY' ? 'success' : 'error'}>{trade.direction}</Tag>
                    <Tag>{trade.timeframe === '1h' ? 'H1' : 'M5'}</Tag>
                    <span>{t('strat.e.entry')} {priceText(trade.entryPrice)}</span>
                    <span>{t('strat.e.stop')} {priceText(trade.stopLoss)}</span>
                    <Typography.Text type="secondary">{trade.stage > 0 ? t('zt.stage', { n: String(trade.stage) }) : t('zt.stageNone')}</Typography.Text>
                    <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
                      {pnl >= 0 ? '+' : ''}
                      {priceText(pnl)}
                    </Typography.Text>
                  </Space>
                  <ClosePositionButton strategy={ZONA_TROYKA} signalId={trade.signalId} size="small" />
                </div>
              );
            })}
            <Typography.Text strong style={{ color: total >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
              {t('zt.total')}: {total >= 0 ? '+' : ''}
              {priceText(total)}
            </Typography.Text>
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('sr.news')} style={{ marginBottom: 16 }} />}
            <div>{t('zt.p.title')}</div>
            <Progress percent={(count / 3) * 100} status="active" format={() => `${count} / 3`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((s, i) => (
                <li key={i}>
                  <Typography.Text type={s.done ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {s.done ? '\u2713' : i === next ? '\u279c' : '\u25cb'} {s.label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.zt.when1', 'strat.e.zt.when2', 'strat.e.zt.when3']} />
        <RecentTrades strategy={ZONA_TROYKA} />
      </div>
      <DeskResults strategy={ZONA_TROYKA} />
    </Space>
  );
}
