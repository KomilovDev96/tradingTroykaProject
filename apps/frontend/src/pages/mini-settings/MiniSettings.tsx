import { Avatar, Button, Segmented, Select } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useMarketStore } from '../../entities/market/model/store';
import { useLogout, useMeQuery } from '../../entities/session/api/session';
import { ChangePasswordButton } from '../../features/change-password/ui/ChangePasswordButton';
import { LANGUAGE_OPTIONS, useLanguageStore, useT } from '../../shared/i18n';
import { TIMEZONE_OPTIONS } from '../../shared/lib/time';

/** The Mini App's settings, simplified: who you are, the language, the time zone, password, sign out. No technical lines. */
export function MiniSettings() {
  const t = useT();
  const navigate = useNavigate();
  const me = useMeQuery().data;
  const logout = useLogout();
  const timezone = useMarketStore((s) => s.timezone);
  const setTimezone = useMarketStore((s) => s.setTimezone);
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  return (
    <div className="mset">
      <h1 className="mset-title">{t('nav.settings')}</h1>

      <div className="mset-me">
        <Avatar size={52} style={{ background: 'var(--blue)', fontWeight: 700 }}>
          {(me?.name ?? '?').trim().slice(0, 2).toUpperCase()}
        </Avatar>
        <div>
          <b>{me?.name ?? '—'}</b>
          <small>{[me?.login, me?.phone].filter(Boolean).join(' · ')}</small>
        </div>
      </div>

      <section className="mset-block">
        <h2>{t('mini.set.language')}</h2>
        <Segmented block value={language} onChange={(v) => setLanguage(v)} options={LANGUAGE_OPTIONS.map((x) => ({ value: x.value, label: x.label }))} />
      </section>

      <section className="mset-block">
        <h2>{t('settings.displayTimezone')}</h2>
        <Select style={{ width: '100%' }} value={timezone} onChange={setTimezone} options={TIMEZONE_OPTIONS} />
      </section>

      <section className="mset-block">
        <h2>{t('mini.set.security')}</h2>
        <ChangePasswordButton />
      </section>

      <Button danger block size="large" loading={logout.isPending} onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })}>
        {t('auth.logout')}
      </Button>
    </div>
  );
}
