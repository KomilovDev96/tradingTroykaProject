import type { ZsZone } from '@troyka/strategy-engine';
import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { ZONA_SHAM } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { nearestZones } from '../../widgets/trend-fibo-chart/nearestZones';
import { ZonaShamChart } from '../../widgets/zona-sham-chart/ZonaShamChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';

const zoneText = (zone: ZsZone | null) => (zone ? `${fmt(zone.bottom)} – ${fmt(zone.top)}` : '—');
const TREND_COLOR = { UP: GREEN, DOWN: RED, RANGE: undefined } as const;

/** Analysis: the daily trend and where the zones are. */
export function ZsAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.zsOutput);
  const candles = useMarketStore((s) => s.zsCandles);
  if (!o) return <Waiting />;
  const { zones, trend } = o.analysis;
  const price = o.currentPrice;
  const support = zones.filter((z) => z.bottom <= price).sort((a, b) => b.top - a.top)[0] ?? null;
  const resistance = zones.filter((z) => z.top > price && z !== support).sort((a, b) => a.bottom - b.bottom)[0] ?? null;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M30" alsoEnters={['M5']} liveCandles={candles} levels={[]} title={t('zs.chartTitle')} drawing={<ZonaShamChart candles={candles} zones={zones} levels={[]} />} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(price) },
          { label: t('zs.trend'), value: t(`zs.trend.${trend}` as const), color: TREND_COLOR[trend] },
          { label: t('zs.support'), value: zoneText(support), color: GREEN },
          { label: t('zs.resistance'), value: zoneText(resistance), color: RED },
        ]}
      />
      <Card size="small" title={t('zs.zonesTitle')}>
        {zones.length === 0 ? (
          <Typography.Text type="secondary">{t('zs.noZones')}</Typography.Text>
        ) : (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
            {nearestZones(zones, price, 3, candles)
              .sort((a, b) => b.top - a.top)
              .map((z) => {
                const isSupport = price >= (z.top + z.bottom) / 2;
                return (
                  <Descriptions.Item key={`${z.scope}-${z.bottom}-${z.top}`} label={<span style={{ color: isSupport ? GREEN : RED }}>{t(isSupport ? 'zs.support' : 'zs.resistance')}</span>}>
                    {zoneText(z)} · {t(z.scope === 'GLOBAL' ? 'zs.scope.GLOBAL' : 'zs.scope.LOCAL')} · {z.broken ? t('zs.broken') : t('zs.touches', { n: z.touches })}
                  </Descriptions.Item>
                );
              })}
          </Descriptions>
        )}
      </Card>
      <Alert type="info" showIcon title={t('zs.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function ZsEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.zsOutput);
  const candles = useMarketStore((s) => s.zsCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(ZONA_SHAM).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { zones, watch, trend } = o.analysis;
  // What the engine knows about the signal, when it is this very trade (a restart forgets it).
  const known = mine && o.position?.signalTime === mine.movementStartTime ? o.position : null;
  const variant = known?.variant ?? (mine ? (mine.timeframe === '5m' ? 'SCALP' : 'DAY') : null);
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
  const steps = [t('zs.p.zone'), t('zs.p.atZone'), t('zs.p.trend'), t(buy ? 'zs.p.patternBuy' : 'zs.p.patternSell'), t('zs.p.rr')];
  const count = watch.done.filter(Boolean).length;
  const next = watch.done.indexOf(false);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M30" alsoEnters={['M5']} liveCandles={candles} levels={levels} title={t('zs.chartTitle')} drawing={<ZonaShamChart candles={candles} zones={zones} levels={levels} />} />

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
            <Space wrap>
              {variant && <Tag color="processing">{t(`zs.variant.${variant}` as const)}</Tag>}
              {known?.pattern && <Tag color="gold">{t(`zs.pattern.${known.pattern}` as const)}</Tag>}
              {known?.scope && <Tag>{t(known.scope === 'GLOBAL' ? 'zs.scope.GLOBAL' : 'zs.scope.LOCAL')}</Tag>}
              <Tag color={trend === 'UP' ? 'success' : trend === 'DOWN' ? 'error' : 'default'}>{t(`zs.trend.${trend}` as const)}</Tag>
            </Space>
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
            <ClosePositionButton strategy={ZONA_SHAM} />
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
            {watch.zone && (
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                {t(buy ? 'zs.watchBuy' : 'zs.watchSell', { zone: zoneText(watch.zone) })}
              </Typography.Paragraph>
            )}
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.zs.when1', 'strat.e.zs.when2', 'strat.e.zs.when3']} />
        <RecentTrades strategy={ZONA_SHAM} />
      </div>
      <DeskResults strategy={ZONA_SHAM} />
    </Space>
  );
}
