import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Empty, Segmented, Select, Space, Tag, Typography } from 'antd';
import { CloseOutlined, PlusOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useInstrumentsQuery } from '../../entities/instrument/api/instruments';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { FIBO_QM, LONG_TERM, SCALPING, strategyNameKey, type Candle, type StrategyId } from '../../entities/strategy/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT, type TranslationKey } from '../../shared/i18n';
import { GOLD, pointsText, priceText } from '../../shared/lib/instrument';
import { PageTitle } from '../../shared/ui/PageTitle';
import { TradingChart, type ChartLevel } from '../../widgets/trading-chart/TradingChart';

const MAX = 8;
const STORAGE = 'bkx-signals.multi';
type CardState = { symbol: string; strategy: StrategyId };
type PairView = { symbol: string; output: { currentPrice: number; phase: string } | null; candles: Candle[] };

const STRATEGIES: StrategyId[] = [SCALPING, LONG_TERM, FIBO_QM];

function load(): CardState[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) ?? '[]') as CardState[];
    return Array.isArray(raw) ? raw.filter((c) => c && typeof c.symbol === 'string' && STRATEGIES.includes(c.strategy)).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function PairCard({ card, used, onChange, onRemove }: { card: CardState; used: Set<string>; onChange: (c: CardState) => void; onRemove: () => void }) {
  const t = useT();
  const instruments = (useInstrumentsQuery().data ?? []).filter((x) => x.enabled);
  const view = useQuery({
    queryKey: ['pair-view', card.symbol, card.strategy],
    queryFn: () => getJson<PairView>('/api/pair-view', { symbol: card.symbol, strategy: card.strategy }),
    refetchInterval: 4000,
  });
  const position = useOpenTradesQuery(card.strategy, card.symbol).data?.[0] ?? null;
  const price = view.data?.output?.currentPrice ?? view.data?.candles.at(-1)?.close ?? null;
  const pnl = position && price !== null ? (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price) : null;
  const levels: ChartLevel[] = position
    ? [
        { price: position.entryPrice, color: '#2f7bff', title: position.direction },
        { price: position.stopLoss, color: '#ff5252', title: 'SL' },
      ]
    : [];

  return (
    <Card
      size="small"
      title={
        <Space size={6} wrap>
          <Select
            size="small"
            value={card.symbol}
            onChange={(symbol) => onChange({ ...card, symbol })}
            style={{ minWidth: 120 }}
            options={instruments.map((x) => ({ value: x.id, label: x.name, disabled: !x.live || (used.has(x.id) && x.id !== card.symbol) }))}
          />
          <Typography.Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
            {price !== null ? priceText(price, card.symbol) : '—'}
          </Typography.Text>
        </Space>
      }
      extra={<Button size="small" type="text" icon={<CloseOutlined />} onClick={onRemove} aria-label={t('multi.remove')} />}
    >
      <Segmented<StrategyId>
        size="small"
        value={card.strategy}
        onChange={(strategy) => onChange({ ...card, strategy })}
        options={STRATEGIES.map((s) => ({ value: s, label: t(strategyNameKey(s)) }))}
        style={{ marginBottom: 8 }}
      />
      <div style={{ marginBottom: 6, minHeight: 24 }}>
        {position ? (
          <Space size={6}>
            <Tag color={position.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{position.direction}</Tag>
            {pnl !== null && <b style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{pointsText(pnl, card.symbol, true)}</b>}
          </Space>
        ) : (
          view.data?.output && <Tag style={{ margin: 0 }}>{t(`phase.${view.data.output.phase}` as TranslationKey)}</Tag>
        )}
      </div>
      {view.isError ? (
        <Alert type="error" showIcon title={t('error.NO_DATA')} />
      ) : (
        <TradingChart key={`${card.symbol}-${card.strategy}`} symbol={card.symbol} height={300} candles={view.data?.candles ?? []} levels={levels} />
      )}
    </Card>
  );
}

/** A wall of up to 8 charts: each shows its own pair and one of the strategies; a pair can be on the wall once. */
export function MultiChartPage() {
  const t = useT();
  const instruments = useInstrumentsQuery().data;
  const [cards, setCards] = useState<CardState[]>(() => {
    const saved = load();
    return saved.length > 0 ? saved : [{ symbol: GOLD, strategy: SCALPING }];
  });
  useEffect(() => localStorage.setItem(STORAGE, JSON.stringify(cards)), [cards]);

  const used = useMemo(() => new Set(cards.map((c) => c.symbol)), [cards]);
  const free = (instruments ?? []).filter((x) => x.enabled && x.live && !used.has(x.id));
  const add = () => free[0] && setCards([...cards, { symbol: free[0].id, strategy: SCALPING }]);

  return (
    <div className="page">
      <PageTitle>{t('nav.multi')}</PageTitle>
      <Typography.Paragraph type="secondary">{t('multi.hint')}</Typography.Paragraph>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(440px, 1fr))', gap: 16 }}>
        {cards.map((c, i) => (
          <PairCard
            key={c.symbol}
            card={c}
            used={used}
            onChange={(next) => setCards(cards.map((x, j) => (j === i ? next : x)))}
            onRemove={() => setCards(cards.filter((_, j) => j !== i))}
          />
        ))}
      </div>
      {cards.length === 0 && <Empty description={t('multi.empty')} />}
      <Space style={{ marginTop: 16 }} wrap>
        <Button type="primary" icon={<PlusOutlined />} disabled={cards.length >= MAX || free.length === 0} onClick={add}>
          {t('multi.add')} ({cards.length}/{MAX})
        </Button>
        {free.length === 0 && cards.length < MAX && <Typography.Text type="secondary">{t('multi.noFree')}</Typography.Text>}
      </Space>
    </div>
  );
}
