import { CheckCircleFilled, GiftOutlined, LockOutlined, SafetyCertificateOutlined, WarningOutlined } from '@ant-design/icons';
import { Alert, Button, Checkbox } from 'antd';
import { useState, type ReactNode } from 'react';
import { useAcceptTerms, useLogout, useMeQuery } from '../entities/session/api/session';
import { ThemeSwitch } from '../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useLanguageStore, useT } from '../shared/i18n';
import { LEGAL, TERMS_VERSION } from '../shared/legal/terms';

/** One icon per summary line (free, risk, data we keep, data we never share). */
const SUMMARY_ICONS = [GiftOutlined, WarningOutlined, LockOutlined, SafetyCertificateOutlined];

/** Nobody gets into the app until the current terms are accepted (old accounts and Telegram-created ones included). */
export function ConsentGate({ children }: { children: ReactNode }) {
  const me = useMeQuery();
  const accept = useAcceptTerms();
  const logout = useLogout();
  const t = useT();
  const language = useLanguageStore((s) => s.language);
  const [checked, setChecked] = useState(false);

  if (!me.data || me.data.termsVersion === TERMS_VERSION) return <>{children}</>;
  const doc = LEGAL[language];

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
        <h1 className="consent__title">{t('terms.gateTitle')}</h1>
        <p className="consent__lead">{t('terms.gateLead')}</p>

        <ul className="consent__list">
          {doc.summary.map((line, i) => {
            const Icon = SUMMARY_ICONS[i] ?? CheckCircleFilled;
            return (
              <li key={line} className={i === 1 ? 'consent__item consent__item--warn' : 'consent__item'}>
                <span className="consent__icon">
                  <Icon />
                </span>
                <span>{line}</span>
              </li>
            );
          })}
        </ul>

        <a className="consent__full" href="/terms" target="_blank" rel="noopener noreferrer">
          {t('terms.readFull')} →
        </a>

        <label className={checked ? 'consent__agree consent__agree--on' : 'consent__agree'}>
          <Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>{t('terms.agree')}</span>
        </label>

        {accept.isError && <Alert type="error" showIcon title={t('error.TERMS_REQUIRED')} style={{ marginBottom: 12 }} />}
        <Button type="primary" block size="large" disabled={!checked} loading={accept.isPending} onClick={() => accept.mutate()}>
          {t('terms.accept')}
        </Button>
        <Button type="text" block style={{ marginTop: 6 }} onClick={() => logout.mutate()}>
          {t('terms.decline')}
        </Button>
      </div>
    </div>
  );
}
