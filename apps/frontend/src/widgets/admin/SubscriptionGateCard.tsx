import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Select, Switch, Typography } from 'antd';
import { getJson, sendJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { errorText } from '../signal-channels/errorText';
import { Section } from '../signal-channels/Section';

interface Gate {
  on: boolean;
  channelId: string | null;
  botConfigured: boolean;
  channels: { id: string; title: string; inviteLink: string | null }[];
}

const KEY = ['admin', 'gate'] as const;

/** Super admin: whether clients need a subscription to use the app, and to which channel. */
export function SubscriptionGateCard() {
  const t = useT();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: () => getJson<Gate>('/api/admin/gate') });
  const save = useMutation({
    mutationFn: (v: { on: boolean; channelId: string | null }) => sendJson('PUT', '/api/admin/gate', v),
    onSuccess: () => void message.success(t('signals.saved')),
    onError: (e) => void message.error(errorText(t, e), 6),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  const [picked, setPicked] = useState<string | null>(null);
  const channelId = picked ?? data?.channelId ?? data?.channels[0]?.id ?? null;
  const channel = data?.channels.find((c) => c.id === channelId);

  return (
    <div className="cf__form">
      <div className={`hero hero--${data?.on ? 'ok' : 'none'}`}>
        <span className="hero__icon">TG</span>
        <div className="hero__text">
          <strong>{t('gateAdmin.title')}</strong>
          <span>{t('gateAdmin.intro')}</span>
        </div>
        <span className="hero__switch">
          <span className="hero__pill">{data?.on ? t('tgapp.on') : t('tgapp.off')}</span>
          <Switch checked={data?.on} disabled={!channelId} loading={!data || save.isPending} onChange={(on) => save.mutate({ on, channelId })} />
        </span>
      </div>
      {data && !data.botConfigured && <Alert type="warning" showIcon title={t('tgapp.disabled')} />}

      <Section n={1} title={t('gateAdmin.channel')} hint={t('gateAdmin.hint')}>
        <Select
          size="large"
          style={{ width: '100%' }}
          value={channelId ?? undefined}
          placeholder={t('gateAdmin.noChannels')}
          options={data?.channels.map((c) => ({ value: c.id, label: c.title }))}
          onChange={(id) => {
            setPicked(id);
            if (data?.on) save.mutate({ on: true, channelId: id });
          }}
        />
        {channel?.inviteLink && (
          <Typography.Link href={channel.inviteLink} target="_blank" rel="noreferrer" copyable={{ text: channel.inviteLink }}>
            {channel.inviteLink}
          </Typography.Link>
        )}
      </Section>
    </div>
  );
}
