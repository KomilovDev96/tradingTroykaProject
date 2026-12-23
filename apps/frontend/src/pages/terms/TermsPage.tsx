import { Button, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { ThemeSwitch } from '../../features/switch-theme/ui/ThemeSwitch';
import { LanguageSelect } from '../../features/switch-language/ui/LanguageSelect';
import { LEGAL } from '../../shared/legal/terms';
import { useLanguageStore, useT } from '../../shared/i18n';

/** Public page: the full terms and privacy policy, in the chosen language. */
export function TermsPage() {
  const t = useT();
  const language = useLanguageStore((s) => s.language);
  const doc = LEGAL[language];
  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '20px 16px 48px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Button onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.href = '/'))}>{t('terms.back')}</Button>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ThemeSwitch />
          <LanguageSelect />
        </span>
      </div>
      <Typography.Title level={2}>{doc.title}</Typography.Title>
      <Typography.Paragraph type="secondary">{doc.intro}</Typography.Paragraph>
      {doc.sections.map((s, i) => (
        <section key={s.title} style={{ marginTop: 20 }}>
          <Typography.Title level={4}>
            {i + 1}. {s.title}
          </Typography.Title>
          <ul style={{ paddingLeft: 20, margin: 0 }}>
            {s.items.map((it) => (
              <li key={it} style={{ marginBottom: 6 }}>
                {it}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Typography.Paragraph type="secondary" style={{ marginTop: 24 }}>
        <Link to="/login">{t('auth.loginTitle')}</Link>
      </Typography.Paragraph>
    </div>
  );
}
