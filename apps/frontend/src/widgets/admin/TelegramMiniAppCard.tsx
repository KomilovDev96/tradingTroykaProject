import { CopyOutlined } from '@ant-design/icons';
import { App, Alert, Button, Card, Input, Space, Switch, Typography } from 'antd';
import { useSetMiniAppActive, useTelegramMiniAppInfo } from '../../entities/admin/api/admin';
import { useT } from '../../shared/i18n';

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
    <div>
      <Typography.Text type="secondary">{label}</Typography.Text>
      <Space.Compact style={{ width: '100%', marginTop: 4 }}>
        <Input readOnly value={value} onFocus={(e) => e.target.select()} />
        <Button icon={<CopyOutlined />} onClick={copy}>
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

  return (
    <Card title={t('tgapp.title')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Space>
          <Switch
            checked={data?.active}
            loading={!data || setActive.isPending}
            onChange={(active) => setActive.mutate(active, { onError: () => message.error(t('tgapp.switchFailed')) })}
          />
          <Typography.Text strong>{data?.active === false ? t('tgapp.off') : t('tgapp.on')}</Typography.Text>
        </Space>
        <Typography.Text>{t('tgapp.intro')}</Typography.Text>
        {data && !data.enabled && <Alert type="warning" showIcon message={t('tgapp.disabled')} />}
        <CopyRow label={t('tgapp.urlLabel')} value={miniAppUrl} />
        {data?.botUsername && <CopyRow label={t('tgapp.botLinkLabel')} value={`https://t.me/${data.botUsername}?startapp`} />}
        <div>
          <Typography.Text strong>{t('tgapp.stepsTitle')}</Typography.Text>
          <ol style={{ margin: '8px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <li>{t('tgapp.step1')}</li>
            <li>{t('tgapp.step2')}</li>
            <li>{t('tgapp.step3')}</li>
            <li>{t('tgapp.step4')}</li>
          </ol>
        </div>
        <Typography.Text type="secondary">{t('tgapp.note')}</Typography.Text>
      </div>
    </Card>
  );
}
