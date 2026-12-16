import { useState } from 'react';
import { Button, Empty, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { fiboQmPnl } from '@troyka/strategy-engine';
import { Link } from 'react-router-dom';
import { useOpenTradesQuery, useTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO } from '../../entities/trade/model/types';
import { FIBO_QM, strategyNameKey, type StrategyId } from '../../entities/strategy/model/types';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { TradeDetail } from '../../widgets/trade-detail/TradeDetail';
import { instrumentName, pointsText, priceText } from '../../shared/lib/instrument';
import { formatTime } from '../../shared/lib/time';
import { useMarketStore } from '../../entities/market/model/store';

const STEP = 15;

function OpenCard({ trade, price, onOpen }: { trade: TradeDTO; price: number | null; onOpen: () => void }) {
  const t = useT();
  const half = trade.strategy === FIBO_QM && trade.targetsHit >= 1 && trade.takeProfit1 !== null;
  const pnl =
    price === null
      ? null
      : half
        ? fiboQmPnl({ direction: trade.direction, entryPrice: trade.entryPrice, takeProfit1: trade.takeProfit1!, targetsHit: 1 }, price)
        : trade.direction === 'BUY' ? price - trade.entryPrice : trade.entryPrice - price;
  return (
    <li className="mt-open" style={{ cursor: 'pointer' }} onClick={(e) => { if (!(e.target as HTMLElement).closest('button,a')) onOpen(); }}>
      <div className="mt-open__top">
        <Tag color={trade.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{trade.direction}</Tag>
        <b>{instrumentName(trade.symbol)}</b>
        <span className="mt-open__strategy">{t(strategyNameKey(trade.strategy))}</span>
      </div>
      <div className="mt-open__pnl" style={{ color: pnl === null ? undefined : pnl >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
        {pnl === null ? '—' : pointsText(pnl, trade.symbol, true)}
        <small> {t('stats.pt')}</small>
        {half && <Tag color="success" style={{ marginInlineStart: 8 }}>TP1 · 50%</Tag>}
      </div>
      <div className="mt-open__grid">
        <span><small>{t('mini.entry')}</small>{priceText(trade.entryPrice, trade.symbol)}</span>
        <span><small>{t('trades.colCurrent')}</small>{price !== null ? priceText(price, trade.symbol) : '—'}</span>
        <span><small>Stop Loss</small>{priceText(trade.stopLoss, trade.symbol)}</span>
      </div>
      <ClosePositionButton strategy={trade.strategy as StrategyId} symbol={trade.symbol} block />
    </li>
  );
}

/** The Mini App's trades: open positions as cards with live result, then a short history (more on demand). */
export function MiniTrades() {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const open = useOpenTradesQuery().data ?? [];
  // Live prices of every running pair (the same list the home screen shows).
  const prices = useQuery({ queryKey: ['watchlist'], queryFn: () => getJson<{ items: { symbol: string; price: number | null }[] }>('/api/watchlist'), refetchInterval: 10_000 });
  const priceOf = (symbol: string) => prices.data?.items.find((x) => x.symbol === symbol)?.price ?? null;
  const closed = useTradesQuery({ closedOnly: true }).data ?? [];
  const [shown, setShown] = useState(STEP);
  const [opened, setOpened] = useState<TradeDTO | null>(null);

  return (
    <div className="mt">
      <h1 className="mt-title">{t('nav.trades')}</h1>
      <Typography.Text type="secondary">{t('mini.trades.virtual')}</Typography.Text>

      <h2 className="mh-title">{t('trades.open')}</h2>
      {open.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><div>{t('trades.noOpen')}</div><small>{t('trades.noOpenHint')}</small></>}>
          <Link to="/strategies"><Button type="primary">{t('mini.cta.button')}</Button></Link>
        </Empty>
      ) : (
        <ul className="mt-list">
          {open.map((x) => (
            <OpenCard key={x.id} trade={x} price={priceOf(x.symbol)} onOpen={() => setOpened(x)} />
          ))}
        </ul>
      )}

      <h2 className="mh-title">{t('mini.trades.history')}</h2>
      {closed.length === 0 ? (
        <Typography.Text type="secondary">{t('mini.trades.empty')}</Typography.Text>
      ) : (
        <ul className="mt-list">
          {closed.slice(0, shown).map((x) => {
            const pnl = x.pnlPoints ?? 0;
            return (
              <li key={x.id} className="mt-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setOpened(x)} onKeyDown={(e) => e.key === 'Enter' && setOpened(x)}>
                <Tag color={x.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{x.direction}</Tag>
                <span className="mt-row__name">
                  <b>{instrumentName(x.symbol)}</b>
                  <small>{x.exitTime ? formatTime(x.exitTime, timezone, 'DD.MM HH:mm') : ''} · {t(strategyNameKey(x.strategy))}</small>
                </span>
                <b className="mt-row__pnl" style={{ color: pnl > 0 ? 'var(--pos)' : pnl < 0 ? 'var(--neg)' : undefined }}>{pointsText(pnl, x.symbol, true)}</b>
              </li>
            );
          })}
        </ul>
      )}
      {closed.length > shown && <Button block onClick={() => setShown(shown + STEP)}>{t('mini.trades.more')}</Button>}
      <TradeDetail trade={opened} onClose={() => setOpened(null)} />
      <Link to="/analytics" className="mt-more">{t('mini.trades.all')} →</Link>
    </div>
  );
}
