import { Skeleton, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useMarketStore } from '../../entities/market/model/store';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { telegramTap } from '../../shared/telegram/miniApp';
import type { MarketInfo } from '../../widgets/market-closed/MarketStatus';

interface WatchItem {
  symbol: string;
  name: string;
  decimals: number;
  price: number | null;
  changePct: number | null;
  spark: number[];
  market: MarketInfo;
}

function Spark({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return <span className="mh-spark" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(22 - ((v - min) / span) * 20).toFixed(1)}`).join(' ');
  return (
    <svg className="mh-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden>
      <polyline points={points} fill="none" stroke={up ? 'var(--pos)' : 'var(--neg)'} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The Mini App home: a greeting, how many positions are open, and the market list (tap a pair to open its strategies). */
export function MiniHome() {
  const t = useT();
  const navigate = useNavigate();
  const me = useMeQuery().data;
  const setSymbol = useMarketStore((s) => s.setSymbol);
  const open = useOpenTradesQuery().data?.length ?? 0;
  const list = useQuery({ queryKey: ['watchlist'], queryFn: () => getJson<{ items: WatchItem[] }>('/api/watchlist'), refetchInterval: 10_000 });

  return (
    <div className="mh">
      <div className="mh-hello">
        <Typography.Text type="secondary">{t('mini.hello')}</Typography.Text>
        <h1 className="mh-hello__name">{me?.name ?? ''}</h1>
      </div>

      <button type="button" className="mh-card" onClick={() => navigate('/trades')}>
        <span className="mh-card__label">{t('mini.openTrades')}</span>
        <span className="mh-card__value">{open}</span>
        <span className="mh-card__go">→</span>
      </button>

      <h2 className="mh-title">{t('mini.markets')}</h2>
      {list.isLoading ? (
        <Skeleton active />
      ) : (
        <ul className="mh-list">
          {(list.data?.items ?? []).map((x) => {
            const up = (x.changePct ?? 0) >= 0;
            return (
              <li key={x.symbol}>
                <button
                  type="button"
                  className="mh-row"
                  onClick={() => {
                    telegramTap();
                    setSymbol(x.symbol);
                    navigate('/strategies');
                  }}
                >
                  <span className="mh-badge">{x.name.replace('/USD', '').replace('/', '').slice(0, 3)}</span>
                  <span className="mh-row__name">
                    <b>{x.name}</b>
                    <small className={x.market.open ? 'mh-open' : 'mh-closed'}>{x.market.open ? t('multi.market.open') : t('multi.market.closed')}</small>
                  </span>
                  <Spark values={x.spark} up={up} />
                  <span className="mh-row__price">
                    <b>{x.price !== null ? x.price.toFixed(x.decimals) : '—'}</b>
                    <small className={up ? 'mh-up' : 'mh-down'}>{x.changePct !== null ? `${up ? '+' : ''}${x.changePct.toFixed(2)}%` : ''}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
