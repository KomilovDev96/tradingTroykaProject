import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { fiboQmLevels, fiboQmPnl, type FiboQmProgress } from '@troyka/strategy-engine';
import { Alert, Card, Col, Empty, Progress, Row, Space, Tag, Typography, Descriptions } from 'antd';
import { useAiStatus } from '../../entities/ai/api/ai';
import { useAiLongStatus } from '../../entities/ai-long/api/aiLong';
import { useMarketStore } from '../../entities/market/model/store';
import { AI, AI_LONG, FIBO_QM, LONG_TERM, SCALPING } from '../../entities/strategy/model/types';
import { useOpenTradesQuery, useTradesQuery } from '../../entities/trade/api/queries';
import { useStrategyActivation } from '../../entities/strategy/api/activation';
import { useT } from '../../shared/i18n';
import type { TradeDTO } from '../../entities/trade/model/types';
import type { FiboQmSetup } from '../../entities/strategy/model/types';
import { formatDateTime } from '../../shared/lib/time';
import { FiboQmDrawing } from '../../widgets/fibo-qm-drawing/FiboQmDrawing';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { ChartPositionOverlay } from '../../widgets/trading-chart/ChartPositionOverlay';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import { OpenTrades } from '../../widgets/open-trades/OpenTrades';
import { DeskResults, TradingDesk } from './desk';
import { fmt } from './format';
import { PlanLadder, type PlanRow, RecentTrades, StatRow, WhenCard } from './parts';
import { pointsText, priceText, toPoints } from '../../shared/lib/instrument';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';
const AMBER = '#ff9f43';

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
          { label: t('strat.a.range'), value: o.rangePoints === null ? '—' : t('strat.a.points', { n: toPoints(o.rangePoints).toFixed(1) }) },
          { label: t('strat.a.trend'), value: dir, hint: t('strat.a.candles', { n: Math.min(3, Math.floor(o.movementDuration / 5)) }) },
        ]}
      />
      <Alert type="info" showIcon title={t('strat.a.levelsHint')} />
      <StrategyChart native="M5" liveCandles={candles} levels={levels} />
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
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <StrategyChart native="M5" strategy={SCALPING} liveCandles={candles} levels={levels} overlay={<ChartPositionOverlay strategy={SCALPING} />} />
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
                      {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{pointsText(pnl)}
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
      <TradingDesk strategy={SCALPING} />
    </Space>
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
          { label: t('strat.a.adr'), value: sp ? t('strat.a.points', { n: toPoints(sp.dailySpeed).toFixed(1) }) : '—' },
          { label: t('strat.a.step'), value: sp ? t('strat.a.points', { n: toPoints(sp.step).toFixed(1) }) : '—' },
          { label: t('strat.a.trend'), value: dir, hint: t('strat.a.candles', { n: o.movementCandles }) },
        ]}
      />
      {!sp && <Alert type="warning" showIcon title={t('strat.a.noSpeed')} />}
      <StrategyChart native="H1" liveCandles={candles} levels={levels} />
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
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <StrategyChart native="H1" strategy={LONG_TERM} liveCandles={candles} levels={levels} overlay={<ChartPositionOverlay strategy={LONG_TERM} />} />
        </Col>
        <Col xs={24} lg={10}>
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Card size="small" title={t('strat.e.status')} extra={<Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'}>{mine ? (mine.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')) : t('strat.e.wait')}</Tag>}>
              {!mine && o?.potentialStopLoss == null ? <NoPosition /> : <PlanLadder entry={mine?.entryPrice ?? null} rows={rows} />}
              {pnl !== null && (
                <Typography.Text strong style={{ color: pnl >= 0 ? GREEN : RED }}>
                  {t('strat.e.pnl')}: {pnl >= 0 ? '+' : ''}{pointsText(pnl)}
                </Typography.Text>
              )}
            </Card>
            <WhenCard keys={['strat.e.h1.when1', 'strat.e.h1.when2', 'strat.e.h1.when3']} />
            <RecentTrades strategy={LONG_TERM} />
          </Space>
        </Col>
      </Row>
      <TradingDesk strategy={LONG_TERM} />
    </Space>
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
      <StrategyChart native="M5" liveCandles={candles} levels={levels} />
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
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <GuardAlert guard={data?.guard ?? null} />
            <StrategyChart native="M5" liveCandles={candles} levels={levels} />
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
                  {t('strat.e.pnl')}: {p.pnlPoints >= 0 ? '+' : ''}{pointsText(p.pnlPoints)}
                </Typography.Text>
              )}
            </Card>
            <WhenCard keys={['strat.e.ai.when1', 'strat.e.ai.when2', 'strat.e.ai.when3']} />
            <RecentTrades strategy={AI} />
          </Space>
        </Col>
      </Row>
      <OpenTrades strategy={AI} />
    </Space>
  );
}

