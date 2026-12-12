import { Alert, App, Button, Card, Col, Descriptions, Popconfirm, Row, Space, Statistic, Switch, Tag, Timeline, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useGoldOnly } from '../../widgets/pair-switch/PairSwitch';
import { useQueryClient } from '@tanstack/react-query';
import { useMarketStore } from '../../entities/market/model/store';
import { AI_LONG } from '../../entities/strategy/model/types';
import {
  useAiLongAnalyses,
  useAiLongAnalyzeNow,
  useAiLongCancelPlan,
  useAiLongPlans,
  useAiLongStatus,
  useAiLongToggle,
  type AiLongPlan,
  type PlanEvent,
} from '../../entities/ai-long/api/aiLong';
import type { AiAnalysis } from '../../entities/ai/api/ai';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import { MarketHeader } from '../../widgets/market-header/MarketHeader';
import { OpenTrades } from '../../widgets/open-trades/OpenTrades';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT, type TranslationKey } from '../../shared/i18n';
import { MarketClosedAlert } from '../../widgets/market-closed/MarketClosedAlert';
import { formatTime } from '../../shared/lib/time';
import { StrategyActivationBanner } from '../../widgets/strategy-activation/StrategyActivation';
import { ItemList } from '../../shared/ui/ItemList';

const fmt = (value: number | null | undefined) => (value === null || value === undefined ? '—' : value.toFixed(2));
const signed = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
const STATUS_COLOR = { PENDING: 'processing', OPEN: 'success', CLOSED: 'default', CANCELLED: 'warning', EXPIRED: 'warning' } as const;
const PAGE_SIZE = 5;

function PnlText({ value }: { value: number }) {
  return <Typography.Text type={value >= 0 ? 'success' : 'danger'}>{signed(value)}</Typography.Text>;
}

function Timeline_({ events }: { events: PlanEvent[] }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  return (
    <Timeline
      items={events.map((e) => ({
        color: e.kind === 'EXIT' ? 'red' : e.kind === 'TP' || e.kind === 'FILLED' ? 'green' : e.kind === 'CANCELLED' ? 'orange' : 'blue',
        content: (
          <div>
            <Typography.Text type="secondary">{formatTime(e.time, timezone)} · {t(`aiLong.event.${e.kind}` as TranslationKey)}</Typography.Text>
            <div>{e.text}</div>
          </div>
        ),
      }))}
    />
  );
}

/** Thesis, risks, timeline and the post-mortem of one plan (current or historical). */
function PlanDetails({ plan }: { plan: AiLongPlan }) {
  const t = useT();
  return (
    <Space orientation="vertical" size={8} style={{ width: '100%' }}>
      {plan.thesis && (
        <div>
          <Typography.Text strong>{t('aiLong.thesis')}</Typography.Text>
          <Typography.Paragraph style={{ marginBottom: 0 }}>{plan.thesis}</Typography.Paragraph>
        </div>
      )}
      {plan.risks && (
        <div>
          <Typography.Text strong>{t('aiLong.risks')}</Typography.Text>
          <Typography.Paragraph style={{ marginBottom: 0 }}>{plan.risks}</Typography.Paragraph>
        </div>
      )}
      {plan.postmortem && <Alert type="info" showIcon title={t('aiLong.postmortem')} description={plan.postmortem} />}
      {plan.events.length > 0 && <Timeline_ events={plan.events} />}
    </Space>
  );
}

