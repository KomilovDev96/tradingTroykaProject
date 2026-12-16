import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { DIAPAZON_OB } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { DiapazonObChart, diapazonObInclude, diapazonObMarkup } from '../../widgets/diapazon-ob-chart/DiapazonObChart';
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

const zoneText = (z: { inner: number; outer: number }) => `${fmt(Math.min(z.inner, z.outer))} – ${fmt(Math.max(z.inner, z.outer))}`;

/** The order-book line: whether the broker gives one and what it says. */
function BookNote() {
  const t = useT();
  const book = useMarketStore((s) => s.doOutput?.analysis);
  if (!book) return null;
  return book.bookAvailable ? (
    <Alert type="success" showIcon title={t('do.book.on')} />
  ) : (
    <Alert type="warning" showIcon title={t('do.book.off')} />
  );
}

/** Analysis: the grid around the last hour close, its two zones and the centre. */
export function DoAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.doOutput);
  const candles = useMarketStore((s) => s.doCandles);
  if (!o) return <Waiting />;
  const grid = o.analysis.grid;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={[]} title={t('do.chartTitle')} drawing={<DiapazonObChart candles={candles} grid={grid} levels={[]} />} drawingFor={(c) => diapazonObMarkup(c, grid)} includeFor={() => diapazonObInclude(grid)} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('do.center'), value: grid ? fmt(grid.center) : '—', color: AMBER },
          { label: t('do.step'), value: grid ? fmt(grid.step) : '—' },
          { label: t('do.buyZone'), value: grid ? zoneText(grid.buyZone) : '—', color: GREEN },
          { label: t('do.sellZone'), value: grid ? zoneText(grid.sellZone) : '—', color: RED },
        ]}
      />
      {!grid && <Alert type="warning" showIcon title={t('do.noGrid')} />}
      <BookNote />
      <Card size="small" title={t('do.levelsTitle')}>
        {grid ? (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
            {[...grid.upper].reverse().map((v, i) => (
              <Descriptions.Item key={`u${v}`} label={<span style={{ color: RED }}>U{grid.upper.length - i}</span>}>{fmt(v)}</Descriptions.Item>
            ))}
            <Descriptions.Item label={<span style={{ color: AMBER }}>L0</span>}>{fmt(grid.center)}</Descriptions.Item>
            {grid.lower.map((v, i) => (
              <Descriptions.Item key={`l${v}`} label={<span style={{ color: GREEN }}>L{i + 1}</span>}>{fmt(v)}</Descriptions.Item>
            ))}
          </Descriptions>
        ) : (
          <Typography.Text type="secondary">{t('do.noGrid')}</Typography.Text>
        )}
      </Card>
      <Alert type="info" showIcon title={t('do.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function DoEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.doOutput);
  const candles = useMarketStore((s) => s.doCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(DIAPAZON_OB).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { grid, watch } = o.analysis;
  // What the engine knows about the signal, when it is this very trade (a restart forgets it).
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
  const steps = [t('do.p.grid'), t(buy ? 'do.p.inZoneBuy' : 'do.p.inZoneSell'), t(buy ? 'do.p.candleBuy' : 'do.p.candleSell'), t('do.p.book'), t('do.p.rr')];
  const count = watch.done.filter(Boolean).length;
  const next = watch.done.indexOf(false);
  const zone = grid ? (buy ? grid.buyZone : grid.sellZone) : null;

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" alsoEnters={['M5', 'M30']} liveCandles={candles} levels={levels} title={t('do.chartTitle')} drawing={<DiapazonObChart candles={candles} grid={grid} levels={levels} />} drawingFor={(c) => diapazonObMarkup(c, grid)} includeFor={() => diapazonObInclude(grid)} />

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
              {known?.pattern && <Tag color="gold">{t(`zs.pattern.${known.pattern}` as const)}</Tag>}
              {known?.book && <Tag>{t(`do.bookState.${known.book}` as const)}</Tag>}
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
            <ClosePositionButton strategy={DIAPAZON_OB} />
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
            {zone && (
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                {t(buy ? 'do.watchBuy' : 'do.watchSell', { zone: zoneText(zone) })}
              </Typography.Paragraph>
            )}
          </>
        )}
      </Card>

      <BookNote />
      <div className="side-grid">
        <WhenCard keys={['strat.e.do.when1', 'strat.e.do.when2', 'strat.e.do.when3']} />
        <RecentTrades strategy={DIAPAZON_OB} />
      </div>
      <DeskResults strategy={DIAPAZON_OB} />
    </Space>
  );
}
