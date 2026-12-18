import { useState } from 'react';
import { Alert, App, Button, Card, Empty, Input, Popconfirm, Select, Space, Spin, Typography } from 'antd';
import { useDeleteChannel, useSaveSignalToken, useSendToChannel, useSignalsQuery, useUpdateChannel, type SignalChannel } from '../../entities/signals/api/signals';
import { useT } from '../../shared/i18n';
import { ChannelCard } from './ChannelCard';
import { ChannelForm } from './ChannelForm';
import { REPORT_EVENTS, ReportsGrid } from './ReportsGrid';
import { errorText } from './errorText';

/** Super admin: the bot that posts signals and reports (`part` = 'bot'), or the channels and groups it posts to. */
export function SignalChannelsCard({ part }: { part: 'bot' | 'channels' }) {
  const t = useT();
  const { message } = App.useApp();
  const { data, isLoading } = useSignalsQuery();
  const update = useUpdateChannel();
  const remove = useDeleteChannel();
  const send = useSendToChannel();
  const saveToken = useSaveSignalToken();
  const [editing, setEditing] = useState<SignalChannel | 'new' | null>(null);
  const [token, setToken] = useState('');
  const [reports, setReports] = useState<SignalChannel['events']>(['daily', 'weekly', 'monthly']);
  const [reportHour, setReportHour] = useState(6);

  const run = async (p: Promise<unknown>, done?: string) => {
    try {
      await p;
      if (done) message.success(done);
      return true;
    } catch (e) {
      message.error(errorText(t, e), 6);
      return false;
    }
  };
  const save = async (value: string) => {
    if (await run(saveToken.mutateAsync(value), t('signals.saved'))) setToken('');
  };
  const applyReports = async () => {
    const list = data?.channels ?? [];
    if (list.length === 0) return void message.info(t('signals.reportsAllNone'));
    const ok = await run(
      Promise.all(
        list.map((c) =>
          update.mutateAsync({ id: c.id, reportHour, events: [...c.events.filter((e) => !REPORT_EVENTS.includes(e)), ...reports] }),
        ),
      ),
      t('signals.reportsAllDone', { n: list.length }),
    );
    return ok;
  };

  if (isLoading || !data) return <Spin />;
  const { bot, channels, instruments } = data;
  if (part === 'channels' && editing) {
    return <ChannelForm key={editing === 'new' ? 'new' : editing.id} channel={editing === 'new' ? null : editing} state={data} onClose={() => setEditing(null)} />;
  }
  const pairName = (id: string) => instruments.find((i) => i.id === id)?.name ?? id;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {part === 'bot' && (
      <Card title={t('signals.botTitle')}>
        <Alert
          showIcon
          type={bot.username ? 'success' : 'warning'}
          title={bot.username ? t('signals.botReady', { username: bot.username }) : bot.configured ? t('signals.botBroken') : t('signals.botMissing')}
          description={bot.own ? t('signals.botOwn', { token: bot.tokenMask ?? '' }) : bot.configured ? t('signals.botServer') : undefined}
          style={{ marginBottom: 16 }}
        />
        <Typography.Paragraph type="secondary">{t('signals.botHint')}</Typography.Paragraph>
        <Space.Compact style={{ width: '100%', maxWidth: 520 }}>
          <Input.Password value={token} onChange={(e) => setToken(e.target.value)} placeholder={t('signals.tokenPlaceholder')} autoComplete="new-password" />
          <Button type="primary" disabled={!token.trim()} loading={saveToken.isPending} onClick={() => void save(token.trim())}>
            {t('signals.save')}
          </Button>
        </Space.Compact>
        {bot.own && (
          <Popconfirm title={t('signals.tokenRemoveConfirm')} okText={t('signals.tokenRemove')} cancelText={t('signals.cancel')} onConfirm={() => void save('')}>
            <Button type="link" style={{ paddingInline: 0, display: 'block' }}>
              {t('signals.tokenRemove')}
            </Button>
          </Popconfirm>
        )}
      </Card>
      )}

      {part === 'bot' && (
      <Card title={t('signals.reportsAllTitle')}>
        <Typography.Paragraph type="secondary">{t('signals.reportsAllHint')} {t('signals.reportsAllHint2')}</Typography.Paragraph>
        <Space wrap size="large" align="center">
          <ReportsGrid value={reports} onChange={setReports} />
          <Select style={{ width: 110 }} value={reportHour} onChange={setReportHour} options={Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: `${String(hour).padStart(2, '0')}:00` }))} />
          <Popconfirm title={t('signals.reportsAllConfirm')} okText={t('signals.reportsAllApply')} cancelText={t('signals.cancel')} onConfirm={() => void applyReports()}>
            <Button type="primary" loading={update.isPending}>
              {t('signals.reportsAllApply')}
            </Button>
          </Popconfirm>
        </Space>
      </Card>
      )}

      {part === 'channels' && (
      <Card
        title={t('signals.channelsTitle')}
        extra={
          <Button type="primary" size="small" disabled={!bot.configured} onClick={() => setEditing('new')}>
            {t('signals.add')}
          </Button>
        }
      >
        <Typography.Paragraph type="secondary">{t('signals.channelsHint')}</Typography.Paragraph>
        {channels.length === 0 ? (
          <Empty description={t('signals.empty')} />
        ) : (
          <ul className="chan-list">
            {channels.map((c) => (
              <ChannelCard
                key={c.id}
                channel={c}
                pairName={pairName}
                sending={send.isPending && send.variables?.id === c.id ? send.variables.kind : null}
                onToggle={(enabled) => void run(update.mutateAsync({ id: c.id, enabled }))}
                onEdit={() => setEditing(c)}
                onDelete={() => void run(remove.mutateAsync(c.id))}
                onSend={(kind) => void run(send.mutateAsync({ id: c.id, kind }), t('signals.sent'))}
              />
            ))}
          </ul>
        )}
      </Card>
      )}
    </div>
  );
}