function PlanCard({ plan, price }: { plan: (AiLongPlan & { pnlPoints: number | null }) | null; price: number | null }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  if (!plan) return <Typography.Text type="secondary">{t('aiLong.noPlan')}</Typography.Text>;
  const hit = (n: number) => plan.targetsHit >= n;
  return (
    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
      <Space wrap>
        <Tag color={plan.direction === 'BUY' ? 'success' : 'error'} style={{ fontSize: 16, padding: '4px 12px' }}>{plan.direction}</Tag>
        <Tag color={STATUS_COLOR[plan.status]}>{t(`aiLong.status.${plan.status}` as TranslationKey)}</Tag>
        {plan.setup && <Tag>{plan.setup}</Tag>}
        {plan.confidence !== null && <Tag>{t('ai.confidence').replace('{n}', String(plan.confidence))}</Tag>}
      </Space>
      <Descriptions column={1} size="small">
        <Descriptions.Item label={plan.status === 'PENDING' ? t('aiLong.limitEntry') : t('ai.entry')}>{fmt(plan.filledPrice ?? plan.entry)}</Descriptions.Item>
        <Descriptions.Item label="Stop Loss">
          {fmt(plan.currentStop)} {plan.currentStop !== plan.stopLoss && <Typography.Text type="secondary">({t('ai.initialStop')} {fmt(plan.stopLoss)})</Typography.Text>}
        </Descriptions.Item>
        <Descriptions.Item label="TP1">{fmt(plan.takeProfit1)} {hit(1) && <Tag color="success">✓</Tag>}</Descriptions.Item>
        <Descriptions.Item label="TP2">{fmt(plan.takeProfit2)} {hit(2) && <Tag color="success">✓</Tag>}</Descriptions.Item>
        <Descriptions.Item label="TP3">{fmt(plan.takeProfit3)}</Descriptions.Item>
        {plan.invalidation !== null && <Descriptions.Item label={t('aiLong.invalidation')}>{fmt(plan.invalidation)}</Descriptions.Item>}
        {plan.status === 'PENDING' && <Descriptions.Item label={t('aiLong.validUntil')}>{formatTime(plan.expiresAt, timezone)}</Descriptions.Item>}
        {plan.holding && <Descriptions.Item label={t('aiLong.holding')}>{plan.holding}</Descriptions.Item>}
        {plan.status === 'OPEN' && (
          <>
            <Descriptions.Item label={t('ai.price')}>{fmt(price)}</Descriptions.Item>
            <Descriptions.Item label="PnL">{plan.pnlPoints === null ? '—' : <PnlText value={plan.pnlPoints} />}</Descriptions.Item>
          </>
        )}
      </Descriptions>
      <PlanDetails plan={plan} />
    </Space>
  );
}

function PlansHistory() {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const [page, setPage] = useState(1);
  const { data, isFetching } = useAiLongPlans(page, PAGE_SIZE);
  return (
    <Card title={t('aiLong.plansHistory')}>
      <ItemList
        loading={isFetching && !data}
        items={data?.items ?? []}
        rowKey={(plan) => plan.id}
        emptyText={t('aiLong.noPlans')}
        renderItem={(plan) => (
          <>
            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <Space wrap>
                <Tag color={plan.direction === 'BUY' ? 'success' : 'error'}>{plan.direction}</Tag>
                <Tag color={STATUS_COLOR[plan.status]}>{t(`aiLong.status.${plan.status}` as TranslationKey)}</Tag>
                {plan.outcome && <Tag>{t(`aiLong.outcome.${plan.outcome}` as TranslationKey)}</Tag>}
                {plan.pnlPoints !== null && <PnlText value={plan.pnlPoints} />}
                <Typography.Text type="secondary">{formatTime(plan.createdAt, timezone)}</Typography.Text>
                <Typography.Text type="secondary">
                  {fmt(plan.entry)} → SL {fmt(plan.stopLoss)} → TP {fmt(plan.takeProfit1)} / {fmt(plan.takeProfit2)} / {fmt(plan.takeProfit3)}
                </Typography.Text>
              </Space>
              <PlanDetails plan={plan} />
            </Space>
          </>
        )}
        pagination={{ current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0, hideOnSinglePage: true, onChange: setPage, showTotal: (n) => `${t('ai.total')}: ${n}` }}
      />
    </Card>
  );
}

