import { usePublicResults } from '../../entities/results/api/results';
import { useT } from '../../shared/i18n';
import { ENOUGH } from './constants';
import './results.css';

/** The real result of one strategy, in three numbers, for its card. Nothing while the answer is on the way. */
export function StrategyScore({ strategy }: { strategy: string }) {
  const t = useT();
  const { data } = usePublicResults();
  if (!data) return null;

  const s = data.strategies.find((x) => x.strategy === strategy);
  if (!s) return <div className="score score--none">{t('res.none')}</div>;

  return (
    <div className="score">
      <dl>
        <div>
          <dt>{t('res.trades')}</dt>
          <dd>{s.trades}</dd>
        </div>
        <div>
          <dt>{t('res.winRate')}</dt>
          <dd>{Math.round((s.wins / s.trades) * 100)}%</dd>
        </div>
        <div>
          <dt>{t('res.net')}</dt>
          <dd className={s.net > 0 ? 'res-pos' : s.net < 0 ? 'res-neg' : undefined}>
            {s.net > 0 ? '+' : ''}
            {s.net.toLocaleString('ru-RU')}
          </dd>
        </div>
      </dl>
      {s.trades < ENOUGH && <p>{t('res.young', { n: ENOUGH })}</p>}
    </div>
  );
}
