import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { KUNLIK_BIAS } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { KunlikBiasChart, kunlikBiasInclude, kunlikBiasMarkup } from '../../widgets/kunlik-bias-chart/KunlikBiasChart';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';
const AMBER = '#e0a62b';

/** Analysis: the bias of the day, the swept level, the equilibrium and the POI. */
export function KbAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.kbOutput);
  const candles = useMarketStore((s) => s.kbCandles);
  if (!o) return <Waiting />;
  const bias = o.analysis.bias;
  const buy = bias?.direction === 'BUY';
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={[]} title={t('kb.chartTitle')} drawing={<KunlikBiasChart candles={candles} bias={bias} levels={[]} />} drawingFor={(c) => kunlikBiasMarkup(c, bias)} includeFor={() => kunlikBiasInclude(bias)} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('kb.bias'), value: bias ? t(buy ? 'kb.bias.BUY' : 'kb.bias.SELL') : t('kb.bias.none'), color: bias ? (buy ? GREEN : RED) : undefined },
          { label: t('kb.eq'), value: bias ? fmt(bias.eq) : '—', color: AMBER },
          { label: t('kb.structure'), value: bias ? fmt(bias.structure) : '—' },
          { label: t('kb.extreme'), value: bias ? fmt(bias.extreme) : '—' },
        ]}
      />
      {!bias && <Alert type="warning" showIcon title={t('kb.noBias')} />}
      {bias && !bias.shadowOk && <Alert type="warning" showIcon title={t('kb.shadowTooBig', { shadow: fmt(bias.shadow), limit: fmt(bias.shadowLimit) })} />}
      {bias?.exhausted && <Alert type="info" showIcon title={t('kb.exhausted')} />}
      <Card size="small" title={t('kb.levelsTitle')}>
        {bias ? (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
            <Descriptions.Item label={t(buy ? 'kb.l.low1' : 'kb.l.high1')}>{fmt(bias.sweepLevel)}</Descriptions.Item>
            <Descriptions.Item label={t('kb.extreme')}>{fmt(bias.extreme)}</Descriptions.Item>
            <Descriptions.Item label={t('kb.eq')}>{fmt(bias.eq)}</Descriptions.Item>
            <Descriptions.Item label={t(buy ? 'kb.l.high1' : 'kb.l.low1')}>{fmt(bias.structure)}</Descriptions.Item>
            {bias.poi && <Descriptions.Item label="POI">{fmt(Math.min(bias.poi.extreme, bias.poi.edge))} – {fmt(Math.max(bias.poi.extreme, bias.poi.edge))}</Descriptions.Item>}
            <Descriptions.Item label={t('kb.shadow')}>{fmt(bias.shadow)}</Descriptions.Item>
            <Descriptions.Item label={t('kb.eqPassed')}>{bias.shadowDone ? t('kb.yes') : t('kb.no')}</Descriptions.Item>
          </Descriptions>
        ) : (
          <Typography.Text type="secondary">{t('kb.noBias')}</Typography.Text>
        )}
      </Card>
      <Alert type="info" showIcon title={t('kb.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function KbEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.kbOutput);
  const candles = useMarketStore((s) => s.kbCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(KUNLIK_BIAS).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { bias, watch } = o.analysis;
  const target = mine?.takeProfit1 ?? null;
  const levels: ChartLevel[] = mine
    ? [
        { price: mine.entryPrice, color: BLUE, title: t('fibo.d.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('fibo.d.stop'), lineStyle: 0 },
        { price: target, color: GREEN, title: 'TP', lineStyle: 0 },
      ]
    : [];
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const buy = (mine?.direction ?? watch.direction) === 'BUY';
  const steps = [t('kb.p.bias'), t('kb.p.eq'), t(buy ? 'kb.p.seriesBuy' : 'kb.p.seriesSell'), t(buy ? 'kb.p.candleBuy' : 'kb.p.candleSell'), t('kb.p.rr')];
  const count = watch.done.filter(Boolean).length;
  const next = watch.done.indexOf(false);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={levels} title={t('kb.chartTitle')} drawing={<KunlikBiasChart candles={candles} bias={bias} levels={levels} />} drawingFor={(c) => kunlikBiasMarkup(c, bias)} includeFor={() => kunlikBiasInclude(bias)} />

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
                { label: 'TP', price: target, color: GREEN },
              ]}
            />
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                {pnl >= 0 ? '+' : ''}
                {priceText(pnl)}
              </Typography.Text>
            )}
            <ClosePositionButton strategy={KUNLIK_BIAS} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('zs.news')} style={{ marginBottom: 16 }} />}
            <div>{t('zs.p.title')}</div>
            <Progress percent={(count / 5) * 100} status="active" format={() => `${count} / 5`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((label, i) => (
                <li key={label}>
                  <Typography.Text type={watch.done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {watch.done[i] ? '✓' : i === next ? '➜' : '○'} {label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
            {bias?.poi && (
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                {t(buy ? 'kb.watchBuy' : 'kb.watchSell', { poi: `${fmt(Math.min(bias.poi.extreme, bias.poi.edge))} – ${fmt(Math.max(bias.poi.extreme, bias.poi.edge))}` })}
              </Typography.Paragraph>
            )}
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.kb.when1', 'strat.e.kb.when2', 'strat.e.kb.when3']} />
        <RecentTrades strategy={KUNLIK_BIAS} />
      </div>
      <DeskResults strategy={KUNLIK_BIAS} />
    </Space>
  );
}
