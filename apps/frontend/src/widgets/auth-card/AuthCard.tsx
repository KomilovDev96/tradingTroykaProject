import { Card, Typography } from 'antd';
import type { ReactNode } from 'react';
import { LanguageSelect } from '../../features/switch-language/ui/LanguageSelect';
import { ThemeSwitch } from '../../features/switch-theme/ui/ThemeSwitch';
import { useT } from '../../shared/i18n';

/** Full-screen themed backdrop with a centered card, shared by the login and registration pages; theme and language can be picked before signing in. */
export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();

  return (
    <div className="auth-screen">
      <div className="auth-corner">
        <ThemeSwitch />
        <LanguageSelect />
      </div>
      <Card className="auth-card">
        <img
          src="/brand/bkx-signals-logo.png"
          alt={t('app.name')}
          style={{ display: 'block', width: 190, maxWidth: '70%', height: 48, objectFit: 'contain', objectPosition: 'left center', marginBottom: 16 }}
        />
        <span className="kicker">
          <span className="pulse-dot" />
          {t('strat.heroKicker')}
        </span>
        <Typography.Title level={3} style={{ margin: '14px 0 0' }}>
          {title}
        </Typography.Title>
        <p className="auth-pitch">{t('auth.pitch')}</p>
        {children}
      </Card>
    </div>
  );
}
