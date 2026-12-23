import { useT } from '../../shared/i18n';

/** «Compare, read the rules, switch on»: the three steps above a list of strategies. */
export function StrategySteps() {
  const t = useT();
  return (
    <ol className="page-steps">
      {(['strat.step1', 'strat.step2', 'strat.step3'] as const).map((key, i) => (
        <li key={key}>
          <b>{i + 1}</b>
          <span>{t(key)}</span>
        </li>
      ))}
    </ol>
  );
}