/* ---------- AI long-term (super admin) ---------- */

export function AiLongAnalysisTab() {
  const t = useT();
  const { data } = useAiLongStatus();
  const plan = data?.plan ?? null;
  const last = data?.last ?? null;
  const levels: ChartLevel[] = [{ price: plan?.invalidation ?? null, color: AMBER, title: t('strat.e.invalidation') }];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small" title={t('strat.a.verdict')} extra={last && <Tag>{formatDateTimeShort(last.time)}</Tag>}>
        {last ? <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{last.analysis}</Typography.Paragraph> : <Typography.Text type="secondary">{t('strat.a.noVerdict')}</Typography.Text>}
      </Card>
      <BriefingCard showLists={false} />
      <StrategyChart native="H4" levels={levels} />
    </Space>
  );
}

export function AiLongEntriesTab() {
  const t = useT();
  const { data } = useAiLongStatus();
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
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <GuardAlert guard={data?.guard ?? null} />
            <StrategyChart native="H4" levels={levels} />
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
      <OpenTrades strategy={AI_LONG} />
    </Space>
  );
}

/* ---------- Fibo QM (30m) ---------- */

const GOLD = '#e0a62b';
const OB_COLOR = '#9254de';
const IMB_COLOR = '#13c2c2';

const zoneText = (zone: { top: number; bottom: number }) => `${fmt(zone.top)} – ${fmt(zone.bottom)}`;

export function FiboQmAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.fiboQmOutput);
  const candles = useMarketStore((s) => s.fiboQmCandles);
  const timezone = useMarketStore((s) => s.timezone);
  if (!o) return <Waiting />;
  const a = o.analysis;
  const s = a.setup;
  const buy = s?.direction === 'BUY';
  const brokenLabel = t(buy ? 'fibo.a.brokenHigh' : 'fibo.a.brokenLow');
  const levels: ChartLevel[] = s
    ? [
        { price: s.oldLevel, color: RED, title: brokenLabel, lineStyle: 0 },
        { price: s.levels.tp2, color: '#00e676', title: '2.618' },
        { price: s.levels.tp1, color: '#2ea043', title: '1.618', lineStyle: 0 },
        { price: s.levels.l1, color: BLUE, title: '1' },
        { price: s.levels.l618, color: GOLD, title: '0.618' },
        { price: s.levels.l50, color: GOLD, title: '0.5' },
        { price: s.levels.l0, color: AMBER, title: '0' },
        ...(s.entries.ob ? [{ price: s.entries.ob.top, color: OB_COLOR, title: 'OB', lineStyle: 1 }, { price: s.entries.ob.bottom, color: OB_COLOR, title: 'OB', lineStyle: 1 }] : []),
        ...(s.entries.imb ? [{ price: s.entries.imb.top, color: IMB_COLOR, title: 'IMB', lineStyle: 1 }, { price: s.entries.imb.bottom, color: IMB_COLOR, title: 'IMB', lineStyle: 1 }] : []),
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
          ...(s ? [{ label: brokenLabel, value: fmt(s.oldLevel), color: RED }] : []),
        ]}
      />
      <Alert type="info" showIcon title={t('fibo.a.hint')} />
      {!s ? (
        <Alert type="warning" showIcon title={t('fibo.a.noSetup')} />
      ) : (
        <>
          {a.invalidated && <Alert type="warning" showIcon title={t('fibo.a.invalidated')} />}
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card size="small" title={t('fibo.a.fibTitle')} extra={<Tag color={buy ? 'success' : 'error'}>{buy ? t('strat.e.buy') : t('strat.e.sell')}</Tag>}>
                <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
                  {t('fibo.a.signalCandle')}: {formatDateTime(s.signalCandle.time, timezone)}
                </Typography.Paragraph>
                <PlanLadder
                  entry={s.levels.l1}
                  rows={[
                    { label: '2.618', price: s.levels.tp2, color: '#00e676' },
                    { label: '1.618', price: s.levels.tp1, color: '#2ea043' },
                    { label: t('fibo.a.fibOne'), price: s.levels.l1, color: BLUE },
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
                  {s.hammer && (
                    <Typography.Text type="secondary">{t(buy ? 'fibo.a.hammer' : 'fibo.a.star')}: {formatDateTime(s.hammer.time, timezone)}</Typography.Text>
                  )}
                  <div>
                    <Typography.Text strong style={{ color: IMB_COLOR }}>{t('fibo.a.imb')}</Typography.Text>
                    <div>{s.entries.imb ? zoneText(s.entries.imb) : t('fibo.a.zoneNone')}</div>
                  </div>
                  <div>
                    <Typography.Text strong style={{ color: OB_COLOR }}>{t('fibo.a.ob')}</Typography.Text>
                    <div>{s.entries.ob ? zoneText(s.entries.ob) : t('fibo.a.zoneNone')}</div>
                  </div>
                </Space>
              </Card>
            </Col>
          </Row>
        </>
      )}
      {s ? (
        <StrategyChart native="M30" liveCandles={candles} levels={levels} title={t('fibo.d.analysisTitle')} drawing={<>
          <FiboQmDrawing candles={candles} setup={s} mode="analysis" levels={levels} />
          <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0', fontSize: 12 }}>{t('fibo.d.analysisLegend')}</Typography.Paragraph>
        </>} />
      ) : (
        <StrategyChart native="M30" liveCandles={candles} levels={levels} />
      )}
    </Space>
  );
}

