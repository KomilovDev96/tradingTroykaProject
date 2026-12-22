import { Button, Skeleton } from 'antd';
import { Link } from 'react-router-dom';
import { usePublicResults, type StrategyResult } from '../../entities/results/api/results';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { useT, type TranslationKey } from '../../shared/i18n';
import './results.css';

/** Below this many closed trades a result is mostly luck, so it is shown but never ranked. */
const ENOUGH = 20;

const VARIANTS: Record<string, TranslationKey> = {
  FIBO_QM_H1: 'strategyName.fiboQmH1',
  FIBO_QM_H4: 'strategyName.fiboQmH4',
  FIBO_QM_M5: 'strategyName.fiboQmM5',
};
const nameKeyOf = (id: string) => VARIANTS[id] ?? CATALOG.find((s) => s.id === id)?.nameKey;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('ru-RU')}`;

/** «Which strategy works best»: real closed trades, ranked. `linked` makes a row open the strategy (signed-in pages). */
export function StrategyResults({ limit = 6, linked = false }: { limit?: number; linked?: boolean }) {
  const t = useT();
  const { data, isPending, isError } = usePublicResults();

  if (isPending) return <Skeleton active paragraph={{ rows: 5 }} />;
  if (isError) return <p className="res-note">{t('res.error')}</p>;

  const known = data.strategies.filter((s) => nameKeyOf(s.strategy));
  if (known.length === 0) return <p className="res-note">{t('res.empty')}</p>;

  const ranked = known.filter((s) => s.trades >= ENOUGH).sort((a, b) => b.net - a.net);
  const young = known.filter((s) => s.trades < ENOUGH).sort((a, b) => b.trades - a.trades);
  const all = [...ranked, ...young];
  const shown = all.slice(0, limit);

  const row = (s: StrategyResult) => {
    const place = ranked.indexOf(s) + 1;
    const rate = Math.round((s.wins / s.trades) * 100);
    const body = (
      <>
        <span className={`res-place${place === 1 && s.net > 0 ? ' res-place--first' : ''}`}>{place || '·'}</span>
        <span className="res-name">
          <b>{t(nameKeyOf(s.strategy) as TranslationKey)}</b>
          <small>
            {place ? t('res.since', { date: new Date(s.since).toLocaleDateString('ru-RU') }) : t('res.young', { n: ENOUGH })}
          </small>
        </span>
        <span className="res-cell">
          <small>{t('res.trades')}</small>
          <b>{s.trades}</b>
        </span>
        <span className="res-cell">
          <small>{t('res.winRate')}</small>
          <b>{rate}%</b>
          <i className="res-bar" aria-hidden>
            <i style={{ width: `${rate}%` }} />
          </i>
        </span>
        <span className="res-cell">
          <small>{t('res.net')}</small>
          <b className={s.net > 0 ? 'res-pos' : s.net < 0 ? 'res-neg' : ''}>{signed(s.net)}</b>
        </span>
      </>
    );
    return (
      <li key={s.strategy}>
        {linked ? (
          <Link to={`/strategies/${s.strategy}`} className="res-row">
            {body}
          </Link>
        ) : (
          <div className="res-row">{body}</div>
        )}
      </li>
    );
  };

  return (
    <div className="res">
      <ol className="res-list">{shown.map(row)}</ol>
      {all.length > limit && (
        <details className="res-more">
          <summary>
            <Button type="link" tabIndex={-1}>
              {t('res.more', { n: all.length - limit })}
            </Button>
          </summary>
          <ol className="res-list">{all.slice(limit).map(row)}</ol>
        </details>
      )}
      <p className="res-note">{t('res.note', { symbol: data.symbol })}</p>
    </div>
  );
}
