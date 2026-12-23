import {
  AimOutlined, ArrowRightOutlined, BarChartOutlined, BellOutlined, CheckOutlined, CloseOutlined, LoginOutlined, SafetyOutlined, SendOutlined, SlidersOutlined, UserOutlined, WalletOutlined,
} from '@ant-design/icons';
import { Button } from 'antd';
import { Link } from 'react-router-dom';
import { useLandingChannel } from '../../entities/session/api/gate';
import { ThemeSwitch } from '../../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../../features/switch-language/ui/LanguageSelect';
import { useT } from '../../shared/i18n';
import { Reveal } from '../../shared/motion/motion';
import { ResultsTape } from '../../widgets/live/ResultsTape';
import { StatsBand } from '../../widgets/live/StatsBand';
import { ENOUGH } from '../../widgets/strategy-results/constants';
import { MarketGlobe, SessionList, useCentres } from '../../widgets/depth/MarketGlobe';
import { LeaderCards } from '../../widgets/depth/LeaderCards';
import { FlowLines, ScrollLine } from './HeroMotion';
import './landing.css';

const STEPS = [
  { key: 's1', icon: <UserOutlined /> },
  { key: 's2', icon: <SlidersOutlined /> },
  { key: 's3', icon: <BellOutlined /> },
  { key: 's4', icon: <WalletOutlined /> },
] as const;
const WHY = [
  { key: 'w1', icon: <BarChartOutlined /> },
  { key: 'w2', icon: <AimOutlined /> },
  { key: 'w3', icon: <SafetyOutlined /> },
] as const;
const DOES = ['yes1', 'yes2', 'yes3', 'yes4'] as const;
const DOESNT = ['no1', 'no2', 'no3', 'no4'] as const;
const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5'] as const;

