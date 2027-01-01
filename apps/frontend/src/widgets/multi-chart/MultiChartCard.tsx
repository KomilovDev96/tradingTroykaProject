import { useMemo } from 'react';
import { Alert, Button, Segmented, Select, Space, Spin, Tag, Typography } from 'antd';
import { CloseOutlined, HolderOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useInstrumentsQuery } from '../../entities/instrument/api/instruments';
import { useOpenTradesQuery, useTradesQuery } from '../../entities/trade/api/queries';
import { FIBO_QM, LONG_TERM, SCALPING, SR_ZONE, TREND_FIBO, KUNLIK_BIAS, SNR_KVAZIMODO, BIAS_SNR, MONTH_MID, BANK_SWEEP, TR_FIBO, ZONA_TROYKA, HOURLY_TROIKA, ZONA_SHAM, strategyNameKey, type Candle, type StrategyId } from '../../entities/strategy/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT, type TranslationKey } from '../../shared/i18n';
import { pointsText, priceText } from '../../shared/lib/instrument';
import { useChartPrefs } from '../../entities/chart/prefs';
import { TradeMarksSwitch } from '../trading-chart/TradeMarksSwitch';
import { MarketStatus, type MarketInfo } from '../market-closed/MarketStatus';
import { markersFrom, tradeMarkers } from '../trading-chart/tradeMarkers';
import { TradingChart, type ChartLevel } from '../trading-chart/TradingChart';

/** Dropdowns open inside the wall, so they stay visible in full screen (only that subtree is shown then). */
const popupHost = (node: HTMLElement) => (node.closest('.mc-root') as HTMLElement | null) ?? document.body;

export const TIMEFRAMES = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'] as const;
export type Tf = (typeof TIMEFRAMES)[number];
export type Size = 's' | 'm' | 'l';
export type WatchStrategy = StrategyId | 'NONE';

export interface ChartCardState {
  id: string;
  symbol: string;
  tf: Tf;
  size: Size;
  strategy: WatchStrategy;
}

