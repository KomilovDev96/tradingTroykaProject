import { useState } from 'react';
import { Alert, Button, Descriptions, Drawer, Grid, Skeleton, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useMarketStore } from '../../entities/market/model/store';
import { strategyNameKey, type Candle } from '../../entities/strategy/model/types';
import { outcomeKey } from '../../entities/trade/model/outcome';
import type { TradeDTO } from '../../entities/trade/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { instrumentName, pointsText, priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { TradingChart, type ChartLevel, type ChartMarker } from '../trading-chart/TradingChart';
import { EntryReasons } from './EntryReasons';

const GREEN = '#26a69a';
const RED = '#ef5350';
const BLUE = '#5b9bff';

const TIMEFRAME: Record<number, string> = { 300: 'M5', 900: 'M15', 1800: 'M30', 3600: 'H1', 14400: 'H4', 86400: 'D1' };

/** The candles around one trade, with its entry, exit, stop and targets. */
function TradeChart({ trade }: { trade: TradeDTO }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const query = useQuery({
    queryKey: ['trade-chart', trade.id, trade.exitTime],
    queryFn: () => getJson<{ granularity: number; candles: Candle[] }>(`/api/trades/${trade.id}/chart`),
    staleTime: 60_000,
  });

  if (query.isLoading) return <Skeleton active paragraph={{ rows: 7 }} />;
  if (!query.data) return <Alert type="warning" showIcon title={t('td.noChart')} action={<Button size="small" onClick={() => query.refetch()}>{t('td.retry')}</Button>} />;

  const buy = trade.direction === 'BUY';
  const pnl = trade.pnlPoints ?? 0;
  const stop = trade.initialStopLoss ?? trade.stopLoss;
  const targets = [trade.takeProfit1, trade.takeProfit2].filter((x): x is number => x !== null);
  const levels: ChartLevel[] = [
    { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
    { price: trade.exitPrice, color: pnl >= 0 ? GREEN : RED, title: t('feed.exit'), lineStyle: 0 },
    { price: stop, color: RED, title: t('feed.stop') },
    ...targets.map((price, i) => ({ price, color: GREEN, title: `TP${i + 1}` })),
  ];
  const markers: ChartMarker[] = [
    { time: trade.confirmationTime, position: buy ? 'belowBar' : 'aboveBar', shape: buy ? 'arrowUp' : 'arrowDown', color: BLUE, text: `${t('feed.entry')} ${formatDateTime(trade.confirmationTime, timezone).slice(-8)}` },
  ];
  if (trade.exitTime !== null) {
    markers.push({ time: trade.exitTime, position: buy ? 'aboveBar' : 'belowBar', shape: 'circle', color: pnl >= 0 ? GREEN : RED, text: `${t('feed.exit')} ${formatDateTime(trade.exitTime, timezone).slice(-8)}` });
  }
  const { candles, granularity } = query.data;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <Tag style={{ alignSelf: 'flex-start', margin: '0 0 8px' }}>{TIMEFRAME[granularity] ?? ''}</Tag>
      <TradingChart
        symbol={trade.symbol}
        candles={candles}
        levels={levels}
        markers={markers}
        height={340}
        include={[trade.entryPrice, stop, ...(trade.exitPrice !== null ? [trade.exitPrice] : [])]}
        drawing={() => null}
        focus={{ key: 1, from: -1, to: candles.length + 2 }}
      />
    </div>
  );
}

function Details({ trade }: { trade: TradeDTO }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const price = (v: number | null) => (v === null ? '—' : priceText(v, trade.symbol));
  const time = (v: number | null) => (v === null ? '—' : formatDateTime(v, timezone));
  const minutes = trade.exitTime !== null ? Math.max(1, Math.round((trade.exitTime - trade.confirmationTime) / 60_000)) : null;
  const held =
    minutes === null
      ? '—'
      : minutes < 60
        ? t('feed.durMin', { n: minutes })
        : minutes < 24 * 60
          ? t('feed.durHour', { h: Math.floor(minutes / 60), m: minutes % 60 })
          : t('feed.durDay', { d: Math.floor(minutes / 1440), h: Math.floor((minutes % 1440) / 60) });
  const initialStop = trade.initialStopLoss ?? trade.stopLoss;
  const rows: [string, React.ReactNode][] = [
    [t('td.entryTime'), time(trade.confirmationTime)],
    [t('td.entryPrice'), price(trade.entryPrice)],
    [t('td.exitTime'), time(trade.exitTime)],
    [t('td.exitPrice'), price(trade.exitPrice)],
    [t('feed.held'), held],
    // Scalping trails its stop and does not keep the first one: then only the last stop is known.
    [t(trade.initialStopLoss === null ? 'feed.stop' : 'td.stopStart'), price(initialStop)],
    ...(trade.stopLoss !== initialStop ? [[t('td.stopEnd'), price(trade.stopLoss)] as [string, React.ReactNode]] : []),
    ...(trade.takeProfit1 !== null ? [['TP1', price(trade.takeProfit1)] as [string, React.ReactNode]] : []),
    ...(trade.takeProfit2 !== null && trade.takeProfit2 !== trade.takeProfit1 ? [['TP2', price(trade.takeProfit2)] as [string, React.ReactNode]] : []),
    [t('td.signalFrom'), time(trade.movementStartTime)],
  ];
  return (
    <Descriptions column={1} size="small" bordered>
      {rows.map(([label, value]) => (
        <Descriptions.Item key={label} label={label}>
          {value}
        </Descriptions.Item>
      ))}
    </Descriptions>
  );
}

/** Side panel with everything about one trade; `trade` null = closed. */
export function TradeDetail({ trade, onClose }: { trade: TradeDTO | null; onClose: () => void }) {
  const t = useT();
  const isPhone = !Grid.useBreakpoint().sm;
  // The chart is created once the panel has its final width.
  const [ready, setReady] = useState(false);
  const pnl = trade?.pnlPoints ?? null;

  return (
    <Drawer
      open={trade !== null}
      placement="right"
      size={isPhone ? '100%' : 720}
      title={trade ? `${instrumentName(trade.symbol)} · ${t(strategyNameKey(trade.strategy))}` : ''}
      onClose={onClose}
      afterOpenChange={setReady}
      destroyOnHidden
    >
      {trade && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Tag color={trade.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0, fontSize: 15, padding: '2px 12px' }}>
              {t(trade.direction === 'BUY' ? 'feed.buy' : 'feed.sell')}
            </Tag>
            {pnl !== null && (
              <b className="display-font" style={{ fontSize: 28, color: pnl > 0 ? 'var(--pos)' : pnl < 0 ? 'var(--neg)' : undefined }}>
                {pointsText(pnl, trade.symbol, true)} <small style={{ fontSize: 14 }}>{t('stats.pt')}</small>
              </b>
            )}
            <Tag style={{ margin: 0 }}>{t(outcomeKey(trade))}</Tag>
          </div>
          {ready ? <TradeChart trade={trade} /> : <Skeleton active paragraph={{ rows: 7 }} />}
          {ready && <EntryReasons key={trade.id} trade={trade} />}
          <Details trade={trade} />
        </div>
      )}
    </Drawer>
  );
}