/** What a visitor sees at the front door: what this is, which strategy works, how to start and what is not promised. */
export function LandingPage() {
  const t = useT();
  const { data } = useLandingChannel();
  const channel = data?.channel ?? null;
  const centres = useCentres();
  // the last two words of the title are set in grey
  const words = t('lp.title').split(' ');

  const actions = (
    <div className="lp-actions">
      <Link to="/login">
        <Button type="primary" size="large" icon={<LoginOutlined />}>
          {t('lp.enter')}
        </Button>
      </Link>
      <Button size="large" href="#results">
        {t('lp.seeResults')} <ArrowRightOutlined />
      </Button>
      {channel && (
        <Button size="large" type="link" icon={<SendOutlined />} href={channel.link} target="_blank" rel="noopener noreferrer">
          {t('lp.channel')}
        </Button>
      )}
    </div>
  );

  return (
    <div className="lp">
      <header className="lp-bar">
        <ScrollLine />
        <div className="lp-wrap lp-bar__in">
          <div className="brand-lockup" role="img" aria-label={t('app.name')}>
            <img src="/brand/vantora-icon.png" alt="" className="brand-lockup__icon" />
            <span className="brand-lockup__text">
              VANTORA<span className="brand-lockup__fx">FX</span>
            </span>
          </div>
          <nav className="lp-nav">
            <a href="#results">{t('lp.nav.results')}</a>
            <a href="#how">{t('lp.nav.how')}</a>
            <a href="#faq">{t('lp.nav.faq')}</a>
          </nav>
          <span className="lp-bar__end">
            <ThemeSwitch />
            <LanguageSelect />
            <Link to="/login">
              <Button type="primary">{t('auth.submitLogin')}</Button>
            </Link>
          </span>
        </div>
      </header>

      <section className="lp-hero">
        <FlowLines />
        <div className="lp-wrap lp-hero__in">
          <div className="lp-hero__text">
            <span className="lp-pill">{t('lp.kicker')}</span>
            <h1>
              {words.slice(0, -2).join(' ')} <span>{words.slice(-2).join(' ')}</span>
            </h1>
            <p className="lp-lead">{t('lp.lead')}</p>
            {actions}
            <p className="lp-warn">
              <SafetyOutlined /> {t('lp.warn')}
            </p>
          </div>
          <div className="gl-hero">
            <MarketGlobe states={centres} />
            <figure className="lp-signal">
              <figcaption>
                <span>{t('lp.example')}</span>
                <b>XAU/USD</b>
              </figcaption>
              <div className="lp-signal__side">BUY ▲</div>
              <dl>
                <div>
                  <dt>{t('lp.entry')}</dt>
                  <dd>2 650.00</dd>
                </div>
                <div className="lp-signal__stop">
                  <dt>Stop Loss</dt>
                  <dd>2 646.00</dd>
                </div>
                <div className="lp-signal__take">
                  <dt>Take Profit</dt>
                  <dd>2 658.00</dd>
                </div>
              </dl>
              <p>{t('lp.exampleText')}</p>
            </figure>
            <SessionList states={centres} />
            <p className="gl-hint">{t('globe.hint')}</p>
          </div>
        </div>
      </section>

      <ResultsTape />

      <main className="lp-wrap lp-main">
        <StatsBand />

        <Reveal as="section" id="results">
          <h2>{t('lp.cards.title')}</h2>
          <p className="lp-sub">{t('lp.cards.sub', { n: ENOUGH })}</p>
          <LeaderCards />
        </Reveal>

        <Reveal as="section">
          <h2>{t('lp.whyTitle')}</h2>
          <ul className="lp-grid lp-grid--3">
            {WHY.map(({ key, icon }, i) => (
              <Reveal as="li" key={key} delay={i * 120} className="lp-card">
                <span className="lp-icon">{icon}</span>
                <h3>{t(`lp.${key}.title` as const)}</h3>
                <p>{t(`lp.${key}.text` as const)}</p>
              </Reveal>
            ))}
          </ul>
        </Reveal>

        <Reveal as="section" id="how">
          <h2>{t('lp.howTitle')}</h2>
          <p className="lp-sub">{t('lp.howSub')}</p>
          <ol className="lp-grid lp-grid--4">
            {STEPS.map(({ key, icon }, i) => (
              <Reveal as="li" key={key} delay={i * 110} className="lp-card">
                <span className="lp-num">{i + 1}</span>
                <span className="lp-icon">{icon}</span>
                <h3>{t(`lp.${key}.title` as const)}</h3>
                <p>{key === 's1' && data?.required ? t('lp.s1.textChannel') : t(`lp.${key}.text` as const)}</p>
              </Reveal>
            ))}
          </ol>
        </Reveal>

        <Reveal as="section">
          <h2>{t('lp.honestTitle')}</h2>
          <div className="lp-grid lp-grid--2">
            <div className="lp-card lp-card--yes">
              <h3>{t('lp.yesTitle')}</h3>
              <ul>
                {DOES.map((k) => (
                  <li key={k}>
                    <CheckOutlined /> {t(`lp.${k}` as const)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="lp-card lp-card--no">
              <h3>{t('lp.noTitle')}</h3>
              <ul>
                {DOESNT.map((k) => (
                  <li key={k}>
                    <CloseOutlined /> {t(`lp.${k}` as const)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>

        <Reveal as="section" id="faq">
          <h2>{t('lp.faqTitle')}</h2>
          <div className="lp-faq">
            {FAQ.map((k) => (
              <details key={k}>
                <summary>{t(`lp.${k}` as const)}</summary>
                <p>{t(`lp.${k}a` as const)}</p>
              </details>
            ))}
          </div>
        </Reveal>

        <Reveal as="section" className="lp-final">
          <h2>{t('lp.finalTitle')}</h2>
          <p>{t('lp.finalText')}</p>
          {actions}
        </Reveal>

        <footer className="lp-foot">
          <SafetyOutlined />
          <span>{t('lp.risk')}</span>
          <Link to="/terms">{t('terms.link')}</Link>
        </footer>
      </main>
    </div>
  );
}