/** Readiness of the next entry, step by step — the Fibo QM counterpart of the Troika's «2 of 3 candles». */
/** How close the next entry is: the bar and the six rule steps. */
function FiboQmReadiness({ progress }: { progress: FiboQmProgress | null }) {
  const t = useT();
  const done = progress?.done ?? [false, false, false, false, false, false];
  const count = done.filter(Boolean).length;
  const buy = progress?.direction !== 'SELL';
  const steps = [
    t(buy ? 'fibo.p.downtrend' : 'fibo.p.uptrend'),
    t(buy ? 'fibo.p.newLow' : 'fibo.p.newHigh'),
    t(buy ? 'fibo.p.hammer' : 'fibo.p.star'),
    t(buy ? 'fibo.p.breakHigh' : 'fibo.p.breakLow'),
    t('fibo.p.zones'),
    t('fibo.p.entry'),
  ];
  const next = done.indexOf(false);
  return (
    <div style={{ marginBottom: 16 }}>
      <div>{t('fibo.p.title')}</div>
      <Progress percent={Math.round((count / 6) * 100)} status={next === -1 ? 'success' : 'active'} format={() => `${count} / 6`} />
      <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: 4 }}>
        {steps.map((label, i) => (
          <li key={label}>
            <Typography.Text type={done[i] ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
              {done[i] ? '✓' : i === next ? '➜' : '○'} {label}
            </Typography.Text>
          </li>
        ))}
      </ul>
      {progress && (
        <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
          {t(count >= 4 ? 'fibo.p.entryAt' : 'fibo.p.watch')}: {fmt(progress.level)}
        </Typography.Paragraph>
      )}
    </div>
  );
}

