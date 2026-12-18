import { Alert, Card, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { HOURLY_TROIKA } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

/** Analysis: the speedometer (average daily range) and the three-candle run being built. */
export function HtAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.htOutput);
  const candles = useMarketStore((s) => s.htCandles);
  if (!o) return <Waiting />;
  const sp = o.speedometer;
  const dir = o.movementDirection === 'UP' ? t('strat.a.up') : o.movementDirection === 'DOWN' ? t('strat.a.down') : t('strat.a.none');
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('strat.a.adr'), value: sp ? fmt(sp.dailySpeed) : '-' },
          { label: t('strat.a.step'), value: sp ? fmt(sp.step) : '-' },
          { label: t('strat.a.trend'), value: dir, hint: t('strat.a.candles', { n: o.movementCandles }) },
        ]}
      />
      {!sp && <Alert type="warning" showIcon title={t('strat.a.noSpeed')} />}
      <StrategyChart native="H1" liveCandles={candles} levels={[]} />
      <Card size="small" title={t('ht.formulaTitle')}>
        <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8 }}>
          <li>{t('ht.f.stop')}</li>
          <li>{t('ht.f.step')}</li>
          <li>{t('ht.f.single')}</li>
        </ol>
      </Card>
    </Space>
  );
}

/** Real time: progress of the run, the open trade with its steps and targets. */
export function HtEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.htOutput);
  const candles = useMarketStore((s) => s.htCandles);
  const open = useOpenTradesQuery(HOURLY_TROIKA).data ?? [];
  if (!o) return <Waiting />;
  const trade = open[0];
  const price = o.currentPrice;
  const pnl = trade ? (trade.direction === 'BUY' ? price - trade.entryPrice : trade.entryPrice - price) : null;
  const levels: ChartLevel[] = trade
    ? [
        { price: trade.entryPrice, color: BLUE, title: t('strat.e.entry'), lineStyle: 2 },
        { price: trade.stopLoss, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
        { price: trade.takeProfit1, color: '#2ea043', title: 'TP1', lineStyle: 0 },
        { price: trade.takeProfit2, color: '#2ea043', title: 'TP2', lineStyle: 0 },
        { price: trade.takeProfit3, color: '#00e676', title: 'TP3', lineStyle: 0 },
      ]
    : [{ price: o.potentialStopLoss ?? null, color: RED, title: t('strat.e.potentialStop'), lineStyle: 0 }];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="H1" strategy={HOURLY_TROIKA} liveCandles={candles} levels={levels} />
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('strat.e.status')}</span>
          <Tag color={trade ? (trade.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
            {trade ? (trade.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}
          </Tag>
        </div>
        {trade ? (
          <Space orientation="vertical" size="small" style={{ width: '100%' }}>
            <Space wrap>
              <span>{t('strat.e.entry')} {priceText(trade.entryPrice)}</span>
              <span>{t('strat.e.stop')} {priceText(trade.stopLoss)}</span>
              <span>TP1 {trade.takeProfit1 === null ? '—' : priceText(trade.takeProfit1)}</span>
              <span>TP2 {trade.takeProfit2 === null ? '—' : priceText(trade.takeProfit2)}</span>
              <span>TP3 {trade.takeProfit3 === null ? '—' : priceText(trade.takeProfit3)}</span>
            </Space>
            <Typography.Text type="secondary">{trade.stage === 0 ? t('ht.stageNone') : trade.stage === 1 ? t('ht.stage1') : t('ht.stage2')}</Typography.Text>
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? GREEN : RED, fontSize: 18 }}>
                {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{priceText(pnl)}
              </Typography.Text>
            )}
            <div><ClosePositionButton strategy={HOURLY_TROIKA} signalId={trade.signalId} size="small" /></div>
          </Space>
        ) : (
          <>
            <div>{t('ht.progress')}</div>
            <Progress percent={(Math.min(3, o.movementCandles) / 3) * 100} status="active" format={() => `${Math.min(3, o.movementCandles)} / 3`} />
          </>
        )}
      </Card>
      <div className="side-grid">
        <WhenCard keys={['strat.e.ht.when1', 'strat.e.ht.when2', 'strat.e.ht.when3']} />
        <RecentTrades strategy={HOURLY_TROIKA} />
      </div>
      <DeskResults strategy={HOURLY_TROIKA} />
    </Space>
  );
}
