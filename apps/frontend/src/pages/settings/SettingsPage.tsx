import { Card, Descriptions, Grid, Select, Space } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { BACKEND_HTTP_URL, BACKEND_WS_URL } from '../../shared/api/config';
import { TIMEZONE_OPTIONS } from '../../shared/lib/time';
import { useMeQuery } from '../../entities/session/api/session';
import { ChangePasswordButton } from '../../features/change-password/ui/ChangePasswordButton';
import { useT, type TranslationKey } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';

export function SettingsPage() {
  const instrument = useMarketStore((s) => s.instrument);
  const timezone = useMarketStore((s) => s.timezone);
  const setTimezone = useMarketStore((s) => s.setTimezone);
  const connectionStatus = useMarketStore((s) => s.connectionStatus);
  const screens = Grid.useBreakpoint();
  const t = useT();
  const me = useMeQuery().data;
  const isSuperAdmin = me?.role === 'SUPERADMIN';

  return (
    <Space orientation="vertical" size="large" className="page">
      <PageTitle>{t('nav.settings')}</PageTitle>
      <div className="settings-grid">
      <Card title={t('settings.title')} extra={<ChangePasswordButton />}>
        <Descriptions column={1} bordered size="small" layout={screens.sm ? 'horizontal' : 'vertical'}>
          <Descriptions.Item label={t('settings.account')}>
            {me ? `${me.name} · ${me.login}${me.phone ? ` · ${me.phone}` : ''}` : '—'}
          </Descriptions.Item>
          <Descriptions.Item label={t('settings.instrument')}>{instrument ?? '—'}</Descriptions.Item>
          <Descriptions.Item label={t('settings.timeframe')}>{t('settings.timeframeValue')}</Descriptions.Item>
          <Descriptions.Item label={t('settings.connectionStatus')}>{t(`connection.${connectionStatus}` as TranslationKey)}</Descriptions.Item>
          <Descriptions.Item label={t('settings.displayTimezone')}>
            <Select size="small" style={{ width: 240, maxWidth: '100%' }} value={timezone} onChange={setTimezone} options={TIMEZONE_OPTIONS} />
          </Descriptions.Item>
        </Descriptions>
      </Card>
      {isSuperAdmin && (
        <Card title={t('settings.developer')} size="small">
          <Descriptions column={1} bordered size="small" layout={screens.sm ? 'horizontal' : 'vertical'}>
            <Descriptions.Item label={t('settings.strategy')}>TROYKA</Descriptions.Item>
            <Descriptions.Item label="Backend HTTP">
              <span style={{ wordBreak: 'break-all' }}>{BACKEND_HTTP_URL}</span>
            </Descriptions.Item>
            <Descriptions.Item label="Backend WebSocket">
              <span style={{ wordBreak: 'break-all' }}>{BACKEND_WS_URL}</span>
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}
      </div>
    </Space>
  );
}
