import type { BgGrid } from '@troyka/strategy-engine';
import { Alert, Card, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { BRAT_30 } from '../../entities/strategy/model/types';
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

/** Every level of the grid as a chart line: the centre gold, the borders blue, the rest grey. */
function gridLevels(grid: BgGrid | null, t: ReturnType<typeof useT>): ChartLevel[] {
  if (!grid) return [];
  return grid.levels.map((price) => {
    const isCentre = Math.abs(price - grid.center) < 1e-9;
    const isBorder = Math.abs(price - grid.upper) < 1e-9 || Math.abs(price - grid.lower) < 1e-9;
    return { price, color: isCentre ? GOLD : isBorder ? BLUE : GREY, title: isCentre ? t('bg.centre') : isBorder ? (price > grid.center ? t('bg.upper') : t('bg.lower')) : '', lineStyle: isCentre || isBorder ? 0 : 2 };
  });
}

/** Analysis: the current grid — centre, borders, step — and when it is rebuilt. */
export function BgAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.bgOutput);
  const candles = useMarketStore((s) => s.bgCandles);
  const timezone = useMarketStore((s) => s.timezone);
  if (!o) return <Waiting />;
  const grid = o.analysis.grid;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={gridLevels(grid, t)} title={t('bg.chartTitle')} />
      {grid ? (
        <StatRow
          stats={[
            { label: t('strat.a.price'), value: fmt(o.currentPrice) },
            { label: t('bg.centre'), value: fmt(grid.center), color: GOLD },
            { label: t('bg.upper'), value: fmt(grid.upper), color: RED },
            { label: t('bg.lower'), value: fmt(grid.lower), color: GREEN },
            { label: t('bg.step'), value: fmt(grid.step) },
          ]}
        />
      ) : (
        <Alert type="warning" showIcon title={t('bg.noGrid')} />
      )}
      {grid && <Typography.Text type="secondary">{t('bg.built', { time: formatDateTime(grid.builtAt, timezone) })}</Typography.Text>}
      <Alert type="info" showIcon title={t('bg.hint')} />
    </Space>
  );
}

/** Real time: the open position, or how close the next entry is. */
export function BgEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.bgOutput);
  const candles = useMarketStore((s) => s.bgCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(BRAT_30).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { grid, watch } = o.analysis;
  const known = mine && o.position?.signalTime === mine.movementStartTime ? o.position : null;
  const target = mine?.takeProfit1 ?? null;
  const levels: ChartLevel[] = [
    ...gridLevels(grid, t),
    ...(mine
      ? [
          { price: mine.entryPrice, color: BLUE, title: t('fibo.d.entry'), lineStyle: 0 },
          { price: mine.stopLoss, color: RED, title: t('fibo.d.stop'), lineStyle: 0 },
          { price: target, color: GREEN, title: 'TP', lineStyle: 0 },
        ]
      : []),
  ];
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const buy = (mine?.direction ?? watch.direction) === 'BUY';
  const steps = [t('bg.p.grid'), t(buy ? 'bg.p.touchBuy' : 'bg.p.touchSell'), t(buy ? 'bg.p.patternBuy' : 'bg.p.patternSell'), t('bg.p.rr')];
  const done = [watch.done[0], watch.done[1], watch.done[2], watch.done[2] && !!o.position];
  const count = done.filter(Boolean).length;
  const next = done.indexOf(false);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="M15" liveCandles={candles} levels={levels} title={t('bg.chartTitle')} />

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
            {known?.pattern && <Tag color="gold">{t(`bg.pattern.${known.pattern}` as const)}</Tag>}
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
            <ClosePositionButton strategy={BRAT_30} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('bg.news')} style={{ marginBottom: 16 }} />}
            <div>{t('bg.p.title')}</div>
            <Progress percent={(count / 4) * 100} status="active" format={() => `${count} / 4`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((label, i) => (
                <li key={label}>
                  <Typography.Text type={done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {done[i] ? '✓' : i === next ? '➜' : '○'} {label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.bg.when1', 'strat.e.bg.when2', 'strat.e.bg.when3']} />
        <RecentTrades strategy={BRAT_30} />
      </div>
      <DeskResults strategy={BRAT_30} />
    </Space>
  );
}
