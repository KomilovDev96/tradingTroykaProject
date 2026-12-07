import { Alert, Card, Col, Empty, Row, Space, Tag, Typography } from 'antd';
import { useAiStatus } from '../../entities/ai/api/ai';
import { useAiLongStatus } from '../../entities/ai-long/api/aiLong';
import { useMarketStore } from '../../entities/market/model/store';
import { AI, AI_LONG, FIBO_QM, LONG_TERM, SCALPING } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { useT } from '../../shared/i18n';
import { formatDateTime } from '../../shared/lib/time';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import { TradingChart, type ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';
const AMBER = '#ff9f43';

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
    { price: o.lowDemand, color: AMBER, title: t('strat.a.min') },
    { price: o.upperLevel, color: BLUE, title: t('strat.a.upper'), lineStyle: 1 },
    { price: o.lowerLevel, color: BLUE, title: t('strat.a.lower'), lineStyle: 1 },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('strat.a.max'), value: fmt(o.highDemand), color: RED },
          { label: t('strat.a.min'), value: fmt(o.lowDemand), color: AMBER },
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
        { price: mine.entryPrice, color: BLUE, title: t('strat.e.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
      ]
    : [
        { price: o?.potentialEntryPrice ?? null, color: BLUE, title: t('strat.e.entry') },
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
                    { label: t('strat.e.entry'), price: entry, color: BLUE },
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
    { price: has ? lo : null, color: AMBER, title: t('strat.a.min') },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('strat.a.max'), value: has ? fmt(hi) : '—', color: RED, hint: '24 h' },
          { label: t('strat.a.min'), value: has ? fmt(lo) : '—', color: AMBER, hint: '24 h' },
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
        { label: t('strat.e.entry'), price: mine.entryPrice, color: BLUE },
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
    { price: o?.lowDemand ?? null, color: AMBER, title: t('strat.a.min') },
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
    { price: entry, color: BLUE, title: t('strat.e.entry'), lineStyle: 0 },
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
                  { label: t('strat.e.entry'), price: entry, color: BLUE },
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
  const levels: ChartLevel[] = [{ price: plan?.invalidation ?? null, color: AMBER, title: t('strat.e.invalidation') }];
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
        { price: plan.entry, color: BLUE, title: t('strat.e.entry'), lineStyle: 0 },
        { price: plan.currentStop, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
        { price: plan.takeProfit1, color: '#2ea043', title: 'TP1' },
        { price: plan.takeProfit2, color: '#2ea043', title: 'TP2' },
        { price: plan.takeProfit3, color: '#00e676', title: 'TP3', lineStyle: 0 },
        { price: plan.invalidation, color: AMBER, title: t('strat.e.invalidation') },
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
                    { label: t('strat.e.entry'), price: plan.entry, color: BLUE },
                    { label: t('strat.e.stop'), price: plan.currentStop, color: RED },
                    { label: 'TP1', price: plan.takeProfit1, color: '#2ea043', done: plan.targetsHit >= 1 },
                    { label: 'TP2', price: plan.takeProfit2, color: '#2ea043', done: plan.targetsHit >= 2 },
                    { label: 'TP3', price: plan.takeProfit3, color: '#00e676', done: plan.targetsHit >= 3 },
                    { label: t('strat.e.invalidation'), price: plan.invalidation, color: AMBER },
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

/* ---------- Fibo QM (video lesson, 30m) ---------- */

const GOLD = '#e0a62b';

function zoneText(top: number, bottom: number) {
  return `${fmt(top)} – ${fmt(bottom)}`;
}

export function FiboQmAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.fiboQmOutput);
  const candles = useMarketStore((s) => s.fiboQmCandles);
  if (!o) return <Waiting />;
  const a = o.analysis;
  const s = a.setup;
  const buy = s?.direction === 'BUY';
  const oldLabel = t(buy ? 'fibo.a.oldHigh' : 'fibo.a.oldLow');
  const levels: ChartLevel[] = s
    ? [
        { price: s.oldLevel, color: RED, title: oldLabel, lineStyle: 0 },
        { price: s.fibOne, color: BLUE, title: '1' },
        { price: s.levels.l618, color: GOLD, title: '0.618' },
        { price: s.levels.l50, color: GOLD, title: '0.5' },
        { price: s.fibZero, color: AMBER, title: '0' },
        { price: s.entries.ob.top, color: '#9254de', title: 'OB', lineStyle: 1 },
        { price: s.entries.ob.bottom, color: '#9254de', title: 'OB', lineStyle: 1 },
        ...(s.entries.imb ? [{ price: s.entries.imb.top, color: '#13c2c2', title: 'IMB', lineStyle: 1 }, { price: s.entries.imb.bottom, color: '#13c2c2', title: 'IMB', lineStyle: 1 }] : []),
      ]
    : [
        { price: a.lastSwingHigh?.price ?? null, color: RED, title: t('fibo.a.swingHigh') },
        { price: a.lastSwingLow?.price ?? null, color: AMBER, title: t('fibo.a.swingLow') },
      ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('fibo.a.structure'), value: t(`fibo.a.structure.${a.structure}` as const) },
          { label: t('fibo.a.swingHigh'), value: fmt(a.lastSwingHigh?.price ?? null), color: RED },
          { label: t('fibo.a.swingLow'), value: fmt(a.lastSwingLow?.price ?? null), color: AMBER },
          ...(s ? [{ label: oldLabel, value: fmt(s.oldLevel), color: RED, hint: `${buy ? t('fibo.a.qmLow') : t('fibo.a.qmHigh')}: ${fmt(s.qmExtreme)}` }] : []),
        ]}
      />
      <Alert type="info" showIcon title={t('fibo.a.hint')} />
      {!s ? (
        <Alert type="warning" showIcon title={t('fibo.a.noSetup')} />
      ) : (
        <>
          <Alert type={s.valid ? 'success' : 'warning'} showIcon title={s.valid ? t('fibo.a.valid') : t('fibo.a.rejected')} />
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card size="small" title={t('fibo.a.fibTitle')} extra={<Tag color={buy ? 'success' : 'error'}>{buy ? t('strat.e.buy') : t('strat.e.sell')}</Tag>}>
                <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
                  {t('fibo.a.signalCandle')}: {formatDateTime(s.signalCandle.time, useMarketStore.getState().timezone)} · {t('fibo.a.signalCandle.hint')}
                </Typography.Paragraph>
                <PlanLadder
                  entry={s.fibOne}
                  rows={[
                    { label: 'TP2 · 2.618', price: s.levels.tp2, color: '#00e676' },
                    { label: 'TP1 · 1.618', price: s.levels.tp1, color: '#2ea043' },
                    { label: t('fibo.a.fibOne'), price: s.levels.l1, color: BLUE },
                    { label: '0.786', price: s.levels.l786, color: GOLD },
                    { label: '0.618', price: s.levels.l618, color: GOLD },
                    { label: '0.5', price: s.levels.l50, color: GOLD },
                    { label: t('fibo.a.fibZero'), price: s.levels.l0, color: AMBER },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card size="small" title={t('fibo.a.zonesTitle')}>
                <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                  <div>
                    <Typography.Text strong style={{ color: '#13c2c2' }}>{t('fibo.a.imb')}</Typography.Text>
                    <div>{s.entries.imb ? zoneText(s.entries.imb.top, s.entries.imb.bottom) : <Typography.Text type="secondary">{t('fibo.a.imbNone')}</Typography.Text>}</div>
                  </div>
                  <div>
                    <Typography.Text strong style={{ color: '#9254de' }}>{t('fibo.a.ob')}</Typography.Text>
                    <div>{zoneText(s.entries.ob.top, s.entries.ob.bottom)}</div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      0.5 · {fmt(s.entries.ob.fib50)} · 0.618 · {fmt(s.entries.ob.fib618)} · 0.786 · {fmt(s.entries.ob.fib786)}
                    </Typography.Text>
                  </div>
                </Space>
              </Card>
            </Col>
          </Row>
        </>
      )}
      <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
    </Space>
  );
}

