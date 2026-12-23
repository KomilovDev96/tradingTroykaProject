import { usePublicResults } from '../../entities/results/api/results';
import { useT } from '../../shared/i18n';
import { CountUp, Reveal } from '../../shared/motion/motion';

/** The record in four numbers, counted from the same real closed trades as the table. */
export function StatsBand() {
  const t = useT();
  const { data } = usePublicResults();
  const list = (data?.strategies ?? []).filter((s) => s.trades > 0);
  if (list.length === 0) return null;
  const sum = (key: 'trades' | 'wins' | 'losses') => list.reduce((n, s) => n + s[key], 0);
  const cells = [
    { key: 'trades', value: sum('trades'), mod: '' },
    { key: 'wins', value: sum('wins'), mod: ' stat--pos' },
    { key: 'losses', value: sum('losses'), mod: ' stat--neg' },
    { key: 'strategies', value: list.length, mod: '' },
  ] as const;

  return (
    <ul className="stats">
      {cells.map((c, i) => (
        <Reveal as="li" key={c.key} delay={i * 90} className={`stat${c.mod}`}>
          <b>
            <CountUp value={c.value} />
          </b>
          <span>{t(`band.${c.key}` as const)}</span>
        </Reveal>
      ))}
    </ul>
  );
}