export function FiboQmEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.fiboQmOutput);
  const candles = useMarketStore((s) => s.fiboQmCandles);
  const mine = useOpenTradesQuery(FIBO_QM).data?.[0] ?? null;
  const closedTrades = useTradesQuery({ strategy: FIBO_QM, closedOnly: true }).data;
  const timezone = useMarketStore((s) => s.timezone);
  const latest = o?.analysis.setup && !o.analysis.invalidated ? o.analysis.setup : null;
  // An open trade shows its own setup; otherwise the one waiting for entry, else the newest live one.
  const candidate = o?.pending ?? latest;
  const setup = mine ? (o?.analysis.setup?.signalCandle.time === mine.movementStartTime ? o.analysis.setup : null) : candidate;
  const buy = mine ? mine.direction === 'BUY' : setup?.direction === 'BUY';
  const current = !!setup && setup.signalId === o?.analysis.setup?.signalId;
  const touched = current ? (o?.analysis.entryTimes?.map((x) => x !== null) ?? null) : null;
  const exit = current ? (o?.analysis.exit ?? null) : null;
  const tp1Time = current ? (o?.analysis.tp1Time ?? null) : null;
  // Fib 0/1 of an open trade are stored in its low/high columns, so its levels survive after the setup scrolls away.
  const fib = mine ? fiboQmLevels(buy ? mine.lowDemand : mine.highDemand, buy ? mine.highDemand : mine.lowDemand) : (setup?.levels ?? null);
  const imb = setup?.entries.imb ?? null;
  const ob = setup?.entries.ob ?? null;
  const entry = mine?.entryPrice ?? fib?.l1 ?? null;
  // After TP1 the stop of the open half is the entry itself.
  const atBreakeven = mine ? mine.targetsHit >= 1 : !!tp1Time;
  const stop = mine?.stopLoss ?? (atBreakeven ? entry : (fib?.l0 ?? null));
  const tp1 = mine?.takeProfit1 ?? fib?.tp1 ?? null;
  const tp2 = mine?.takeProfit2 ?? fib?.tp2 ?? null;
  const rows: PlanRow[] = [
    { label: t('fibo.e.main'), price: entry, color: BLUE, done: touched?.[0] },
    { label: t('fibo.e.fib50'), price: fib?.l50 ?? null, color: GOLD, done: touched?.[1] },
    { label: t('fibo.e.fib618'), price: fib?.l618 ?? null, color: GOLD, done: touched?.[2] },
    { label: t('fibo.e.imb'), price: imb ? (buy ? imb.top : imb.bottom) : null, color: IMB_COLOR, done: touched?.[3] },
    { label: t('fibo.e.ob'), price: ob ? (buy ? ob.top : ob.bottom) : null, color: OB_COLOR, done: touched?.[4] },
  ];
  const exits = [
    { label: t(atBreakeven ? 'fibo.e.stopBe' : 'fibo.e.stop'), price: stop, color: RED },
    { label: t('fibo.e.tp1'), price: tp1, color: '#2ea043', done: mine ? mine.targetsHit >= 1 : undefined },
    { label: t('fibo.e.tp2'), price: tp2, color: '#00e676' },
  ];
  // Short names on the chart (long ones would cover the candles); the cards beside it spell them out.
  const titles = [`${t('fibo.d.entry')} 1`, '0.5', '0.618', 'IMB', 'OB', t('fibo.d.stop'), 'TP1', 'TP2'];
  const levels: ChartLevel[] = [...rows, ...exits].map((r, i) => ({ price: r.price, color: r.color, title: titles[i], lineStyle: i === 0 || i >= 5 ? 0 : 2 }));
  // The open trade's profit: after TP1 one half is booked there, the other still follows the price.
  const half = !!mine && mine.targetsHit >= 1 && tp1 !== null;
  const open = mine && tp1 !== null ? { direction: mine.direction, entryPrice: mine.entryPrice, takeProfit1: tp1, targetsHit: mine.targetsHit } : null;
  const pnl = open && o ? fiboQmPnl(open, o.currentPrice) : null;
  const booked = half && open ? fiboQmPnl(open, open.takeProfit1) / 2 : null;
  const risk = entry !== null && fib ? Math.abs(entry - fib.l0) : 0; // the initial risk, level 0
  const rr = risk > 0 && entry !== null && tp1 !== null && tp2 !== null ? (Math.abs(tp1 - entry) + Math.abs(tp2 - entry)) / 2 / risk : null;
  const dir = mine?.direction ?? setup?.direction ?? null;
  // What happened to THIS setup for THIS account: an open trade, a closed one, or nothing (it was over, or started, before the strategy was on).
  const closed = !mine && setup ? (closedTrades?.find((x) => x.movementStartTime === setup.signalCandle.time) ?? null) : null;
  const enteredInHistory = !mine && !closed && current && touched?.[0] === true;
  const state: 'OPEN' | 'CLOSED' | 'MISSED' | 'PENDING' | 'NONE' = mine ? 'OPEN' : closed ? 'CLOSED' : enteredInHistory ? 'MISSED' : setup ? 'PENDING' : 'NONE';
  const history = state === 'MISSED' ? t('fibo.q.touched') : undefined;
  if (history) for (const r of rows) r.doneLabel = history;
  const reached = (row: PlanRow | undefined) => row?.done && <Tag color="success" style={{ margin: '0 0 0 8px' }}>{row.doneLabel ?? t('strat.reached')}</Tag>;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <div>
        {setup ? (
          <StrategyChart native="M30" liveCandles={candles} levels={levels} title={t('fibo.d.entriesTitle')} drawing={<>
            <FiboQmDrawing candles={candles} setup={setup} mode="entries" levels={levels} entryTimes={current ? (o?.analysis.entryTimes ?? null) : null} tp1Time={tp1Time} exit={exit} />
            <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0', fontSize: 12 }}>{t('fibo.d.entriesLegend')}</Typography.Paragraph>
          </>} />
        ) : (
          <StrategyChart native="M30" liveCandles={candles} levels={levels} />
        )}
      </div>

      <FiboQmSignalCard
        state={state}
        mine={mine}
        closed={closed}
        setup={setup}
        now={o?.currentPrice ?? null}
        pnl={pnl}
        booked={booked}
        half={half}
        entry={fib?.l1 ?? null}
        stop={fib?.l0 ?? null}
        tp1={tp1}
        tp2={tp2}
        direction={dir}
        progress={o?.analysis.progress ?? null}
        exit={exit}
        enteredAt={o?.analysis.entryTimes?.[0] ?? null}
        timezone={timezone}
      />
      {exit && !mine && state !== 'MISSED' && <Alert type={exit.reason === 'TAKE_PROFIT' ? 'success' : exit.reason === 'BREAKEVEN' ? 'warning' : 'error'} showIcon title={t(exit.reason === 'TAKE_PROFIT' ? 'fibo.e.doneTp' : exit.reason === 'BREAKEVEN' ? 'fibo.e.doneBe' : 'fibo.e.doneStop')} />}
      {!exit && !mine && tp1Time && <Alert type="success" showIcon title={t('fibo.e.halfDone')} />}

      <Card title={t('fibo.e.entriesTitle')}>
        {!fib ? (
          <Typography.Text type="secondary">{t('fibo.e.noSetup')}</Typography.Text>
        ) : (
          <>
            {!mine && o?.pending && !exit && <Alert type="info" showIcon title={t('fibo.e.pending')} style={{ marginBottom: 16 }} />}
            <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
              {rows.map((r, i) => (
                <Descriptions.Item key={r.label} label={r.label}>
                  {i === 3 && imb ? zoneText(imb) : i === 4 && ob ? zoneText(ob) : fmt(r.price)}
                  {reached(r)}
                </Descriptions.Item>
              ))}
              {exits.map((r) => (
                <Descriptions.Item key={r.label} label={r.label}>
                  <span style={{ color: r.color, fontWeight: 600 }}>{fmt(r.price)}</span>
                  {reached(r)}
                </Descriptions.Item>
              ))}
              <Descriptions.Item label={t('market.currentPrice')}>{fmt(o?.currentPrice ?? null)}</Descriptions.Item>
              {rr !== null && <Descriptions.Item label={t('fibo.e.rr')}>1 : {rr.toFixed(2)}</Descriptions.Item>}
            </Descriptions>
            <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0', fontSize: 12 }}>{t('fibo.e.planNote')}</Typography.Paragraph>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.fibo.when1', 'strat.e.fibo.when2', 'strat.e.fibo.when3']} />
        <RecentTrades strategy={FIBO_QM} />
      </div>
      <DeskResults strategy={FIBO_QM} />
    </Space>
  );
}

