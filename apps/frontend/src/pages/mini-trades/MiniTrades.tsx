import { useEffect, useState } from 'react';
import { Button, Empty, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useOpenTradesQuery, useTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO } from '../../entities/trade/model/types';
import { strategyNameKey } from '../../entities/strategy/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { OpenTradeCards } from '../../widgets/open-trades/OpenTradeCards';
import { TradeDetail } from '../../widgets/trade-detail/TradeDetail';
import { instrumentName, pointsText } from '../../shared/lib/instrument';
import { formatTime } from '../../shared/lib/time';
import { useMarketStore } from '../../entities/market/model/store';

const STEP = 15;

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
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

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
        <OpenTradeCards trades={open} priceFor={priceOf} now={now} onOpen={setOpened} />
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
                <Tag color={x.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{t(x.direction === 'BUY' ? 'feed.buy' : 'feed.sell')}</Tag>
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
