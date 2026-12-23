import { useState, type ReactNode } from 'react';
import { LockOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { Link } from 'react-router-dom';
import { usePublicResults } from '../../entities/results/api/results';
import { useT, type TranslationKey } from '../../shared/i18n';
import { ENOUGH } from '../strategy-results/constants';
import { StrategyResults, strategyNameKey } from '../strategy-results/StrategyResults';
import './depth.css';

/**
 * The three places as cards lying face down: the visitor turns them over. Places and numbers follow the full table
 * (the same real closed trades, a place only from ENOUGH trades), which opens after the last card or on request.
 * A place nobody has earned yet stays locked and shows how far the closest candidate has got. Nobody ranked yet
 * (or no data) → just the table.
 *
 * `linked` (signed-in pages) puts a way to the strategy under an opened card and in the table. `frame` puts the cards
 * on a page's own stage; it gets null when there are no cards, for the heading alone.
 */
export function LeaderCards({ limit = 5, linked = false, frame }: { limit?: number; linked?: boolean; frame?: (cards: ReactNode) => ReactNode }) {
  const t = useT();
  const { data } = usePublicResults();
  const [open, setOpen] = useState<number[]>([]);
  const [table, setTable] = useState(false);

  const known = (data?.strategies ?? []).filter((s) => strategyNameKey(s.strategy));
  const top = known.filter((s) => s.trades >= ENOUGH).sort((a, b) => b.net - a.net).slice(0, 3);
  const candidates = known.filter((s) => s.trades < ENOUGH).sort((a, b) => b.trades - a.trades);
  if (top.length === 0) {
    return (
      <>
        {frame?.(null)}
        <StrategyResults limit={limit} linked={linked} />
      </>
    );
  }
  const locked = [1, 2, 3].slice(top.length);

  const turn = (place: number) => setOpen((now) => (now.includes(place) ? now.filter((p) => p !== place) : [...now, place]));
  const everyCard = open.length === top.length;
  const all = table || everyCard;

  const cards = (
    <>
      <ol className="lp-deck">
        {top.map((s, i) => {
          const place = i + 1;
          const shown = open.includes(place);
          return (
            <li key={s.strategy} className={`lp-deck__${place}`}>
              <button type="button" className={shown ? 'lp-flip lp-flip--open' : 'lp-flip'} aria-pressed={shown} onClick={() => turn(place)}>
                <span className="lp-flip__in">
                  <span className="lp-flip__face lp-flip__front" aria-hidden={shown}>
                    <small>{t('lp.cards.place', { n: place })}</small>
                    <b className="lp-flip__mark">?</b>
                    <small>{t('lp.cards.tap')}</small>
                  </span>
                  <span className="lp-flip__face lp-flip__back" aria-hidden={!shown}>
                    <small>{t('lp.cards.place', { n: place })}</small>
                    <b className="lp-flip__name">{t(strategyNameKey(s.strategy) as TranslationKey)}</b>
                    <b className={s.net < 0 ? 'lp-flip__net res-neg' : 'lp-flip__net res-pos'}>
                      {s.net > 0 ? '+' : ''}
                      {s.net.toLocaleString('ru-RU')}
                    </b>
                    <small>{t('res.net')}</small>
                    <span className="lp-flip__stats">
                      {t('res.trades')}: <b>{s.trades}</b> · {t('res.winRate')}: <b>{Math.round((s.wins / s.trades) * 100)}%</b>
                    </span>
                  </span>
                </span>
              </button>
              {linked && (
                <Link to={`/strategies/${s.strategy}`} className={shown ? 'lp-deck__open' : 'lp-deck__open lp-deck__open--wait'}>
                  {t('lp.cards.open')} →
                </Link>
              )}
            </li>
          );
        })}
        {locked.map((place, i) => (
          <li key={place} className={`lp-deck__${place}`}>
            <div className="lp-locked">
              <small>{t('lp.cards.place', { n: place })}</small>
              <LockOutlined className="lp-locked__icon" />
              <b>{t('lp.cards.free')}</b>
              {candidates[i] && (
                <>
                  <small>{t('lp.cards.race', { n: candidates[i].trades, total: ENOUGH })}</small>
                  <span className="lp-locked__bar" aria-hidden>
                    <i style={{ width: `${(candidates[i].trades / ENOUGH) * 100}%` }} />
                  </span>
                </>
              )}
            </div>
            {/* keeps the locked place level with the cards that have a link under them */}
            {linked && (
              <span className="lp-deck__open lp-deck__open--wait" aria-hidden>
                &nbsp;
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="lp-deck__note">{t('lp.cards.note')}</p>
      {!everyCard && (
        <p className="lp-deck__more">
          <Button type="link" onClick={() => setTable((v) => !v)} aria-expanded={table}>
            {table ? t('lp.cards.hide') : t('lp.cards.all')}
          </Button>
        </p>
      )}
    </>
  );

  return (
    <>
      {frame ? frame(cards) : cards}
      {all && <StrategyResults limit={limit} linked={linked} />}
    </>
  );
}
