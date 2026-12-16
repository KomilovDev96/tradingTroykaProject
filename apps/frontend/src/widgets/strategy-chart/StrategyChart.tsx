import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Card, Segmented, Spin, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { getJson } from '../../shared/api/httpClient';
import type { Candle, StrategyId } from '../../entities/strategy/model/types';
import { useTradesQuery } from '../../entities/trade/api/queries';
import { useChartPrefs } from '../../entities/chart/prefs';
import { TradeMarksSwitch } from '../trading-chart/TradeMarksSwitch';
import { markersFrom, tradeMarkers } from '../trading-chart/tradeMarkers';
import { useMarketStore } from '../../entities/market/model/store';
import { useT } from '../../shared/i18n';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

/** What `/api/candles` serves. */
export const TIMEFRAMES = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

interface Props {
  /** The timeframe the strategy calculates on — the default view. */
  native: Timeframe;
  /** Other timeframes on which the strategy also looks for its entry candle (the chart says so instead of «view only»). */
  alsoEnters?: Timeframe[];
  /** The live candles of the native timeframe, when the socket feeds them; otherwise they are fetched. */
  liveCandles?: Candle[];
  levels: ChartLevel[];
  title?: string;
  overlay?: ReactNode;
  /** A candle-anchored drawing: replaces the chart, and only on the native timeframe. */
  drawing?: ReactNode;
  /** The same kind of drawing for the other timeframes, built from the candles on screen (zones and lines only need their times). */
  drawingFor?: (candles: Candle[]) => ((projector: Projector) => ReactNode) | undefined;
  /** Prices the scale must keep in view on the other timeframes. */
  includeFor?: (candles: Candle[]) => number[];
  /** Show this strategy's trades (entry arrow, exit dot) on the pair on screen. */
  strategy?: StrategyId;
}

/** A strategy's chart with a timeframe switch. Switching changes the picture only, never the calculation. */
export function StrategyChart({ native, alsoEnters, liveCandles, levels, title, overlay, drawing, drawingFor, includeFor, strategy }: Props) {
  const t = useT();
  const [tf, setTf] = useState<Timeframe>(native);
  const symbol = useMarketStore((s) => s.symbol);
  const showTrades = useChartPrefs((s) => s.showTrades);
  const trades = useTradesQuery({ strategy, symbol, from: markersFrom() }, strategy !== undefined && showTrades);
  const markers = useMemo(() => (showTrades ? tradeMarkers(trades.data ?? []) : []), [trades.data, showTrades]);
  const live = tf === native && !!liveCandles;
  const fetched = useQuery({
    queryKey: ['candles', tf, symbol],
    queryFn: () => getJson<Candle[]>('/api/candles', { tf, symbol }),
    enabled: !live,
    refetchInterval: 10_000,
  });
  const candles = live ? liveCandles! : (fetched.data ?? []);

  return (
    <Card size="small" title={title ?? t('chart.title')} extra={<Typography.Text type="secondary">{tf}</Typography.Text>}>
      {strategy && <div style={{ marginBottom: 8 }}><TradeMarksSwitch /></div>}
      <div style={{ overflowX: 'auto', marginBottom: 8 }}>
        <Segmented<Timeframe> size="small" value={tf} onChange={setTf} options={TIMEFRAMES.map((value) => ({ value, label: value }))} />
      </div>
      {tf !== native && (alsoEnters?.includes(tf) ? <Alert type="info" showIcon style={{ marginBottom: 8 }} title={t('chart.alsoEnters', { tf, native })} /> : <Alert type="warning" showIcon style={{ marginBottom: 8 }} title={t('chart.otherTimeframe', { tf, native })} />)}
      {!live && fetched.isError && <Alert type="error" showIcon style={{ marginBottom: 8 }} title={t('chart.noCandles', { tf })} />}
      {drawing && tf === native ? (
        drawing
      ) : (
        <Spin spinning={!live && fetched.isLoading}>
          {/* Remounted per timeframe so the visible range starts fresh. */}
          <TradingChart key={tf} candles={candles} levels={levels} overlay={overlay} markers={markers} drawing={drawingFor?.(candles)} include={includeFor?.(candles)} focus={drawingFor && candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - 130), to: candles.length + 12 } : undefined} />
        </Spin>
      )}
    </Card>
  );
}
