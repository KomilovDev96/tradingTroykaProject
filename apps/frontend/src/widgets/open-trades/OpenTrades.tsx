import { useEffect, useState } from 'react';
import { Card, Empty, Grid, Table, Tag } from 'antd';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO } from '../../entities/trade/model/types';
import { AI_LONG, LONG_TERM, strategyNameKey, type StrategyId } from '../../entities/strategy/model/types';
import { useMarketStore } from '../../entities/market/model/store';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { useMeQuery } from '../../entities/session/api/session';
import { instrumentName, pointsText, priceText } from '../../shared/lib/instrument';
import { stackColumns } from '../../shared/lib/stackColumns';
import { OpenTradeCards } from './OpenTradeCards';
import { formatDuration, openPnl } from './openPnl';
import { TradeDetail } from '../trade-detail/TradeDetail';

/** Without `strategy` (trade journal): both strategies, with a column saying which. */
export function OpenTrades({ strategy }: { strategy?: StrategyId }) {
  const { data: trades = [] } = useOpenTradesQuery(strategy);
  const livePrice = useMarketStore((s) => s.output?.currentPrice ?? null);
  const shownSymbol = useMarketStore((s) => s.symbol);
  // The live price is known for the pair on screen only; a position on another pair shows no current price.
  const priceFor = (symbol: string) => (symbol === shownSymbol ? livePrice : null);
  const [now, setNow] = useState(() => Date.now());
  const t = useT();
  const [opened, setOpened] = useState<TradeDTO | null>(null);
  const screens = Grid.useBreakpoint();
  const isSuperAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const isPhone = !screens.sm;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Clients get readable blocks, one per trade; the super admin keeps the dense table.
  if (!isSuperAdmin) {
    return (
      <Card title={t('trades.open')}>
        <OpenTradeCards trades={trades} priceFor={priceFor} now={now} onOpen={setOpened} />
        <TradeDetail trade={opened} onClose={() => setOpened(null)} />
      </Card>
    );
  }

  return (
    <Card title={t('trades.open')}>
      <Table<TradeDTO>
        className="table-stack"
        scroll={isPhone ? undefined : { x: 'max-content' }}
        size="small"
        rowKey="id"
        dataSource={trades}
        pagination={false}
        onRow={(trade) => ({
          style: { cursor: 'pointer' },
          // The close button keeps its own meaning.
          onClick: (e) => {
            if (!(e.target as HTMLElement).closest('button,a')) setOpened(trade);
          },
        })}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><div>{t('trades.noOpen')}</div><div style={{ fontSize: 12 }}>{t('trades.noOpenHint')}</div></>} /> }}
        columns={stackColumns<TradeDTO>([
          { title: t('trades.colSymbol'), dataIndex: 'symbol', render: (s: string) => instrumentName(s) },
          ...(strategy ? [] : [{ title: t('trades.colStrategy'), dataIndex: 'strategy', render: (s: string) => t(strategyNameKey(s)) }]),
          { title: t('trades.colDirection'), dataIndex: 'direction', render: (d: string) => <Tag color={d === 'BUY' ? 'success' : 'error'}>{d}</Tag> },
          { title: t('trades.colEntry'), dataIndex: 'entryPrice', render: (v: number, trade: TradeDTO) => priceText(v, trade.symbol) },
          { title: 'Stop Loss', dataIndex: 'stopLoss', render: (v: number, trade: TradeDTO) => priceText(v, trade.symbol) },
          ...(strategy === LONG_TERM || strategy === AI_LONG ? [{ title: 'TP3', dataIndex: 'takeProfit3', render: (v: number | null, trade: TradeDTO) => (v === null ? '—' : priceText(v, trade.symbol)) }] : []),
          { title: t('trades.colCurrent'), render: (_: unknown, trade: TradeDTO) => { const p = priceFor(trade.symbol); return p !== null ? priceText(p, trade.symbol) : '—'; } },
          {
            title: t('signal.pnlPoints'),
            render: (_, trade) => {
              const { pnl, half } = openPnl(trade, priceFor(trade.symbol));
              if (pnl === null) return '—';
              return (
                <>
                  <span style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{pointsText(pnl, trade.symbol)}</span>
                  {half && <Tag color="success" style={{ marginInlineStart: 6 }}>TP1 · 50%</Tag>}
                </>
              );
            },
          },
          { title: t('trades.colDuration'), render: (_, trade) => formatDuration(now - trade.confirmationTime) },
          { title: '', key: 'close', render: (_: unknown, trade: TradeDTO) => <ClosePositionButton strategy={trade.strategy as StrategyId} symbol={trade.symbol} signalId={trade.signalId} size="small" /> },
        ])}
      />
      <TradeDetail trade={opened} onClose={() => setOpened(null)} />
    </Card>
  );
}
