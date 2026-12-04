import { Alert, Card, Col, Empty, Row, Space, Tag, Typography } from 'antd';
import { useAiStatus } from '../../entities/ai/api/ai';
import { useAiLongStatus } from '../../entities/ai-long/api/aiLong';
import { useMarketStore } from '../../entities/market/model/store';
import { AI, AI_LONG, LONG_TERM, SCALPING } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { useT } from '../../shared/i18n';
import { formatDateTime } from '../../shared/lib/time';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import { TradingChart, type ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';

const GREEN = '#3fb950';
const RED = '#f85149';
const BLUE = '#58a6ff';
const GOLD = '#d4a017';

export function Chart({ candles, levels, title }: { candles: ReturnType<typeof useMarketStore.getState>['candles']; levels: ChartLevel[]; title: string }) {
  return (
    <Card title={title} size="small">
      <TradingChart candles={candles} levels={levels} />
    </Card>
  );
}

export function Waiting() {
  const t = useT();
  return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('strat.a.waiting')} />;
}

export function NoPosition() {
  const t = useT();
  return <Typography.Text type="secondary">{t('strat.e.noPosition')}</Typography.Text>;
}

/* ---------- Troika 5M ---------- */

export function TroykaAnalysis() {
  const t = useT();
  const o = useMarketStore((s) => s.output);
  const candles = useMarketStore((s) => s.candles);
  if (!o) return <Waiting />;
  const dir = o.movementDirection === 'UP' ? t('strat.a.up') : o.movementDirection === 'DOWN' ? t('strat.a.down') : t('strat.a.none');
  const levels: ChartLevel[] = [
    { price: o.highDemand, color: RED, title: t('strat.a.max') },
    { price: o.lowDemand, color: GREEN, title: t('strat.a.min') },
    { price: o.upperLevel, color: BLUE, title: t('strat.a.upper'), lineStyle: 1 },
    { price: o.lowerLevel, color: BLUE, title: t('strat.a.lower'), lineStyle: 1 },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('strat.a.max'), value: fmt(o.highDemand), color: RED },
          { label: t('strat.a.min'), value: fmt(o.lowDemand), color: GREEN },
          { label: t('strat.a.range'), value: o.rangePoints === null ? '—' : t('strat.a.points', { n: o.rangePoints.toFixed(1) }) },
          { label: t('strat.a.trend'), value: dir, hint: t('strat.a.candles', { n: Math.min(3, Math.floor(o.movementDuration / 5)) }) },
        ]}
      />
      <Alert type="info" showIcon title={t('strat.a.levelsHint')} />
      <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
    </Space>
  );
}

export function TroykaEntries() {
  const t = useT();
  const o = useMarketStore((s) => s.output);
  const mine = useOpenTradesQuery(SCALPING).data?.[0] ?? null;
  const candles = useMarketStore((s) => s.candles);
  const levels: ChartLevel[] = mine
    ? [
        { price: mine.entryPrice, color: GREEN, title: t('strat.e.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
      ]
    : [
        { price: o?.potentialEntryPrice ?? null, color: GREEN, title: t('strat.e.entry') },
        { price: o?.potentialStopLoss ?? null, color: RED, title: t('strat.e.potentialStop') },
      ];
  const entry = mine?.entryPrice ?? o?.potentialEntryPrice ?? null;
  const stop = mine?.stopLoss ?? o?.potentialStopLoss ?? null;
  const pnl = mine && o ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
      </Col>
      <Col xs={24} lg={10}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Card size="small" title={t('strat.e.status')} extra={<Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'}>{mine ? (mine.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}</Tag>}>
            {entry === null && stop === null ? (
              <NoPosition />
            ) : (
              <>
                <PlanLadder
                  entry={entry}
                  rows={[
                    { label: t('strat.e.entry'), price: entry, color: GREEN },
                    { label: mine ? t('strat.e.stop') : t('strat.e.potentialStop'), price: stop, color: RED },
                  ]}
                />
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  {t('strat.e.takeProfit')}: {t('strat.e.noTake')}
                </Typography.Paragraph>
                {pnl !== null && (
                  <Typography.Text strong style={{ color: pnl >= 0 ? GREEN : RED }}>
                    {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}
                  </Typography.Text>
                )}
              </>
            )}
          </Card>
          <WhenCard keys={['strat.e.scalp.when1', 'strat.e.scalp.when2', 'strat.e.scalp.when3']} />
          <RecentTrades strategy={SCALPING} />
        </Space>
      </Col>
    </Row>
  );
}

/* ---------- Troika H1 ---------- */

export function H1Analysis() {
  const t = useT();
  const o = useMarketStore((s) => s.longTermOutput);
  const candles = useMarketStore((s) => s.longTermCandles);
  if (!o) return <Waiting />;
  const sp = o.speedometer;
  const hi = candles.slice(-24).reduce((m, c) => Math.max(m, c.high), -Infinity);
  const lo = candles.slice(-24).reduce((m, c) => Math.min(m, c.low), Infinity);
  const has = candles.length > 0;
  const dir = o.movementDirection === 'UP' ? t('strat.a.up') : o.movementDirection === 'DOWN' ? t('strat.a.down') : t('strat.a.none');
  const levels: ChartLevel[] = [
    { price: has ? hi : null, color: RED, title: t('strat.a.max') },
    { price: has ? lo : null, color: GREEN, title: t('strat.a.min') },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('strat.a.max'), value: has ? fmt(hi) : '—', color: RED, hint: '24 h' },
          { label: t('strat.a.min'), value: has ? fmt(lo) : '—', color: GREEN, hint: '24 h' },
          { label: t('strat.a.adr'), value: sp ? t('strat.a.points', { n: sp.dailySpeed.toFixed(1) }) : '—' },
          { label: t('strat.a.step'), value: sp ? t('strat.a.points', { n: sp.step.toFixed(1) }) : '—' },
          { label: t('strat.a.trend'), value: dir, hint: t('strat.a.candles', { n: o.movementCandles }) },
        ]}
      />
      {!sp && <Alert type="warning" showIcon title={t('strat.a.noSpeed')} />}
      <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
    </Space>
  );
}

