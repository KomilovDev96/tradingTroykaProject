import { Link } from 'react-router-dom';
import { usePublicResults } from '../../entities/results/api/results';
import { useT, type TranslationKey } from '../../shared/i18n';
import { strategyNameKey } from '../strategy-results/StrategyResults';

/** Every strategy's real result running past, the losing ones included. `linked` opens the strategy (signed-in pages). */
export function ResultsTape({ linked = false }: { linked?: boolean }) {
  const t = useT();
  const { data } = usePublicResults();
  const items = (data?.strategies ?? []).filter((s) => s.trades > 0 && strategyNameKey(s.strategy));
  if (items.length === 0) return null;
  // a half of the track has to be wider than the screen for the loop to have no gap
  const half = Array.from({ length: Math.ceil(8 / items.length) }, () => items).flat();

  return (
    <div className="tape" aria-label={t('tape.label')}>
      <ul className="tape__track">
        {[...half, ...half].map((s, i) => {
          const body = (
            <>
              <span className="tape__name">{t(strategyNameKey(s.strategy) as TranslationKey)}</span>
              <span className={s.net < 0 ? 'tape__net tape__net--neg' : 'tape__net'}>
                {s.net > 0 ? '▲ +' : s.net < 0 ? '▼ ' : ''}
                {s.net.toLocaleString('ru-RU')}
              </span>
              <span className="tape__win">{Math.round((s.wins / s.trades) * 100)}%</span>
            </>
          );
          // the second half is the same list again: hidden from a screen reader and from the Tab key
          const copy = i >= items.length;
          return (
            <li key={i} aria-hidden={copy || undefined}>
              {linked ? (
                <Link to={`/strategies/${s.strategy}`} className="tape__item" tabIndex={copy ? -1 : undefined}>
                  {body}
                </Link>
              ) : (
                <span className="tape__item">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
