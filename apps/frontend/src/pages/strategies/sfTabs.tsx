import type { SfLevel, SfStory } from '@troyka/strategy-engine';
import { Alert, Card, Space, Table, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { SNR_COURSE } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT, type TranslationKey } from '../../shared/i18n';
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

/** The fresh levels nearest to the price, on the side the storyline allows (both sides while it has no direction). */
function nearest(levels: SfLevel[], direction: string | null, price: number, count = 4): SfLevel[] {
  return levels
    .filter((l) => (direction ? l.direction === direction : true) && (l.direction === 'BUY' ? l.price <= price : l.price >= price))
    .sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))
    .slice(0, count);
}

const levelLines = (levels: SfLevel[]): ChartLevel[] =>
  levels.map((l) => ({ price: l.price, color: l.direction === 'BUY' ? GREEN : RED, title: `SnR ${l.kind}`, lineStyle: 2 }));

/* ---------- drawings of the level types ---------- */

interface Bar {
  x: number;
  o: number;
  c: number;
  h: number;
  l: number;
}
interface TypeDrawing {
  title: TranslationKey;
  text: TranslationKey;
  bars: Bar[];
  /** Height of the level line. */
  y: number;
  path?: string;
}

const TYPES: TypeDrawing[] = [
  { title: 'sf.type.classic', text: 'sf.type.classic.text', y: 68, bars: [{ x: 52, o: 24, c: 68, h: 18, l: 76 }, { x: 74, o: 68, c: 30, h: 22, l: 74 }] },
  { title: 'sf.type.gap', text: 'sf.type.gap.text', y: 48, bars: [{ x: 52, o: 82, c: 48, h: 40, l: 88 }, { x: 74, o: 48, c: 14, h: 10, l: 58 }] },
  { title: 'sf.type.doji', text: 'sf.type.doji.text', y: 52, bars: [{ x: 40, o: 84, c: 52, h: 46, l: 90 }, { x: 62, o: 50, c: 49, h: 34, l: 66 }, { x: 84, o: 46, c: 12, h: 8, l: 56 }] },
  {
    title: 'sf.type.flip',
    text: 'sf.type.flip.text',
    y: 46,
    bars: [{ x: 22, o: 82, c: 46, h: 40, l: 88 }, { x: 40, o: 46, c: 66, h: 42, l: 72 }, { x: 64, o: 66, c: 18, h: 12, l: 70 }],
    path: '70,18 92,30 106,45 126,20',
  },
];

function TypesCard() {
  const t = useT();
  return (
    <Card size="small" title={t('sf.types')}>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {TYPES.map((d) => (
          <figure key={d.title} className="how-figure" style={{ margin: 0 }}>
            <svg viewBox="0 0 140 100" role="img" aria-label={t(d.title)} className="how-svg">
              <line x1={8} x2={132} y1={d.y} y2={d.y} stroke={GOLD} strokeWidth={1.5} strokeDasharray="4 3" />
              {d.bars.map((b) => (
                <g key={b.x} className={`how-candle ${b.c < b.o ? 'how-candle--up' : 'how-candle--down'}`}>
                  <line x1={b.x + 6} x2={b.x + 6} y1={b.h} y2={b.l} />
                  <rect x={b.x} y={Math.min(b.o, b.c)} width={12} height={Math.max(2, Math.abs(b.o - b.c))} rx={2} />
                </g>
              ))}
              {d.path && <polyline className="how-path" points={d.path} />}
            </svg>
            <figcaption>
              <strong>{t(d.title)}. </strong>
              {t(d.text)}
            </figcaption>
          </figure>
        ))}
      </div>
    </Card>
  );
}

/* ---------- tabs ---------- */