export function H1Entries() {
  const t = useT();
  const o = useMarketStore((s) => s.longTermOutput);
  const candles = useMarketStore((s) => s.longTermCandles);
  const mine = useOpenTradesQuery(LONG_TERM).data?.[0] ?? null;
  const rows = mine
    ? [
        { label: t('strat.e.entry'), price: mine.entryPrice, color: GREEN },
        { label: t('strat.e.stop'), price: mine.stopLoss, color: RED },
        { label: 'TP1', price: mine.takeProfit1, color: '#2ea043', done: mine.targetsHit >= 1 },
        { label: 'TP2', price: mine.takeProfit2, color: '#2ea043', done: mine.targetsHit >= 2 },
        { label: 'TP3', price: mine.takeProfit3, color: '#00e676', done: mine.targetsHit >= 3 },
      ]
    : [{ label: t('strat.e.potentialStop'), price: o?.potentialStopLoss ?? null, color: RED }];
  const levels: ChartLevel[] = rows.map((r) => ({ price: r.price, color: r.color, title: r.label, lineStyle: 0 }));
  const pnl = mine && o ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
      </Col>
      <Col xs={24} lg={10}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Card size="small" title={t('strat.e.status')} extra={<Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'}>{mine ? (mine.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}</Tag>}>
            {!mine && o?.potentialStopLoss == null ? <NoPosition /> : <PlanLadder entry={mine?.entryPrice ?? null} rows={rows} />}
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? GREEN : RED }}>
                {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}
              </Typography.Text>
            )}
          </Card>
          <WhenCard keys={['strat.e.h1.when1', 'strat.e.h1.when2', 'strat.e.h1.when3']} />
          <RecentTrades strategy={LONG_TERM} />
        </Space>
      </Col>
    </Row>
  );
}

/* ---------- AI scalper (super admin) ---------- */

export function GuardAlert({ guard }: { guard: { reason: string } | null }) {
  const t = useT();
  return guard ? <Alert type="warning" showIcon title={t('strat.e.guard')} description={guard.reason} /> : null;
}

export function AiAnalysisTab() {
  const t = useT();
  const { data } = useAiStatus();
  const candles = useMarketStore((s) => s.candles);
  const o = useMarketStore((s) => s.output);
  const last = data?.last ?? null;
  const levels: ChartLevel[] = [
    { price: o?.highDemand ?? null, color: RED, title: t('strat.a.max') },
    { price: o?.lowDemand ?? null, color: GREEN, title: t('strat.a.min') },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small" title={t('strat.a.verdict')} extra={last && <Tag>{formatDateTimeShort(last.time)}</Tag>}>
        {last ? <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{last.analysis}</Typography.Paragraph> : <Typography.Text type="secondary">{t('strat.a.noVerdict')}</Typography.Text>}
      </Card>
      <BriefingCard showLists={false} />
      <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
    </Space>
  );
}

function formatDateTimeShort(ms: number) {
  return formatDateTime(ms, useMarketStore.getState().timezone);
}

