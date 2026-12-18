import { CopyOutlined } from '@ant-design/icons';
import { App, Alert, Button, Input, Space, Switch } from 'antd';
import { useSetMiniAppActive, useTelegramMiniAppInfo } from '../../entities/admin/api/admin';
import { useT } from '../../shared/i18n';
import { Section } from '../signal-channels/Section';

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useT();
  const { message } = App.useApp();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      message.success(t('tgapp.copied'));
    } catch {
      message.error(t('tgapp.copyFailed'));
    }
  };
  return (
    <div className="copyrow">
      <div className="cf__label">{label}</div>
      <Space.Compact style={{ width: '100%' }}>
        <Input size="large" readOnly value={value} onFocus={(e) => e.target.select()} />
        <Button size="large" icon={<CopyOutlined />} onClick={copy}>
          {t('tgapp.copy')}
        </Button>
      </Space.Compact>
    </div>
  );
}

/** Super admin: what to paste into BotFather so the site opens as a Telegram Mini App with automatic sign-in. */
export function TelegramMiniAppCard() {
  const t = useT();
  const { data } = useTelegramMiniAppInfo();
  const setActive = useSetMiniAppActive();
  const { message } = App.useApp();
  const miniAppUrl = window.location.origin;
  const on = data?.active !== false;

  return (
    <div className="cf__form">
      <div className={`hero hero--${data ? (on ? 'ok' : 'none') : 'none'}`}>
        <span className="hero__icon">TG</span>
        <div className="hero__text">
          <strong>{t('tgapp.title')}</strong>
          <span>{t('tgapp.intro')}</span>
        </div>
        <span className="hero__switch">
          <span className="hero__pill">{on ? t('tgapp.on') : t('tgapp.off')}</span>
          <Switch
            checked={data?.active}
            loading={!data || setActive.isPending}
            onChange={(active) => setActive.mutate(active, { onError: () => message.error(t('tgapp.switchFailed')) })}
          />
        </span>
      </div>
      {data && !data.enabled && <Alert type="warning" showIcon title={t('tgapp.disabled')} />}

      <Section n={1} title={t('tgapp.secLinks')}>
        <div className="copyrows">
          <CopyRow label={t('tgapp.urlLabel')} value={miniAppUrl} />
          {data?.botUsername && <CopyRow label={t('tgapp.botLinkLabel')} value={`https://t.me/${data.botUsername}?startapp`} />}
        </div>
      </Section>

      <Section n={2} title={t('tgapp.stepsTitle')} hint={t('tgapp.note')}>
        <ol className="steps">
          {(['tgapp.step1', 'tgapp.step2', 'tgapp.step3', 'tgapp.step4'] as const).map((key, i) => (
            <li key={key}>
              <span className="steps__n">{i + 1}</span>
              <span>{t(key)}</span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}