type PositionState = 'OPEN' | 'CLOSED' | 'MISSED' | 'PENDING' | 'NONE';

/** The one place that says where the Fibo QM position stands, whatever the chart shows. «Закрыть позицию» is always here. */
function FiboQmSignalCard(p: {
  state: PositionState;
  mine: TradeDTO | null;
  closed: TradeDTO | null;
  setup: FiboQmSetup | null;
  now: number | null;
  pnl: number | null;
  booked: number | null;
  half: boolean;
  /** The plan of the setup on screen (an open position shows its own numbers). */
  entry: number | null;
  stop: number | null;
  tp1: number | null;
  tp2: number | null;
  direction: 'BUY' | 'SELL' | null;
  progress: FiboQmProgress | null;
  exit: { reason: 'TAKE_PROFIT' | 'STOP_LOSS' | 'BREAKEVEN' } | null;
  enteredAt: number | null;
  timezone: string;
}) {
  const t = useT();
  const act = useStrategyActivation(FIBO_QM);
  const signed = (v: number) => `${v >= 0 ? '+' : ''}${priceText(v)}`;
  const nowText = p.now === null ? '—' : priceText(p.now);
  const reason = (r: 'TAKE_PROFIT' | 'STOP_LOSS' | 'BREAKEVEN') => t(r === 'TAKE_PROFIT' ? 'fibo.q.rTp' : r === 'BREAKEVEN' ? 'fibo.q.rBe' : 'fibo.q.rSl');
  let body: React.ReactNode;
  if (p.state === 'OPEN' && p.mine) {
    body = (
      <Alert
        type="info"
        showIcon
        title={t('fibo.q.entryAt', { price: priceText(p.mine.entryPrice), time: formatDateTime(p.mine.confirmationTime, p.timezone) })}
        description={t(p.half ? 'fibo.q.half' : 'fibo.q.full')}
      />
    );
  } else if (p.state === 'CLOSED' && p.closed) {
    const c = p.closed;
    const r = c.result === 'STOP_LOSS' ? 'STOP_LOSS' : c.result === 'MANUAL_CLOSE' ? null : p.exit?.reason ?? 'TAKE_PROFIT';
    body = (
      <Alert
        type={(c.pnlPoints ?? 0) >= 0 ? 'success' : 'error'}
        showIcon
        title={t('fibo.q.closedBy', { reason: r ? reason(r) : t('fibo.q.rMan'), pnl: signed(c.pnlPoints ?? 0) })}
      />
    );
  } else if (p.state === 'MISSED') {
    body = (
      <Space orientation="vertical" size={6} style={{ width: '100%' }}>
        <Alert
          type="warning"
          showIcon
          title={t('fibo.q.missed', { time: p.enteredAt ? formatDateTime(p.enteredAt, p.timezone) : '—', now: nowText })}
        />
        {p.exit && <Typography.Text type="secondary">{t('fibo.q.missedOver', { reason: reason(p.exit.reason) })}</Typography.Text>}
        {act.enabled === false && <Typography.Text type="secondary">{t('act.off.text')}</Typography.Text>}
      </Space>
    );
  } else if (p.state === 'PENDING' && p.setup) {
    body = <Typography.Text>{t('fibo.q.waiting', { price: priceText(p.setup.entries.main), now: nowText })}</Typography.Text>;
  } else {
    body = <Typography.Text type="secondary">{t('fibo.q.none')}</Typography.Text>;
  }

  const price = (v: number | null | undefined) => fmt(v ?? null);
  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>{t('signal.title')}</span>
        <Tag color={p.mine ? (p.mine.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
          {p.mine ? p.mine.direction : t('phase.WAITING')}
        </Tag>
      </div>
      {p.state !== 'OPEN' && <FiboQmReadiness progress={p.progress} />}
      <div style={{ marginBottom: 16 }}>{body}</div>
      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label={t('signal.potentialEntry')}>
          {price(p.entry)}
          {p.direction && p.entry !== null && <Tag color={p.direction === 'BUY' ? 'success' : 'error'} style={{ margin: '0 0 0 8px' }}>{p.direction === 'BUY' ? t('strat.e.buy') : t('strat.e.sell')}</Tag>}
        </Descriptions.Item>
        <Descriptions.Item label={t('signal.potentialStopLoss')}>{price(p.stop)}</Descriptions.Item>
        <Descriptions.Item label={t('signal.entryConfirmed')}>{price(p.mine?.entryPrice)}</Descriptions.Item>
        <Descriptions.Item label={t('signal.stopLossConfirmed')}>{price(p.mine?.stopLoss)}</Descriptions.Item>
        <Descriptions.Item label="TP1 · TP2">{price(p.tp1)} · {price(p.tp2)}</Descriptions.Item>
        {p.mine && (
          <>
            <Descriptions.Item label={t('market.currentPrice')}>{price(p.now)}</Descriptions.Item>
            <Descriptions.Item label={t('fibo.q.pnl')}>
              <span style={{ color: p.pnl !== null && p.pnl < 0 ? 'var(--neg)' : 'var(--pos)', fontWeight: 600 }}>{p.pnl === null ? '—' : signed(p.pnl)}</span>
              {p.booked !== null && p.pnl !== null && (
                <Typography.Text type="secondary" style={{ marginInlineStart: 8, fontSize: 12 }}>
                  {t('fibo.e.booked')}: {signed(p.booked)} · {t('fibo.e.rest')}: {signed(p.pnl - p.booked)}
                </Typography.Text>
              )}
            </Descriptions.Item>
          </>
        )}
      </Descriptions>
      <Space wrap style={{ marginTop: 16 }}>
        <ClosePositionButton strategy={FIBO_QM} />
      </Space>
    </Card>
  );
}
