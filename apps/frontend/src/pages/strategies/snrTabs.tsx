import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import type { StrategyId } from '../../entities/strategy/model/types';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { SnrChart, snrInclude, snrMarkup } from '../../widgets/snr-chart/SnrChart';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

type Which = 'SNR_KVAZIMODO' | 'BIAS_SNR';

/** The live output of the two modes of the same engine. */
function useSnr(which: Which) {
  const nr = useMarketStore((s) => s.nrOutput);
  const nrCandles = useMarketStore((s) => s.nrCandles);
  const bs = useMarketStore((s) => s.bsOutput);
  const bsCandles = useMarketStore((s) => s.bsCandles);
  return which === 'BIAS_SNR' ? { output: bs, candles: bsCandles } : { output: nr, candles: nrCandles };
}

const trendText = (t: ReturnType<typeof useT>, v: 'UP' | 'DOWN' | null) => (v === 'UP' ? t('sn.trend.UP') : v === 'DOWN' ? t('sn.trend.DOWN') : t('sn.trend.none'));

function makeTabs(which: Which, strategy: StrategyId) {
  const combo = which === 'BIAS_SNR';
  const whenKeys = combo ? (['strat.e.bs.when1', 'strat.e.bs.when2', 'strat.e.bs.when3'] as const) : (['strat.e.sn.when1', 'strat.e.sn.when2', 'strat.e.sn.when3'] as const);

  function Analysis() {
    const t = useT();
    const { output: o, candles } = useSnr(which);
    if (!o) return <Waiting />;
    const a = o.analysis;
    const c = a.candidate;
    return (
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={[]} title={t('sn.chartTitle')} drawing={<SnrChart candles={candles} candidate={c} levels={[]} />} drawingFor={(cs) => snrMarkup(cs, c)} includeFor={() => snrInclude(c)} />
        <StatRow
          stats={[
            { label: t('strat.a.price'), value: fmt(o.currentPrice) },
            { label: t('sn.bias'), value: a.bias ? t(a.bias === 'BUY' ? 'kb.bias.BUY' : 'kb.bias.SELL') : t('kb.bias.none'), color: a.bias ? (a.bias === 'BUY' ? GREEN : RED) : undefined },
            { label: t('sn.trendD1'), value: trendText(t, a.d1) },
            { label: t('sn.trendH4'), value: trendText(t, a.h4) },
            { label: t('sn.level'), value: c ? fmt(c.level) : '—' },
          ]}
        />
        {!a.bias && <Alert type="warning" showIcon title={t(combo ? 'sn.noBiasCombo' : 'sn.noBias')} />}
        {a.bias && !c && <Alert type="info" showIcon title={t('sn.noCandidate')} />}
        <Card size="small" title={t('sn.levelsTitle')}>
          {c ? (
            <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
              <Descriptions.Item label={t('sn.level')}>{fmt(c.level)}</Descriptions.Item>
              <Descriptions.Item label={t('sn.touches')}>{c.touches}</Descriptions.Item>
              <Descriptions.Item label={t('sn.sweep')}>{c.sweepExtreme !== null ? fmt(c.sweepExtreme) : '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sn.ob')}>{c.ob ? `${fmt(c.ob.low)} – ${fmt(c.ob.high)} · 50% ${fmt(c.ob.mid)}` : '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sn.target')}>{c.target !== null ? fmt(c.target) : '—'}</Descriptions.Item>
            </Descriptions>
          ) : (
            <Typography.Text type="secondary">{t('sn.noCandidate')}</Typography.Text>
          )}
        </Card>
        <Alert type="info" showIcon title={t(combo ? 'sn.hintCombo' : 'sn.hint')} />
      </Space>
    );
  }

  function Entries() {
    const t = useT();
    const { output: o, candles } = useSnr(which);
    const timezone = useMarketStore((s) => s.timezone);
    const mine = useOpenTradesQuery(strategy).data?.[0] ?? null;
    if (!o) return <Waiting />;
    const { watch, candidate } = o.analysis;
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
    const steps = [t(combo ? 'sn.p.biasCombo' : 'sn.p.bias'), t(buy ? 'sn.p.levelBuy' : 'sn.p.levelSell'), t('sn.p.sweep'), t('sn.p.ob'), t(buy ? 'sn.p.candleBuy' : 'sn.p.candleSell'), t('sn.p.rr')];
    const count = watch.done.filter(Boolean).length;
    const next = watch.done.indexOf(false);
    return (
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={levels} title={t('sn.chartTitle')} drawing={<SnrChart candles={candles} candidate={candidate} levels={levels} />} drawingFor={(cs) => snrMarkup(cs, candidate)} includeFor={() => snrInclude(candidate)} />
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
              <ClosePositionButton strategy={strategy} />
            </Space>
          ) : (
            <>
              {o.newsBlocked && <Alert type="warning" showIcon title={t('zs.news')} style={{ marginBottom: 16 }} />}
              <div>{t('zs.p.title')}</div>
              <Progress percent={(count / 6) * 100} status="active" format={() => `${count} / 6`} />
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
                {steps.map((label, i) => (
                  <li key={label}>
                    <Typography.Text type={watch.done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                      {watch.done[i] ? '✓' : i === next ? '➜' : '○'} {label}
                    </Typography.Text>
                  </li>
                ))}
              </ul>
              {candidate && (
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  {t(buy ? 'sn.watchBuy' : 'sn.watchSell', { level: fmt(candidate.level) })}
                </Typography.Paragraph>
              )}
            </>
          )}
        </Card>
        <div className="side-grid">
          <WhenCard keys={[...whenKeys]} />
          <RecentTrades strategy={strategy} />
        </div>
        <DeskResults strategy={strategy} />
      </Space>
    );
  }
  return { analysis: Analysis, entries: Entries };
}

const snr = makeTabs('SNR_KVAZIMODO', 'SNR_KVAZIMODO');
const biasSnr = makeTabs('BIAS_SNR', 'BIAS_SNR');
export const SnrAnalysisTab = snr.analysis;
export const SnrEntriesTab = snr.entries;
export const BiasSnrAnalysisTab = biasSnr.analysis;
export const BiasSnrEntriesTab = biasSnr.entries;
