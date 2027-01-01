import { useState } from 'react';
import { Button, Skeleton, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useMarketStore } from '../../entities/market/model/store';
import { useActivationQuery } from '../../entities/strategy/api/activation';
import { instrumentName, priceText } from '../../shared/lib/instrument';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { telegramTap } from '../../shared/telegram/miniApp';
import { ENOUGH } from '../../widgets/strategy-results/constants';
import { LeaderCards } from '../../widgets/depth/LeaderCards';
import { ResultsTape } from '../../widgets/live/ResultsTape';
import { MarketGlobe, SessionList, useCentres } from '../../widgets/depth/MarketGlobe';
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
  const centres = useCentres();
  const setSymbol = useMarketStore((s) => s.setSymbol);
  const trades = useOpenTradesQuery().data ?? [];
  const open = trades.length;
  const activation = useActivationQuery().data;
  const running = activation ? ['TROYKA', 'TROYKA_H1', 'FIBO_QM', 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5', 'SR_ZONE', 'ZONA_SHAM', 'TREND_FIBO', 'KUNLIK_BIAS', 'SNR_KVAZIMODO', 'BIAS_SNR', 'MONTH_MID', 'BANK_SWEEP', 'TR_FIBO', 'ZONA_TROYKA', 'HOURLY_TROIKA', 'BRAT_30', 'TROYKA_30', 'SNR_STRATEGY'].filter((id) => activation[id] === true).length : null;
  const [guideHidden, setGuideHidden] = useState(() => localStorage.getItem('bkx.mini.guide') === '1');
  const hideGuide = () => {
    localStorage.setItem('bkx.mini.guide', '1');
    setGuideHidden(true);
  };
  const list = useQuery({ queryKey: ['watchlist'], queryFn: () => getJson<{ items: WatchItem[] }>('/api/watchlist'), refetchInterval: 10_000 });

  return (
    <div className="mh">
      <div className="mh-hello">
        <Typography.Text type="secondary">{t('mini.hello')}</Typography.Text>
        <h1 className="mh-hello__name">{me?.name ?? ''}</h1>
      </div>

      {running === 0 ? (
        <div className="mh-cta">
          <b>{t('mini.cta.title')}</b>
          <span>{t('mini.cta.text')}</span>
          <Button type="primary" size="large" block onClick={() => navigate('/strategies')}>
            {t('mini.cta.button')}
          </Button>
        </div>
      ) : (
        <button type="button" className="mh-card" onClick={() => navigate('/trades')}>
          <span className="mh-card__label">
            {t('mini.openTrades')}
            {running !== null && <small>{t('mini.running', { n: running })}</small>}
          </span>
          <span className="mh-card__value">{open}</span>
          <span className="mh-card__go">→</span>
        </button>
      )}

      {trades.length > 0 && (
        <ul className="mh-list">
          {trades.slice(0, 3).map((x) => (
            <li key={x.id}>
              <button type="button" className="mh-row" onClick={() => navigate('/trades')}>
                <Tag color={x.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>{t(x.direction === 'BUY' ? 'feed.buy' : 'feed.sell')}</Tag>
                <span className="mh-row__name">
                  <b>{instrumentName(x.symbol)}</b>
                  <small>{t('mini.entry')}: {priceText(x.entryPrice, x.symbol)}</small>
                </span>
                <span className="mh-row__price"><small>SL {priceText(x.stopLoss, x.symbol)}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ResultsTape linked />

      <LeaderCards
        limit={3}
        linked
        frame={(cards) =>
          cards ? (
            <section className="mh-stage" aria-labelledby="mh-results">
              <h2 id="mh-results" className="mh-title">{t('lp.cards.title')}</h2>
              <p className="mh-stage__sub">{t('lp.cards.sub', { n: ENOUGH })}</p>
              {cards}
            </section>
          ) : (
            <h2 className="mh-title mh-title--results">{t('home.results')}</h2>
          )
        }
      />

      {!guideHidden && (
        <section className="mh-guide">
          <h2 className="mh-title">{t('start.title')}</h2>
          <ol className="mh-guide__steps">
            {(['s1', 's2', 's3'] as const).map((k, i) => (
              <li key={k} className="mh-guide__step">
                <span className="mh-guide__num">{i + 1}</span>
                <span>
                  <b>{t(`start.${k}.title` as const)}</b>
                  <small>{t(`start.${k}.desc` as const)}</small>
                </span>
              </li>
            ))}
          </ol>
          <Button block onClick={hideGuide}>{t('mini.gotIt')}</Button>
        </section>
      )}

      <h2 className="mh-title">{t('mini.markets')}</h2>
      <Typography.Text type="secondary" className="mh-sub">{t('mini.marketsHint')}</Typography.Text>
      <div className="mh-globe">
        <MarketGlobe states={centres} />
        <SessionList states={centres} />
      </div>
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