function AnalysisRow({ item }: { item: AiAnalysis }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const isPostmortem = item.setup === 'postmortem';
  return (
    <Space orientation="vertical" size={6} style={{ width: '100%' }}>
      <Space wrap>
        {isPostmortem ? <Tag color="blue">{t('aiLong.postmortemTag')}</Tag> : <Tag color={item.decision === 'BUY' ? 'success' : item.decision === 'SELL' ? 'error' : 'default'}>{item.decision === 'SKIP' ? t('aiLong.wait') : item.decision}</Tag>}
        {!isPostmortem && item.setup && <Tag>{item.setup}</Tag>}
        {item.confidence !== null && <Tag>{t('ai.confidence').replace('{n}', String(item.confidence))}</Tag>}
        <Typography.Text type="secondary">{formatTime(item.time, timezone)}</Typography.Text>
        <Typography.Text type="secondary">
          {item.inputTokens.toLocaleString('ru-RU')} + {item.outputTokens.toLocaleString('ru-RU')} {t('ai.tokens')}
          {item.costUsd !== null ? ` · $${item.costUsd.toFixed(4)}` : ''}
        </Typography.Text>
      </Space>
      {item.analysis && <Typography.Paragraph style={{ marginBottom: 0 }}>{item.analysis}</Typography.Paragraph>}
      {item.rejected && <Alert type="warning" showIcon title={`${t('ai.notTraded')}: ${item.rejected}`} />}
    </Space>
  );
}

function AnalysesHistory({ latestId }: { latestId: string | null }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const { data, isFetching } = useAiLongAnalyses(page, 10);
  useEffect(() => {
    if (latestId) void queryClient.invalidateQueries({ queryKey: ['ai-long-analyses'] });
  }, [latestId, queryClient]);
  return (
    <Card title={t('aiLong.analysesHistory')}>
      <ItemList
        loading={isFetching && !data}
        items={data?.items ?? []}
        rowKey={(item) => item.id}
        emptyText={t('ai.noAnalysis')}
        renderItem={(item) => <AnalysisRow item={item} />}
        pagination={{ current: page, pageSize: 10, total: data?.total ?? 0, hideOnSinglePage: true, onChange: setPage, showTotal: (n) => `${t('ai.total')}: ${n}` }}
      />
    </Card>
  );
}