/** Analysis: the two storylines, the fresh levels and the course's level types. */
export function SfAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.sfOutput);
  const candles = useMarketStore((s) => s.sfCandles);
  const timezone = useMarketStore((s) => s.timezone);
  if (!o) return <Waiting />;
  const { analysis } = o;
  const story = (s: SfStory | null) => (s ? s.direction : t('sf.none'));
  const color = (s: SfStory | null) => (s ? (s.direction === 'BUY' ? GREEN : RED) : undefined);
  const levels = nearest(analysis.fresh, analysis.direction, o.currentPrice, 6);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="H1" liveCandles={candles} levels={levelLines(levels)} title={t('sf.chartTitle')} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('sf.h4'), value: story(analysis.h4), color: color(analysis.h4) },
          { label: t('sf.h1'), value: story(analysis.h1), color: color(analysis.h1) },
        ]}
      />
      <Alert type={analysis.direction ? 'success' : 'info'} showIcon title={analysis.direction ? t('sf.agree', { direction: analysis.direction }) : t('sf.disagree')} />
      <Card size="small" title={t('sf.fresh')}>
        <Table
          size="small"
          rowKey={(l) => `${l.time}-${l.direction}`}
          dataSource={levels}
          pagination={false}
          scroll={{ x: true }}
          locale={{ emptyText: t('sf.noLevels') }}
          columns={[
            { title: t('sf.side'), render: (_, l) => <Tag color={l.direction === 'BUY' ? 'success' : 'error'}>{l.direction}</Tag> },
            { title: t('sf.kind'), render: (_, l) => `${l.kind} SNR` },
            { title: t('sf.level'), render: (_, l) => fmt(l.price) },
            { title: t('sf.limit'), render: (_, l) => fmt(l.limit) },
            { title: t('sf.made'), render: (_, l) => formatDateTime(l.time, timezone) },
          ]}
        />
      </Card>
      <TypesCard />
    </Space>
  );
}

/** Real time: the open position with its stop and target, or the level being waited for. */
export function SfEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.sfOutput);
  const candles = useMarketStore((s) => s.sfCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const mine = useOpenTradesQuery(SNR_COURSE).data?.[0] ?? null;
  if (!o) return <Waiting />;
  const { direction, fresh } = o.analysis;
  const next = direction ? (nearest(fresh, direction, o.currentPrice, 1)[0] ?? null) : null;
  const levels: ChartLevel[] = mine
    ? [
        { price: mine.movementStartPrice, color: GOLD, title: 'SnR', lineStyle: 2 },
        { price: mine.entryPrice, color: BLUE, title: t('fibo.d.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('fibo.d.stop'), lineStyle: 0 },
        { price: mine.takeProfit1, color: GREEN, title: 'TP', lineStyle: 0 },
      ]
    : levelLines(next ? [next] : []);
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const status = mine
    ? t('sf.status.position')
    : o.newsBlocked
      ? t('sf.status.news')
      : next
        ? t('sf.status.wait', { direction: next.direction, level: priceText(next.price) })
        : direction
          ? t('sf.noLevels')
          : t('sf.disagree');

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="H1" liveCandles={candles} levels={levels} title={t('sf.chartTitle')} />

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('signal.title')}</span>
          <Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
            {mine ? mine.direction : t('phase.WAITING')}
          </Tag>
        </div>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert type="info" showIcon title={`${t('sf.status')}: ${status}`} />
          {mine && (
            <>
              <Typography.Text>{t('fibo.q.entryAt', { price: priceText(mine.entryPrice), time: formatDateTime(mine.confirmationTime, timezone) })}</Typography.Text>
              <PlanLadder
                entry={mine.entryPrice}
                rows={[
                  { label: t('strat.e.entry'), price: mine.entryPrice, color: BLUE },
                  { label: t('strat.e.stop'), price: mine.stopLoss, color: RED },
                  { label: 'TP', price: mine.takeProfit1, color: GREEN },
                ]}
              />
              {pnl !== null && (
                <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                  {pnl >= 0 ? '+' : ''}
                  {priceText(pnl)}
                </Typography.Text>
              )}
              <ClosePositionButton strategy={SNR_COURSE} />
            </>
          )}
        </Space>
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.sf.when1', 'strat.e.sf.when2', 'strat.e.sf.when3']} />
        <RecentTrades strategy={SNR_COURSE} />
      </div>
      <DeskResults strategy={SNR_COURSE} />
    </Space>
  );
}