export const STRATEGY_OPTIONS: StrategyId[] = [SCALPING, LONG_TERM, FIBO_QM, 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5', SR_ZONE, ZONA_SHAM, TREND_FIBO, KUNLIK_BIAS, SNR_KVAZIMODO, BIAS_SNR, MONTH_MID, BANK_SWEEP, TR_FIBO, ZONA_TROYKA, HOURLY_TROIKA, 'BRAT_30', 'TROYKA_30', 'SNR_STRATEGY'];
export const SIZE_HEIGHT: Record<Size, number> = { s: 260, m: 340, l: 480 };
/** How many grid columns a card takes (the wall is a 4-column grid on wide screens). */
export const SIZE_SPAN: Record<Size, number> = { s: 1, m: 2, l: 4 };

type PairView = { output: { currentPrice: number; phase: string } | null; market: MarketInfo };

interface Props {
  card: ChartCardState;
  onChange: (card: ChartCardState) => void;
  onRemove: () => void;
  /** Drag-to-reorder: the grip in the header starts the drag. */
  onDragStart?: (event: React.DragEvent) => void;
  onDragEnd?: () => void;
}

/** One universal chart: any switched-on pair, any timeframe, optionally with a strategy's signals on top. */
export function MultiChartCard({ card, onChange, onRemove, onDragStart, onDragEnd }: Props) {
  const t = useT();
  const instruments = (useInstrumentsQuery().data ?? []).filter((x) => x.enabled);
  const strategy = card.strategy === 'NONE' ? null : card.strategy;

  const candlesQuery = useQuery({
    queryKey: ['candles', card.tf, card.symbol],
    queryFn: () => getJson<Candle[]>('/api/candles', { tf: card.tf, symbol: card.symbol }),
    refetchInterval: 8000,
  });
  const view = useQuery({
    queryKey: ['pair-view', card.symbol, strategy],
    queryFn: () => getJson<PairView>('/api/pair-view', { symbol: card.symbol, strategy: strategy ?? SCALPING }),
    refetchInterval: 4000,
  });
  const position = useOpenTradesQuery(strategy ?? SCALPING, card.symbol).data?.[0];
  const shownPosition = strategy ? position : undefined;

  const showTrades = useChartPrefs((s) => s.showTrades);
  const trades = useTradesQuery({ strategy: strategy ?? undefined, symbol: card.symbol, from: markersFrom() }, strategy !== null && showTrades);
  const markers = useMemo(() => (showTrades ? tradeMarkers(trades.data ?? []) : []), [trades.data, showTrades]);
  const candles = candlesQuery.data ?? [];
  const price = view.data?.output?.currentPrice ?? candles.at(-1)?.close ?? null;
  const pnl = shownPosition && price !== null ? (shownPosition.direction === 'BUY' ? price - shownPosition.entryPrice : shownPosition.entryPrice - price) : null;
  const levels: ChartLevel[] = shownPosition
    ? [
        { price: shownPosition.entryPrice, color: '#2f7bff', title: shownPosition.direction },
        { price: shownPosition.stopLoss, color: '#ff5252', title: 'SL' },
      ]
    : [];

  return (
    <div className="mc-card">
      <div className="mc-card__head">
        <span className="mc-card__grip" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} title={t('multi.drag')}>
          <HolderOutlined />
        </span>
        <Select
          size="small"
          value={card.symbol}
          onChange={(symbol) => onChange({ ...card, symbol })}
          className="mc-card__pair"
          popupMatchSelectWidth={false}
          getPopupContainer={popupHost}
          options={instruments.map((x) => ({ value: x.id, label: x.name, disabled: !x.live }))}
        />
        <b className="mc-card__price">{price !== null ? priceText(price, card.symbol) : '—'}</b>
        <span className="mc-card__spacer" />
        <Button size="small" type="text" icon={<CloseOutlined />} onClick={onRemove} aria-label={t('multi.remove')} />
      </div>

      <div className="mc-card__tools">
        <Select<Tf>
          size="small"
          value={card.tf}
          onChange={(tf) => onChange({ ...card, tf })}
          popupMatchSelectWidth={false}
          getPopupContainer={popupHost}
          options={TIMEFRAMES.map((x) => ({ value: x, label: x }))}
          style={{ width: 76 }}
        />
        <Select<WatchStrategy>
          size="small"
          value={card.strategy}
          onChange={(next) => onChange({ ...card, strategy: next })}
          popupMatchSelectWidth={false}
          getPopupContainer={popupHost}
          style={{ minWidth: 150 }}
          options={[
            { value: 'NONE', label: t('multi.strategy.none') },
            ...STRATEGY_OPTIONS.map((s) => ({ value: s, label: t(strategyNameKey(s)) })),
          ]}
        />
        <Segmented<Size>
          size="small"
          value={card.size}
          onChange={(size) => onChange({ ...card, size })}
          options={[
            { value: 's', label: 'S' },
            { value: 'm', label: 'M' },
            { value: 'l', label: 'L' },
          ]}
        />
        {shownPosition ? (
          <Space size={6}>
            <Tag color={shownPosition.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{shownPosition.direction}</Tag>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('mini.entry')} {priceText(shownPosition.entryPrice, card.symbol)} · SL {priceText(shownPosition.stopLoss, card.symbol)}
            </Typography.Text>
            {pnl !== null && <b style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{pointsText(pnl, card.symbol, true)}</b>}
          </Space>
        ) : (
          strategy &&
          view.data?.output && <Tag style={{ margin: 0 }}>{t(`phase.${view.data.output.phase}` as TranslationKey)}</Tag>
        )}
      </div>

      {strategy && <div className="mc-card__market"><TradeMarksSwitch /></div>}
      {view.data && <div className="mc-card__market"><MarketStatus market={view.data.market} /></div>}

      {candlesQuery.isError ? (
        <Alert type="error" showIcon title={t('chart.noCandles', { tf: card.tf })} />
      ) : (
        <Spin spinning={candlesQuery.isLoading}>
          <TradingChart key={`${card.symbol}-${card.tf}-${card.size}`} markers={markers} symbol={card.symbol} height={SIZE_HEIGHT[card.size]} candles={candles} levels={levels} />
        </Spin>
      )}
      <Typography.Text type="secondary" className="mc-card__foot">{card.tf}</Typography.Text>
    </div>
  );
}
