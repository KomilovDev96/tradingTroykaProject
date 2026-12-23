import { Typography } from 'antd';
import type { ReactNode } from 'react';
import { ThemeSwitch } from '../../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../../features/switch-language/ui/LanguageSelect';
import { useT } from '../../shared/i18n';
import { AuthArt } from './AuthArt';

/** Split screen shared by login and registration: brand artwork on the left, the form on the right (artwork hidden on narrow screens). */
export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();

  return (
    <div className="auth-split">
      <AuthArt />
      <div className="auth-form-side">
        <div className="auth-corner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ThemeSwitch />
            <LanguageSelect />
          </span>
        </div>
        <div className="auth-form">
          <div className="brand-lockup brand-lockup--lg" role="img" aria-label={t('app.name')}>
            <img src="/brand/vantora-icon.png" alt="" className="brand-lockup__icon" />
            <span className="brand-lockup__text">
              VANTORA<span className="brand-lockup__fx">FX</span>
            </span>
          </div>
          <span className="kicker">
            <span className="pulse-dot" />
            {t('strat.heroKicker')}
          </span>
          <Typography.Title level={2} style={{ margin: '14px 0 0' }}>
            {title}
          </Typography.Title>
          <p className="auth-pitch">{t('auth.pitch')}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