export function AiLongPage() {
  useGoldOnly();
  const t = useT();
  const { message } = App.useApp();
  const { data: status } = useAiLongStatus();
  const toggle = useAiLongToggle();
  const analyzeNow = useAiLongAnalyzeNow();
  const cancelPlan = useAiLongCancelPlan();
  const timezone = useMarketStore((s) => s.timezone);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!status) return null;
  const plan = status.plan;

  const fail = (err: unknown, fallback: TranslationKey) => message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t(fallback));
  const handleToggle = async (enabled: boolean) => {
    try {
      await toggle.mutateAsync(enabled);
    } catch (err) {
      fail(err, 'ai.toggleFailed');
    }
  };
  const handleAnalyze = async () => {
    try {
      await analyzeNow.mutateAsync();
    } catch (err) {
      fail(err, 'aiLong.analyzeFailed');
    }
  };

  const minutes = status.nextReviewAt ? Math.max(0, Math.ceil((status.nextReviewAt - now) / 60000)) : null;
  const stateText = !status.enabled
    ? t('aiLong.stateOff')
    : status.analyzing
      ? t('aiLong.stateAnalyzing')
      : t('aiLong.stateNext').replace('{h}', String(Math.floor((minutes ?? 0) / 60))).replace('{m}', String((minutes ?? 0) % 60));

  const levels: ChartLevel[] = plan && (plan.status === 'PENDING' || plan.status === 'OPEN')
    ? [
        { price: plan.filledPrice ?? plan.entry, color: '#5b9bff', title: plan.status === 'PENDING' ? t('aiLong.limitEntry') : t('chart.entry'), lineStyle: 0 },
        { price: plan.currentStop, color: '#ff5d6c', title: 'STOP LOSS', lineStyle: 0 },
        { price: plan.takeProfit1, color: '#00e676', title: 'TP1' },
        { price: plan.takeProfit2, color: '#00e676', title: 'TP2' },
        { price: plan.takeProfit3, color: '#00e676', title: 'TP3', lineStyle: 0 },
        { price: plan.invalidation, color: '#ff9f43', title: t('aiLong.invalidation') },
      ]
    : [];

  return (
    <Space orientation="vertical" size="large" className="page">
      <StrategyActivationBanner strategy="AI_LONG" />
      <Card
        title={
          <Space wrap>
            {t('aiLong.title')}
            <Tag>{status.model}</Tag>
          </Space>
        }
        extra={
          <Space>
            <Typography.Text>{status.enabled ? t('ai.on') : t('ai.off')}</Typography.Text>
            <Switch checked={status.enabled} loading={toggle.isPending} disabled={!status.configured} onChange={handleToggle} />
          </Space>
        }
      >
        <Space orientation="vertical" size={8} style={{ width: '100%' }}>
          {!status.configured && <Alert type="warning" showIcon title={t('aiLong.noKey')} />}
          <Typography.Text type="secondary">{t('aiLong.description')}</Typography.Text>
          <Typography.Text strong>{stateText}</Typography.Text>
          <MarketClosedAlert market={status.market} enabled={status.enabled} />
          {status.lastError && status.market.open && <Alert type="warning" showIcon title={status.lastError} />}
          {status.enabled && status.guard && <Alert type="info" showIcon title={status.guard.reason} />}
          <Space wrap>
            <Button onClick={handleAnalyze} loading={analyzeNow.isPending || status.analyzing} disabled={!status.enabled}>
              {t('aiLong.analyzeNow')}
            </Button>
            {plan?.status === 'PENDING' && (
              <Popconfirm title={t('aiLong.cancelConfirm')} onConfirm={() => cancelPlan.mutate()}>
                <Button danger loading={cancelPlan.isPending}>{t('aiLong.cancelPlan')}</Button>
              </Popconfirm>
            )}
          </Space>
          {status.last && !status.last.rejected && status.last.setup !== 'postmortem' && (
            <div>
              <Typography.Text type="secondary">{t('ai.lastAnalysis')} · {formatTime(status.last.time, timezone)}</Typography.Text>
              <Typography.Paragraph style={{ marginTop: 4, marginBottom: 0 }}>{status.last.analysis}</Typography.Paragraph>
            </div>
          )}
          {status.last?.rejected && <Alert type="warning" showIcon title={`${t('ai.notTraded')}: ${status.last.rejected}`} />}
          <Typography.Text type="secondary">{t('aiLong.settingsNote')}</Typography.Text>
        </Space>
      </Card>

      <BriefingCard />

      <MarketHeader />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <StrategyChart native="H4" levels={levels} />
        </Col>
        <Col xs={24} xl={10}>
          <Card title={t('aiLong.planTitle')}>
            <PlanCard plan={plan} price={status.price} />
          </Card>
        </Col>
      </Row>

      <OpenTrades strategy={AI_LONG} />

      <PlansHistory />

      <AnalysesHistory latestId={status.last?.id ?? null} />

      <Card title={t('ai.usage')}>
        <Row gutter={16}>
          <Col xs={12} md={6}><Statistic title={t('ai.requests')} value={status.usage.requests} /></Col>
          <Col xs={12} md={6}><Statistic title={t('ai.tokensIn')} value={status.usage.inputTokens} /></Col>
          <Col xs={12} md={6}><Statistic title={t('ai.tokensOut')} value={status.usage.outputTokens} /></Col>
          <Col xs={12} md={6}><Statistic title={t('ai.cost')} value={status.usage.priceKnown ? status.usage.costUsd : '—'} prefix={status.usage.priceKnown ? '$' : undefined} precision={4} /></Col>
        </Row>
      </Card>
    </Space>
  );
}