export function FiboQmEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.fiboQmOutput);
  const candles = useMarketStore((s) => s.fiboQmCandles);
  const mine = useOpenTradesQuery(FIBO_QM).data?.[0] ?? null;
  const s = o?.analysis.setup ?? null;
  const planned = s && s.valid ? s : null;
  const buy = (mine ? mine.direction === 'BUY' : planned?.direction === 'BUY');
  const touched = o?.analysis.entriesTouched ?? null;
  const imbEdge = planned?.entries.imb ? (buy ? planned.entries.imb.top : planned.entries.imb.bottom) : null;
  const obEdge = planned ? (buy ? planned.entries.ob.top : planned.entries.ob.bottom) : null;
  const stop = mine?.stopLoss ?? planned?.stopLoss ?? null;
  const tp1 = mine?.takeProfit1 ?? planned?.takeProfit1 ?? null;
  const tp2 = mine?.takeProfit2 ?? planned?.takeProfit2 ?? null;
  const entryMain = mine?.entryPrice ?? planned?.entries.zone1 ?? null;
  const rows = [
    { label: t('fibo.e.zone1'), price: entryMain, color: BLUE, done: touched?.[0] },
    { label: t('fibo.e.fib50'), price: planned?.entries.fib50 ?? null, color: GOLD, done: touched?.[1] },
    { label: t('fibo.e.fib618'), price: planned?.entries.fib618 ?? null, color: GOLD, done: touched?.[2] },
    { label: t('fibo.e.imb'), price: imbEdge, color: '#13c2c2', done: touched?.[3] },
    { label: t('fibo.e.ob'), price: obEdge, color: '#9254de', done: touched?.[4] },
  ];
  const exits = [
    { label: t('fibo.e.stop'), price: stop, color: RED },
    { label: t('fibo.e.tp1'), price: tp1, color: '#2ea043', done: !!mine && mine.targetsHit >= 1 },
    { label: t('fibo.e.tp2'), price: tp2, color: '#00e676' },
  ];
  const levels: ChartLevel[] = [...rows, ...exits].map((r, i) => ({ price: r.price, color: r.color, title: r.label.replace(/^\d\) /, ''), lineStyle: i === 0 || i >= 5 ? 0 : 2 }));
  const pnl = mine && o ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const risk = entryMain !== null && stop !== null ? Math.abs(entryMain - stop) : 0;
  const rr = risk > 0 && tp2 !== null && entryMain !== null ? Math.abs(tp2 - entryMain) / risk : null;
  const dir = mine?.direction ?? planned?.direction ?? null;
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Chart candles={candles} levels={levels} title={t('strat.a.chartTitle')} />
      </Col>
      <Col xs={24} lg={10}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Card size="small" title={t('fibo.e.entriesTitle')} extra={<Tag color={dir === 'BUY' ? 'success' : dir === 'SELL' ? 'error' : 'default'}>{dir ? (dir === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}</Tag>}>
            {!planned && !mine ? (
              <Typography.Text type="secondary">{t('fibo.e.noSetup')}</Typography.Text>
            ) : (
              <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                <PlanLadder entry={entryMain} rows={rows} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('fibo.e.main')}: {t('fibo.e.zone1')} · {t('fibo.e.touched')} = {t('strat.reached')}
                </Typography.Text>
                {planned?.entries.imb && <Typography.Text type="secondary" style={{ fontSize: 12 }}>IMB: {zoneText(planned.entries.imb.top, planned.entries.imb.bottom)}</Typography.Text>}
                {planned && <Typography.Text type="secondary" style={{ fontSize: 12 }}>OB: {zoneText(planned.entries.ob.top, planned.entries.ob.bottom)}</Typography.Text>}
              </Space>
            )}
          </Card>
          {(planned || mine) && (
            <Card size="small" title={t('fibo.e.exitTitle')}>
              <PlanLadder entry={entryMain} rows={exits} />
              {rr !== null && (
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  {t('fibo.e.rr')}: 1 : {rr.toFixed(2)}
                </Typography.Paragraph>
              )}
              {pnl !== null && (
                <Typography.Text strong style={{ color: pnl >= 0 ? GREEN : RED }}>
                  {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}
                </Typography.Text>
              )}
              <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0', fontSize: 12 }}>{t('fibo.e.planNote')}</Typography.Paragraph>
              <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0', fontSize: 12 }}>{t('fibo.e.stopNote')}</Typography.Paragraph>
            </Card>
          )}
          <WhenCard keys={['strat.e.fibo.when1', 'strat.e.fibo.when2', 'strat.e.fibo.when3']} />
          <RecentTrades strategy={FIBO_QM} />
        </Space>
      </Col>
    </Row>
  );
}
