import { Alert, App, Button, Card, Checkbox, Form, Input, List, Popconfirm, Space, Switch, Typography } from 'antd';
import { useState } from 'react';
import {
  useDeleteTelegramToken,
  useSaveTelegram,
  useTelegram,
  useTelegramAction,
  useTelegramChats,
  type TelegramChat,
} from '../../entities/news/api/news';
import { useMarketStore } from '../../entities/market/model/store';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

interface FormValues {
  token: string;
  chatId: string;
  enabled: boolean;
  options: Array<'briefing' | 'events' | 'headlines'>;
}

/** Super admin: connect a Telegram bot and choose what it posts to the group. The token is write-only. */
export function TelegramCard() {
  const t = useT();
  const { message } = App.useApp();
  const timezone = useMarketStore((s) => s.timezone);
  const { data: config } = useTelegram();
  const save = useSaveTelegram();
  const deleteToken = useDeleteTelegramToken();
  const test = useTelegramAction('test');
  const sendBriefing = useTelegramAction('send-briefing');
  const sendHeadlines = useTelegramAction('send-headlines');
  const findChats = useTelegramChats();
  const [chats, setChats] = useState<TelegramChat[] | null>(null);
  const [form] = Form.useForm<FormValues>();

  if (!config) return null;

  const fail = (err: unknown) =>
    message.error(err instanceof ApiError ? (err.detail ?? translateError(t, err.code, err.status)) : t('telegram.failed'));

  const onSave = async (v: FormValues) => {
    try {
      await save.mutateAsync({
        token: v.token?.trim() || undefined,
        chatId: v.chatId ?? '',
        enabled: v.enabled,
        options: { briefing: v.options.includes('briefing'), events: v.options.includes('events'), headlines: v.options.includes('headlines') },
      });
      form.setFieldValue('token', '');
      message.success(t('telegram.saved'));
    } catch (err) {
      fail(err);
    }
  };

  const run = async (action: { mutateAsync: () => Promise<unknown> }) => {
    try {
      await action.mutateAsync();
      message.success(t('telegram.sent'));
    } catch (err) {
      fail(err);
    }
  };

  const onFind = async () => {
    try {
      setChats((await findChats.mutateAsync()).chats);
    } catch (err) {
      fail(err);
    }
  };

  const initialOptions = (Object.keys(config.options) as Array<keyof typeof config.options>).filter((k) => config.options[k]);

  return (
    <Card title={t('telegram.title')}>
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text type="secondary">{t('telegram.help')}</Typography.Text>
        <Typography.Text>
          {config.tokenMask ? t('telegram.currentToken').replace('{token}', config.tokenMask) : t('telegram.noToken')}
          {config.lastSentAt ? ` · ${t('telegram.lastSent')}: ${formatTime(config.lastSentAt, timezone)}` : ''}
        </Typography.Text>
        {config.lastError && <Alert type="warning" showIcon title={config.lastError} />}
        <Form form={form} layout="vertical" onFinish={onSave} initialValues={{ token: '', chatId: config.chatId, enabled: config.enabled, options: initialOptions }}>
          <Form.Item name="token" label={t('telegram.token')} extra={t('telegram.tokenHint')}>
            <Input.Password autoComplete="off" placeholder={config.tokenMask ?? '123456789:AA…'} />
          </Form.Item>
          <Form.Item name="chatId" label={t('telegram.chatId')} extra={t('telegram.chatIdHint')}>
            <Input autoComplete="off" placeholder="-1001234567890" />
          </Form.Item>
          <Form.Item name="options" label={t('telegram.what')}>
            <Checkbox.Group
              options={[
                { value: 'briefing', label: t('telegram.optBriefing') },
                { value: 'events', label: t('telegram.optEvents') },
                { value: 'headlines', label: t('telegram.optHeadlines') },
              ]}
            />
          </Form.Item>
          <Form.Item name="enabled" label={t('telegram.enabled')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Space wrap>
            <Button type="primary" htmlType="submit" loading={save.isPending}>{t('telegram.save')}</Button>
            <Button onClick={onFind} loading={findChats.isPending} disabled={!config.tokenMask}>{t('telegram.findChats')}</Button>
            <Button onClick={() => run(test)} loading={test.isPending} disabled={!config.configured}>{t('telegram.test')}</Button>
            <Button onClick={() => run(sendBriefing)} loading={sendBriefing.isPending} disabled={!config.configured}>{t('telegram.sendBriefing')}</Button>
            <Button onClick={() => run(sendHeadlines)} loading={sendHeadlines.isPending} disabled={!config.configured}>{t('telegram.sendHeadlines')}</Button>
            {config.tokenMask && (
              <Popconfirm title={t('telegram.deleteConfirm')} onConfirm={() => deleteToken.mutate()}>
                <Button danger loading={deleteToken.isPending}>{t('telegram.deleteToken')}</Button>
              </Popconfirm>
            )}
          </Space>
        </Form>
        {chats && (
          <List
            size="small"
            header={t('telegram.foundChats')}
            bordered
            dataSource={chats}
            locale={{ emptyText: t('telegram.noChats') }}
            renderItem={(chat) => (
              <List.Item
                actions={[
                  <Button key="use" size="small" onClick={() => form.setFieldValue('chatId', chat.id)}>
                    {t('telegram.useChat')}
                  </Button>,
                ]}
              >
                <Space wrap>
                  <Typography.Text strong>{chat.title}</Typography.Text>
                  <Typography.Text type="secondary">{chat.type} · {chat.id}</Typography.Text>
                </Space>
              </List.Item>
            )}
          />
        )}
      </Space>
    </Card>
  );
}
