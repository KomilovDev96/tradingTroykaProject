import { AimOutlined, BellOutlined, BulbOutlined, HistoryOutlined, SafetyOutlined, SendOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { Link } from 'react-router-dom';
import { useLandingChannel } from '../../entities/session/api/gate';
import { LanguageSelect } from '../../features/switch-language/ui/LanguageSelect';
import { useT } from '../../shared/i18n';
import { AuthArt } from '../../widgets/auth-card/AuthArt';

const PROBLEMS = [
  { key: 'entry', icon: <BulbOutlined /> },
  { key: 'exit', icon: <AimOutlined /> },
  { key: 'time', icon: <BellOutlined /> },
  { key: 'trust', icon: <HistoryOutlined /> },
] as const;
const INSIDE = ['signals', 'charts', 'strategies', 'stats'] as const;

/** What a visitor sees at the front door: what the app is, what it helps with and how to get in. */
export function LandingPage() {
  const t = useT();
  const { data } = useLandingChannel();
  const channel = data?.channel ?? null;

  const actions = (
    <div className="landing__actions">
      <Link to="/login">
        <Button type="primary" size="large" icon={<SendOutlined />}>
          {t('landing.enter')}
        </Button>
      </Link>
      {channel && (
        <Button size="large" href={channel.link} target="_blank" rel="noopener noreferrer">
          {t('landing.channel')}
        </Button>
      )}
    </div>
  );

  return (
    <div className="landing">
      <header className="landing__bar">
        <div className="brand-lockup" role="img" aria-label={t('app.name')}>
          <img src="/brand/vantora-icon.png" alt="" className="brand-lockup__icon" />
          <span className="brand-lockup__text">
            VANTORA<span className="brand-lockup__fx">FX</span>
          </span>
        </div>
        <span className="landing__barend">
          <LanguageSelect />
          <Link to="/login">
            <Button type="primary">{t('auth.submitLogin')}</Button>
          </Link>
        </span>
      </header>

      <section className="landing__hero">
        <div>
          <h1 className="display-font">{t('landing.title')}</h1>
          <p>{t('landing.lead')}</p>
          {actions}
        </div>
        <div className="landing__art">
          <AuthArt />
        </div>
      </section>

      <section>
        <h2>{t('landing.problemsTitle')}</h2>
        <ul className="landing__cards">
          {PROBLEMS.map(({ key, icon }) => (
            <li key={key}>
              <span className="landing__icon">{icon}</span>
              <h3>{t(`landing.p.${key}.q` as const)}</h3>
              <p>{t(`landing.p.${key}.a` as const)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>{t('landing.insideTitle')}</h2>
        <ul className="landing__list">
          {INSIDE.map((key) => (
            <li key={key}>{t(`landing.i.${key}` as const)}</li>
          ))}
        </ul>
      </section>

      <section>
        <h2>{t('landing.howTitle')}</h2>
        <ol className="landing__cards landing__cards--steps">
          {[t('landing.how1'), data?.required ? t('landing.how2') : t('landing.how2free'), t('landing.how3')].map((text, i) => (
            <li key={text}>
              <span className="landing__icon">{i + 1}</span>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        {actions}
      </section>

      <footer className="landing__foot">
        <SafetyOutlined />
        <span>{t('landing.risk')}</span>
        <Link to="/terms">{t('terms.link')}</Link>
      </footer>
    </div>
  );
}
