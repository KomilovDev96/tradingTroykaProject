import { Link } from 'react-router-dom';
import { useT, type TranslationKey } from '../../shared/i18n';

const STEPS: { to: string; titleKey: TranslationKey; descKey: TranslationKey; actionKey: TranslationKey }[] = [
  { to: '/strategies', titleKey: 'start.s1.title', descKey: 'start.s1.desc', actionKey: 'start.s1.action' },
  // The scalping strategy has the shortest rules, so it serves as the example.
  { to: '/strategies/TROYKA?tab=how', titleKey: 'start.s2.title', descKey: 'start.s2.desc', actionKey: 'start.s2.action' },
  { to: '/trades', titleKey: 'start.s3.title', descKey: 'start.s3.desc', actionKey: 'start.s3.action' },
];

/** «Where to start»: the three steps a new user takes, each with a link to the page where it is done. */
export function StartGuide() {
  const t = useT();
  return (
    <section aria-labelledby="home-start">
      <h2 id="home-start" className="home-heading">
        {t('start.title')}
      </h2>
      <ol className="start-steps">
        {STEPS.map((s, i) => (
          <li key={s.to} className="start-step">
            <span className="start-step__num" aria-hidden="true">
              {i + 1}
            </span>
            <h3 className="start-step__title">{t(s.titleKey)}</h3>
            <p className="start-step__desc">{t(s.descKey)}</p>
            <Link to={s.to} className={`start-step__action${i === 0 ? ' start-step__action--main' : ''}`}>
              {t(s.actionKey)} →
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
