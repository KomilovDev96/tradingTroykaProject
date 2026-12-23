import { useMemo, useState } from 'react';
import { Button, Empty, Skeleton } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useMarketStore } from '../../entities/market/model/store';
import { useTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO, TradeFilters } from '../../entities/trade/model/types';
import { isFiboQm, strategyHex, strategyNameKey } from '../../entities/strategy/model/types';
import { exportTradesCsv } from '../../features/export-trades/model/useExportTrades';
import { useT } from '../../shared/i18n';
import { outcomeKey } from '../../entities/trade/model/outcome';
import { TradeDetail } from '../trade-detail/TradeDetail';
import { formatTime } from '../../shared/lib/time';
import { instrumentName, priceText, toPoints } from '../../shared/lib/instrument';

const PAGE = 20;
type Filter = 'all' | 'win' | 'loss';

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;
/** P&L of one trade in the points of its own pair. */
const pts = (x: TradeDTO) => toPoints(x.pnlPoints ?? 0, x.symbol);
const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero');

function TradeCard({ trade, onOpen }: { trade: TradeDTO; onOpen: () => void }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const pnl = pts(trade);
  const buy = trade.direction === 'BUY';
  const minutes = trade.exitTime !== null ? Math.max(1, Math.round((trade.exitTime - trade.confirmationTime) / 60_000)) : null;
  const held =
    minutes === null
      ? null
      : minutes < 60
        ? t('feed.durMin', { n: minutes })
        : minutes < 24 * 60
          ? t('feed.durHour', { h: Math.floor(minutes / 60), m: minutes % 60 })
          : t('feed.durDay', { d: Math.floor(minutes / 1440), h: Math.floor((minutes % 1440) / 60) });
  return (
    <article
      className={`feed-card feed-card--open feed-card--${tone(pnl)}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
    >
      <header className="feed-card__head">
        <span className={`feed-dir feed-dir--${buy ? 'buy' : 'sell'}`}>
          {buy ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
          {t(buy ? 'feed.buy' : 'feed.sell')}
        </span>
        <span className="feed-card__strategy" style={{ color: strategyHex(trade.strategy) }}>
          {t(strategyNameKey(trade.strategy))} · {instrumentName(trade.symbol)}
        </span>
      </header>
      <div className="feed-card__result">
        <div className={`feed-pnl feed-pnl--${tone(pnl)} display-font`}>
          {signed(pnl)}
          <span className="feed-pnl__unit">{t('stats.pt')}</span>
        </div>
        <div className="feed-card__outcome">
          <span className={`feed-pill feed-pill--${tone(pnl)}`}>{t(outcomeKey(trade))}</span>
          {isFiboQm(trade.strategy) && trade.targetsHit >= 1 && <span className="feed-card__note">{t('feed.res.half')}</span>}
        </div>
      </div>
      <dl className="feed-prices">
        <div>
          <dt>{t('feed.entry')}</dt>
          <dd>{priceText(trade.entryPrice, trade.symbol)}</dd>
        </div>
        <span className="feed-prices__arrow" aria-hidden="true">
          →
        </span>
        <div>
          <dt>{t('feed.exit')}</dt>
          <dd>{trade.exitPrice !== null ? priceText(trade.exitPrice, trade.symbol) : '—'}</dd>
        </div>
        <div className="feed-prices__stop">
          <dt>{t('feed.stop')}</dt>
          <dd>{priceText(trade.initialStopLoss ?? trade.stopLoss, trade.symbol)}</dd>
        </div>
      </dl>
      <footer className="feed-card__foot">
        <span>
          {formatTime(trade.confirmationTime, timezone, 'DD.MM HH:mm')} → {formatTime(trade.exitTime, timezone, 'DD.MM HH:mm')}
        </span>
        {held && <span>{t('feed.held')}: {held}</span>}
      </footer>
    </article>
  );
}

/** All closed trades of the period as readable cards, grouped by day, with a one-line summary on top. */
export function TradeFeed({ filters, title }: { filters: TradeFilters; title: string }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const query = useTradesQuery(filters);
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [opened, setOpened] = useState<TradeDTO | null>(null);

  const trades = useMemo(() => [...(query.data ?? [])].filter((x) => x.exitTime !== null).sort((a, b) => (b.exitTime ?? 0) - (a.exitTime ?? 0)), [query.data]);
  const wins = trades.filter((x) => (x.pnlPoints ?? 0) > 0).length;
  const losses = trades.filter((x) => (x.pnlPoints ?? 0) < 0).length;
  const net = trades.reduce((sum, x) => sum + pts(x), 0);
  // Points of different pairs do not add up, so a mixed list shows counts only.
  const onePair = new Set(trades.map((x) => x.symbol)).size <= 1;
  const visible = trades.filter((x) => (filter === 'all' ? true : filter === 'win' ? (x.pnlPoints ?? 0) > 0 : (x.pnlPoints ?? 0) < 0));
  const page = visible.slice(0, shown);

  const dayLabel = (ms: number) => {
    const day = dayjs(ms).tz(timezone);
    const today = dayjs().tz(timezone);
    if (day.isSame(today, 'day')) return t('feed.today');
    if (day.isSame(today.subtract(1, 'day'), 'day')) return t('feed.yesterday');
    return day.format('DD.MM.YYYY');
  };
  const groups: { key: string; label: string; items: TradeDTO[] }[] = [];
  for (const trade of page) {
    const key = formatTime(trade.exitTime, timezone, 'YYYY-MM-DD');
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(trade);
    else groups.push({ key, label: dayLabel(trade.exitTime ?? 0), items: [trade] });
  }

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: `${t('feed.filterAll')} · ${trades.length}` },
    { id: 'win', label: `${t('feed.filterWin')} · ${wins}` },
    { id: 'loss', label: `${t('feed.filterLoss')} · ${losses}` },
  ];

  return (
    <section className="feed" aria-labelledby="feed-title">
      <div className="feed-top">
        <h2 id="feed-title" className="home-heading" style={{ margin: 0 }}>
          {title}
        </h2>
        <Button size="small" icon={<DownloadOutlined />} onClick={() => exportTradesCsv(filters)}>
          {t('trades.exportCsv')}
        </Button>
      </div>

      {query.isLoading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : trades.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><div>{t('trades.noData')}</div><div style={{ fontSize: 12 }}>{t('trades.noDataHint')}</div></>} />
      ) : (
        <>
          <div className="feed-summary">
            <div className="feed-summary__text">
              {onePair && (
                <span className={`feed-summary__net feed-pnl--${tone(net)} display-font`}>
                  {signed(net)} <small>{t('stats.pt')}</small>
                </span>
              )}
              <span>{t('feed.summary', { n: trades.length, win: wins, loss: losses })}</span>
            </div>
            <div className="chip-row" role="group" aria-label={t('trades.colResult')}>
              {chips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`chip${filter === c.id ? ' chip--on' : ''}`}
                  onClick={() => {
                    setFilter(c.id);
                    setShown(PAGE);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <p className="feed-legend">{t('feed.legend')}</p>

          {groups.map((g) => {
            const dayNet = g.items.reduce((sum, x) => sum + pts(x), 0);
            return (
              <div key={g.key} className="feed-day">
                <h3 className="feed-day__head">
                  <span>{g.label}</span>
                  <span className="feed-day__meta">
                    {t('feed.dayCount', { n: g.items.length })}
                    {onePair && (
                      <>
                        {' · '}
                        <b className={`feed-pnl--${tone(dayNet)}`}>
                          {signed(dayNet)} {t('stats.pt')}
                        </b>
                      </>
                    )}
                  </span>
                </h3>
                <div className="feed-grid">
                  {g.items.map((x) => (
                    <TradeCard key={x.id} trade={x} onOpen={() => setOpened(x)} />
                  ))}
                </div>
              </div>
            );
          })}

          {visible.length > shown && (
            <div className="feed-more">
              <Button size="large" onClick={() => setShown(shown + PAGE)}>
                {t('feed.more', { n: visible.length - shown })}
              </Button>
            </div>
          )}
        </>
      )}
      <TradeDetail trade={opened} onClose={() => setOpened(null)} />
    </section>
  );
}
