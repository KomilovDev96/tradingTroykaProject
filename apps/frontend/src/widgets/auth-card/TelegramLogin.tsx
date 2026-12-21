import { SendOutlined } from '@ant-design/icons';
import { Alert, Button } from 'antd';
import { useBotLoginPoll, useStartBotLogin } from '../../entities/session/api/gate';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';

/** Sign in (or, for a signed-in account, connect Telegram) by confirming in the bot. */
export function TelegramLogin({ label }: { label?: string }) {
  const t = useT();
  const start = useStartBotLogin();
  const poll = useBotLoginPoll(start.data?.pollToken ?? null);
  const status = poll.data?.status;
  const error = start.error instanceof ApiError ? translateError(t, start.error.code, start.error.status) : null;

  if (start.data && status !== 'expired' && status !== 'taken' && status !== 'ok') {
    return (
      <div className="tglogin">
        <p>{t('tglogin.step')}</p>
        <div className="tglogin__digits" aria-label={t('tglogin.code')}>
          {start.data.digits}
        </div>
        <Button type="primary" size="large" block icon={<SendOutlined />} href={start.data.url} target="_blank" rel="noopener noreferrer">
          {t('tglogin.openBot')}
        </Button>
        <p className="tglogin__wait">{t('tglogin.waiting')}</p>
      </div>
    );
  }

  return (
    <div>
      {status === 'expired' && <Alert type="warning" showIcon title={t('tglogin.expired')} style={{ marginBottom: 12 }} />}
      {status === 'taken' && <Alert type="error" showIcon title={t('tglogin.taken')} style={{ marginBottom: 12 }} />}
      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
      <Button size="large" block icon={<SendOutlined />} loading={start.isPending} onClick={() => start.mutate()}>
        {label ?? t('tglogin.button')}
      </Button>
    </div>
  );
}