export function AiEntriesTab() {
  const t = useT();
  const { data } = useAiStatus();
  const candles = useMarketStore((s) => s.candles);
  const p = data?.position ?? null;
  const last = data?.last ?? null;
  const proposal = !p && last && last.decision !== 'SKIP' && last.decision !== 'NOTE' ? last : null;
  const entry = p?.entryPrice ?? proposal?.entry ?? null;
  const stop = p?.stopLoss ?? proposal?.stopLoss ?? null;
  const take = p?.takeProfit ?? proposal?.takeProfit ?? null;
  const dir = p?.direction ?? proposal?.decision ?? null;
  const levels: ChartLevel[] = [
    { price: entry, color: GREEN, title: t('strat.e.entry'), lineStyle: 0 },
    { price: stop, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
    { price: take, color: '#00e676', title: t('strat.e.takeProfit'), lineStyle: 0 },
  ];
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <GuardAlert guard={data?.guard ?? null} />
          <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
        </Space>
      </Col>
      <Col xs={24} lg={10}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Card size="small" title={t('strat.e.status')} extra={<Tag color={dir === 'BUY' ? 'success' : dir === 'SELL' ? 'error' : 'default'}>{dir ? (dir === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}</Tag>}>
            {entry === null ? (
              <NoPosition />
            ) : (
              <PlanLadder
                entry={entry}
                rows={[
                  { label: t('strat.e.entry'), price: entry, color: GREEN },
                  { label: t('strat.e.stop'), price: stop, color: RED },
                  { label: t('strat.e.takeProfit'), price: take, color: '#00e676' },
                ]}
              />
            )}
            {p && (
              <Typography.Text strong style={{ color: p.pnlPoints >= 0 ? GREEN : RED }}>
                {t('strat.e.pnl')}: {p.pnlPoints >= 0 ? '+' : ''}{p.pnlPoints.toFixed(2)}
              </Typography.Text>
            )}
          </Card>
          <WhenCard keys={['strat.e.ai.when1', 'strat.e.ai.when2', 'strat.e.ai.when3']} />
          <RecentTrades strategy={AI} />
        </Space>
      </Col>
    </Row>
  );
}

/* ---------- AI long-term (super admin) ---------- */

export function AiLongAnalysisTab() {
  const t = useT();
  const { data } = useAiLongStatus();
  const candles = useMarketStore((s) => s.longTermCandles);
  const plan = data?.plan ?? null;
  const last = data?.last ?? null;
  const levels: ChartLevel[] = [{ price: plan?.invalidation ?? null, color: GOLD, title: t('strat.e.invalidation') }];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small" title={t('strat.a.verdict')} extra={last && <Tag>{formatDateTimeShort(last.time)}</Tag>}>
        {last ? <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{last.analysis}</Typography.Paragraph> : <Typography.Text type="secondary">{t('strat.a.noVerdict')}</Typography.Text>}
      </Card>
      <BriefingCard showLists={false} />
      <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
    </Space>
  );
}

export function AiLongEntriesTab() {
  const t = useT();
  const { data } = useAiLongStatus();
  const candles = useMarketStore((s) => s.longTermCandles);
  const plan = data?.plan ?? null;
  const levels: ChartLevel[] = plan
    ? [
        { price: plan.entry, color: GREEN, title: t('strat.e.entry'), lineStyle: 0 },
        { price: plan.currentStop, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
        { price: plan.takeProfit1, color: '#2ea043', title: 'TP1' },
        { price: plan.takeProfit2, color: '#2ea043', title: 'TP2' },
        { price: plan.takeProfit3, color: '#00e676', title: 'TP3', lineStyle: 0 },
        { price: plan.invalidation, color: GOLD, title: t('strat.e.invalidation') },
      ]
    : [];
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <GuardAlert guard={data?.guard ?? null} />
          <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
        </Space>
      </Col>
      <Col xs={24} lg={10}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Card
            size="small"
            title={t('strat.e.plan')}
            extra={plan && <Tag color={plan.direction === 'BUY' ? 'success' : 'error'}>{`${plan.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')} · ${t(plan.status === 'PENDING' ? 'strat.e.pending' : 'strat.e.open')}`}</Tag>}
          >
            {!plan ? (
              <NoPosition />
            ) : (
              <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                <PlanLadder
                  entry={plan.entry}
                  rows={[
                    { label: t('strat.e.entry'), price: plan.entry, color: GREEN },
                    { label: t('strat.e.stop'), price: plan.currentStop, color: RED },
                    { label: 'TP1', price: plan.takeProfit1, color: '#2ea043', done: plan.targetsHit >= 1 },
                    { label: 'TP2', price: plan.takeProfit2, color: '#2ea043', done: plan.targetsHit >= 2 },
                    { label: 'TP3', price: plan.takeProfit3, color: '#00e676', done: plan.targetsHit >= 3 },
                    { label: t('strat.e.invalidation'), price: plan.invalidation, color: GOLD },
                  ]}
                />
                <Typography.Text strong>{t('strat.e.thesis')}</Typography.Text>
                <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{plan.thesis}</Typography.Paragraph>
              </Space>
            )}
          </Card>
          <WhenCard keys={['strat.e.aiLong.when1', 'strat.e.aiLong.when2', 'strat.e.aiLong.when3']} />
          <RecentTrades strategy={AI_LONG} />
        </Space>
      </Col>
    </Row>
  );
}
