import { BS_ATR_MULT, BS_TP_RATIOS } from '@troyka/strategy-engine';
import { Alert, Card, Space, Tag, Typography, Progress } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { BANK_SWEEP } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { BankSweepChart } from '../../widgets/bank-sweep-chart/BankSweepChart';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

/** Analysis: the liquidity levels (the newest swing high and low), the live sweep, and how the stop and the targets are counted. */
export function BkAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.bkOutput);
  const candles = useMarketStore((s) => s.bkCandles);
  if (!o) return <Waiting />;
  const a = o.analysis;
  const dist = a.atr === null ? null : a.atr * BS_ATR_MULT;
  const [r1, r2, r3] = BS_TP_RATIOS;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={[]} title={t('bk.chartTitle')} drawing={<BankSweepChart candles={candles} analysis={a} chartLevels={[]} />} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('bk.swingHigh'), value: fmt(a.swingHigh?.price), color: RED },
          { label: t('bk.swingLow'), value: fmt(a.swingLow?.price), color: GREEN },
          { label: t('bk.atr'), value: fmt(a.atr) },
          { label: t('bk.stopDist'), value: fmt(dist) },
        ]}
      />
      {!a.swingHigh || !a.swingLow ? (
        <Alert type="warning" showIcon title={t('bk.noLevels')} />
      ) : a.sweep ? (
        <Alert type="success" showIcon title={t(a.sweep.direction === 'BUY' ? 'bk.sweepBuy' : 'bk.sweepSell', { level: fmt(a.sweep.level) })} />
      ) : (
        <Alert type="info" showIcon title={t('bk.noSweep')} />
      )}
      {dist !== null && (
        <Card size="small" title={t('bk.formulaTitle')}>
          <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8 }}>
            <li>{t('bk.f.stop', { atr: fmt(a.atr), dist: fmt(dist) })}</li>
            <li>{t('bk.f.tp', { d1: fmt(dist * r1), d2: fmt(dist * r2), d3: fmt(dist * r3) })}</li>
            <li>{t('bk.f.manage')}</li>
          </ol>
        </Card>
      )}
      <Alert type="info" showIcon title={t('bk.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function BkEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.bkOutput);
  const candles = useMarketStore((s) => s.bkCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(BANK_SWEEP).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { watch } = o.analysis;
  const levels: ChartLevel[] = mine
    ? [
        { price: mine.entryPrice, color: BLUE, title: t('strat.e.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
        { price: mine.takeProfit1, color: GREEN, title: 'TP1', lineStyle: 2 },
        { price: mine.takeProfit2, color: GREEN, title: 'TP2', lineStyle: 2 },
        { price: mine.takeProfit3, color: GREEN, title: 'TP3', lineStyle: 0 },
      ]
    : [];
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const buy = (mine?.direction ?? watch.direction) === 'BUY';
  const sellSide = (mine?.direction ?? watch.direction) === 'SELL';
  const steps = [t('bk.p.swing'), t(buy ? 'bk.p.sweepBuy' : sellSide ? 'bk.p.sweepSell' : 'bk.p.sweep'), t(buy ? 'bk.p.dispBuy' : sellSide ? 'bk.p.dispSell' : 'bk.p.disp')];
  const count = watch.done.filter(Boolean).length;
  const next = watch.done.indexOf(false);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" strategy={BANK_SWEEP} liveCandles={candles} levels={levels} title={t('bk.chartTitle')} drawing={<BankSweepChart candles={candles} analysis={o.analysis} chartLevels={levels} />} />

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('signal.title')}</span>
          <Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
            {mine ? mine.direction : t('phase.WAITING')}
          </Tag>
        </div>
        {mine ? (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Alert type="info" showIcon title={t('fibo.q.entryAt', { price: priceText(mine.entryPrice), time: formatDateTime(mine.confirmationTime, timezone) })} />
            <PlanLadder
              entry={mine.entryPrice}
              rows={[
                { label: t('strat.e.entry'), price: mine.entryPrice, color: BLUE },
                { label: t('strat.e.stop'), price: mine.stopLoss, color: RED },
                { label: 'TP1 (1:1)', price: mine.takeProfit1, color: GREEN, done: mine.stage >= 1 },
                { label: 'TP2 (1:2)', price: mine.takeProfit2, color: GREEN, done: mine.stage >= 2 },
                { label: 'TP3 (1:3)', price: mine.takeProfit3, color: GREEN },
              ]}
            />
            {mine.stage > 0 && <Typography.Text type="secondary">{t(mine.stage >= 2 ? 'bk.stage2' : 'bk.stage1')}</Typography.Text>}
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                {pnl >= 0 ? '+' : ''}
                {priceText(pnl)}
              </Typography.Text>
            )}
            <ClosePositionButton strategy={BANK_SWEEP} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('sr.news')} style={{ marginBottom: 16 }} />}
            <div>{t('bk.p.title')}</div>
            <Progress percent={(count / 3) * 100} status="active" format={() => `${count} / 3`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((label, i) => (
                <li key={i}>
                  <Typography.Text type={watch.done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {watch.done[i] ? '✓' : i === next ? '➜' : '○'} {label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.bk.when1', 'strat.e.bk.when2', 'strat.e.bk.when3']} />
        <RecentTrades strategy={BANK_SWEEP} />
      </div>
      <DeskResults strategy={BANK_SWEEP} />
    </Space>
  );
}
