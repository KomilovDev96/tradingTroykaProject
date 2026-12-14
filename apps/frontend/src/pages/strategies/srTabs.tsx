import type { SrZone } from '@troyka/strategy-engine';
import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { SR_ZONE } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { SrZoneChart } from '../../widgets/sr-zone-chart/SrZoneChart';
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

const zoneText = (zone: SrZone | null) => (zone ? `${fmt(zone.bottom)} – ${fmt(zone.top)}` : '—');

/** Analysis: where the zones are, the trend lines and the Fibonacci of the last H1 leg. */
export function SrAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.srOutput);
  const candles = useMarketStore((s) => s.srCandles);
  if (!o) return <Waiting />;
  const { zones, lines, fib } = o.analysis;
  const price = o.currentPrice;
  const support = zones.filter((z) => z.bottom <= price).sort((a, b) => b.top - a.top)[0] ?? null;
  const resistance = zones.filter((z) => z.top > price && z !== support).sort((a, b) => a.bottom - b.bottom)[0] ?? null;
  const levels: ChartLevel[] = fib
    ? [
        { price: fib.from.price, color: BLUE, title: '1' },
        { price: fib.l618, color: GOLD, title: '0.618' },
        { price: fib.l50, color: GOLD, title: '0.5' },
        { price: fib.to.price, color: BLUE, title: '0' },
      ]
    : [];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={levels} title={t('sr.chartTitle')} drawing={<SrZoneChart candles={candles} zones={zones} lines={lines} levels={levels} />} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(price) },
          { label: t('sr.support'), value: zoneText(support), color: GREEN },
          { label: t('sr.resistance'), value: zoneText(resistance), color: RED },
        ]}
      />
      <Card size="small" title={t('sr.zonesTitle')}>
        {zones.length === 0 ? (
          <Typography.Text type="secondary">{t('sr.noZones')}</Typography.Text>
        ) : (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
            {[...zones]
              .sort((a, b) => b.top - a.top)
              .map((z) => (
                <Descriptions.Item key={`${z.bottom}-${z.top}`} label={<span style={{ color: price >= (z.top + z.bottom) / 2 ? GREEN : RED }}>{t(price >= (z.top + z.bottom) / 2 ? 'sr.support' : 'sr.resistance')}</span>}>
                  {zoneText(z)} · {t('sr.touches', { n: z.touches })}
                </Descriptions.Item>
              ))}
          </Descriptions>
        )}
      </Card>
      <Alert type="info" showIcon title={t('sr.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function SrEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.srOutput);
  const candles = useMarketStore((s) => s.srCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(SR_ZONE).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { zones, lines, watch } = o.analysis;
  // What the engine knows about the pattern, when it is this very trade (a restart forgets it).
  const known = mine && o.position?.signalTime === mine.movementStartTime ? o.position : null;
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
  const steps = [t('sr.p.zone'), t('sr.p.atZone'), t(buy ? 'sr.p.patternBuy' : 'sr.p.patternSell'), t('sr.p.rr')];
  const count = watch.done.filter(Boolean).length;
  const next = watch.done.indexOf(false);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={levels} title={t('sr.chartTitle')} drawing={<SrZoneChart candles={candles} zones={zones} lines={lines} levels={levels} />} />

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
            {known?.pattern && (
              <Space wrap>
                <Tag color="gold">{t(`sr.pattern.${known.pattern}` as const)}</Tag>
                {known.kind && <Tag>{t(known.kind === 'ZONE' ? 'sr.kind.zone' : 'sr.kind.retest')}</Tag>}
                {known.fibConfluence && <Tag color="success">{t('sr.fib')}</Tag>}
                {known.h1Confirmed && <Tag color="success">{t('sr.h1')}</Tag>}
              </Space>
            )}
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
            <ClosePositionButton strategy={SR_ZONE} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('sr.news')} style={{ marginBottom: 16 }} />}
            <div>{t('sr.p.title')}</div>
            <Progress percent={(count / 4) * 100} status="active" format={() => `${count} / 4`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((label, i) => (
                <li key={label}>
                  <Typography.Text type={watch.done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {watch.done[i] ? '✓' : i === next ? '➜' : '○'} {label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
            {watch.zone && (
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                {t(buy ? 'sr.watchBuy' : 'sr.watchSell', { zone: zoneText(watch.zone) })}
              </Typography.Paragraph>
            )}
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.sr.when1', 'strat.e.sr.when2', 'strat.e.sr.when3']} />
        <RecentTrades strategy={SR_ZONE} />
      </div>
      <DeskResults strategy={SR_ZONE} />
    </Space>
  );
}
