import { Alert, Button, Spin } from 'antd';
import type { ReactNode } from 'react';
import { useGateCheck, useGateQuery } from '../entities/session/api/gate';
import { useLogout, useMeQuery } from '../entities/session/api/session';
import { ThemeSwitch } from '../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useT } from '../shared/i18n';
import { TelegramLogin } from '../widgets/auth-card/TelegramLogin';

/** While access is by subscription, a client sees this until Telegram is connected and the channel joined. */
export function SubscriptionGate({ children }: { children: ReactNode }) {
  const t = useT();
  const me = useMeQuery();
  const logout = useLogout();
  const client = me.data != null && me.data.role !== 'SUPERADMIN';
  const gate = useGateQuery(client);
  const check = useGateCheck();

  if (client && gate.isPending) return <Spin style={{ display: 'block', marginTop: 80 }} />;
  const status = gate.data;
  // Without an answer the app opens: every request is checked on the server anyway.
  if (!client || !status || status.member) return <>{children}</>;

  return (
    <div className="consent">
      <div className="consent__glow" aria-hidden />
      <div className="consent__corner">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ThemeSwitch />
          <LanguageSelect />
        </span>
      </div>
      <div className="consent__card">
        <div className="consent__brand" role="img" aria-label={t('app.name')}>
          <img src="/brand/vantora-icon.png" alt="" />
          <span>
            VANTORA<b>FX</b>
          </span>
        </div>
        <h1 className="consent__title">{t('gate.title')}</h1>
        <p className="consent__lead">{t('gate.lead')}</p>

        <div className="gate__step">
          <h2>1. {t('gate.stepLink')}</h2>
          {status.linked ? <Alert type="success" showIcon title={t('gate.linked')} /> : <TelegramLogin label={t('gate.linkButton')} />}
        </div>
        <div className="gate__step">
          <h2>2. {t('gate.stepJoin', { channel: status.channel?.title ?? '' })}</h2>
          {status.channel?.link && (
            <Button type="primary" size="large" block href={status.channel.link} target="_blank" rel="noopener noreferrer">
              {t('gate.join')}
            </Button>
          )}
        </div>

        {check.data && !check.data.member && <Alert type="warning" showIcon title={t('gate.notYet')} style={{ marginBottom: 12 }} />}
        <Button block size="large" disabled={!status.linked} loading={check.isPending} onClick={() => check.mutate()}>
          {t('gate.check')}
        </Button>
        <Button type="text" block style={{ marginTop: 6 }} onClick={() => logout.mutate()}>
          {t('gate.logout')}
        </Button>
      </div>
    </div>
  );
}
