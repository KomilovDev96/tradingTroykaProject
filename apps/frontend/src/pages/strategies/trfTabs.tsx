import { Alert, Card, Progress, Space, Tag, Typography } from 'antd';
import { TR_FIBO_TP } from '@troyka/strategy-engine';
import { useMarketStore } from '../../entities/market/model/store';
import { TR_FIBO } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import { TrFiboChart } from '../../widgets/tr-fibo-chart/TrFiboChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

/** Analysis: the live trend lines, the last mark, and how the stop and the targets are counted. */
export function TrfAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.trfOutput);
  const candles = useMarketStore((s) => s.trfCandles);
  if (!o) return <Waiting />;
  const a = o.analysis;
  const [m1, m2, m3] = TR_FIBO_TP;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={[]} title={t('trf.chartTitle')} drawing={<TrFiboChart candles={candles} chartLevels={[]} showFibo />} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('trf.bearLine'), value: fmt(a.bearLine), color: RED },
          { label: t('trf.bullLine'), value: fmt(a.bullLine), color: GREEN },
          { label: t('trf.lastMark'), value: a.lastMark ? `${a.lastMark.direction} ${fmt(a.lastMark.price)}` : '-', color: a.lastMark ? (a.lastMark.direction === 'BUY' ? GREEN : RED) : undefined },
        ]}
      />
      {a.bearLine === null && a.bullLine === null ? <Alert type="warning" showIcon title={t('trf.noLines')} /> : <Alert type="info" showIcon title={t('trf.watching')} />}
      <Card size="small" title={t('trf.formulaTitle')}>
        <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8 }}>
          <li>{t('trf.f.stop')}</li>
          <li>{t('trf.f.tp', { m1: String(m1), m2: String(m2), m3: String(m3) })}</li>
          <li>{t('trf.f.manage')}</li>
        </ol>
      </Card>
      <Alert type="info" showIcon title={t('trf.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function TrfEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.trfOutput);
  const candles = useMarketStore((s) => s.trfCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(TR_FIBO).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const a = o.analysis;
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
  const done = [a.bearLine !== null || a.bullLine !== null, false];
  const steps = [t('trf.p.line'), t('trf.p.break')];
  const count = done.filter(Boolean).length;
  const next = done.indexOf(false);
  const [m1, m2, m3] = TR_FIBO_TP;

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" strategy={TR_FIBO} liveCandles={candles} levels={levels} title={t('trf.chartTitle')} drawing={<TrFiboChart candles={candles} chartLevels={levels} showFibo={!mine} />} />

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
                { label: `${t('strat.e.stop')} (0)`, price: mine.stopLoss, color: RED },
                { label: `TP1 (${m1})`, price: mine.takeProfit1, color: GREEN, done: mine.stage >= 1 },
                { label: `TP2 (${m2})`, price: mine.takeProfit2, color: GREEN, done: mine.stage >= 2 },
                { label: `TP3 (${m3})`, price: mine.takeProfit3, color: GREEN },
              ]}
            />
            {mine.stage > 0 && <Typography.Text type="secondary">{t(mine.stage >= 2 ? 'trf.stage2' : 'trf.stage1')}</Typography.Text>}
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                {pnl >= 0 ? '+' : ''}
                {priceText(pnl)}
              </Typography.Text>
            )}
            <ClosePositionButton strategy={TR_FIBO} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('sr.news')} style={{ marginBottom: 16 }} />}
            <div>{t('trf.p.title')}</div>
            <Progress percent={(count / 2) * 100} status="active" format={() => `${count} / 2`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((label, i) => (
                <li key={i}>
                  <Typography.Text type={done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {done[i] ? '\u2713' : i === next ? '\u279c' : '\u25cb'} {label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.trf.when1', 'strat.e.trf.when2', 'strat.e.trf.when3']} />
        <RecentTrades strategy={TR_FIBO} />
      </div>
      <DeskResults strategy={TR_FIBO} />
    </Space>
  );
}
