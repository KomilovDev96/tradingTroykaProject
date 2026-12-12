import { Alert, Button, Checkbox, Typography } from 'antd';
import { useState, type ReactNode } from 'react';
import { useAcceptTerms, useLogout, useMeQuery } from '../entities/session/api/session';
import { LanguageSelect } from '../features/switch-language/ui/LanguageSelect';
import { useLanguageStore, useT } from '../shared/i18n';
import { LEGAL, TERMS_VERSION } from '../shared/legal/terms';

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
    <div style={{ maxWidth: 520, margin: '0 auto', padding: '24px 16px 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <LanguageSelect />
      </div>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        {t('terms.gateTitle')}
      </Typography.Title>
      <Typography.Paragraph>{t('terms.gateLead')}</Typography.Paragraph>
      <ul style={{ paddingLeft: 20 }}>
        {doc.summary.map((line) => (
          <li key={line} style={{ marginBottom: 8 }}>
            {line}
          </li>
        ))}
      </ul>
      <Typography.Paragraph>
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          {t('terms.readFull')}
        </a>
      </Typography.Paragraph>
      <Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} style={{ marginBottom: 16 }}>
        {t('terms.agree')}
      </Checkbox>
      {accept.isError && <Alert type="error" showIcon title={t('error.TERMS_REQUIRED')} style={{ marginBottom: 12 }} />}
      <Button type="primary" block size="large" disabled={!checked} loading={accept.isPending} onClick={() => accept.mutate()}>
        {t('terms.accept')}
      </Button>
      <Button type="link" block style={{ marginTop: 8 }} onClick={() => logout.mutate()}>
        {t('terms.decline')}
      </Button>
    </div>
  );
}
