import { Typography } from 'antd';
import type { ReactNode } from 'react';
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
          <LanguageSelect />
        </div>
        <div className="auth-form">
          <img
            src="/brand/vantora-logo.png"
            alt={t('app.name')}
            style={{ display: 'block', width: 200, maxWidth: '70%', height: 'auto', marginBottom: 18 }}
          />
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
