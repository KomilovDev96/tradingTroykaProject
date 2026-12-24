import { useState } from 'react';
import { DeleteOutlined, DownOutlined, EditOutlined, FieldTimeOutlined, FileExcelOutlined, MailOutlined, SendOutlined } from '@ant-design/icons';
import { Alert, Button, Dropdown, Popconfirm, Switch, Typography, type MenuProps } from 'antd';
import { useChannelLink, type ChannelEvent, type SendKind, type SignalChannel } from '../../entities/signals/api/signals';
import { strategyHex, strategyNameKey } from '../../entities/strategy/model/types';
import { ApiError } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';

const SEND_LABEL = {
  test: 'signals.send.test', sample: 'signals.send.sample', day: 'signals.send.day', week: 'signals.send.week', month: 'signals.send.month',
  dayXlsx: 'signals.sendXlsxDay', weekXlsx: 'signals.sendXlsxWeek', monthXlsx: 'signals.sendXlsxMonth',
} as const;

const PERIODS = [
  { event: 'daily', xlsx: 'dailyXlsx' },
  { event: 'weekly', xlsx: 'weeklyXlsx' },
  { event: 'monthly', xlsx: 'monthlyXlsx' },
] as const satisfies readonly { event: ChannelEvent; xlsx: ChannelEvent }[];
const FOLLOW = ['target', 'stop', 'close'] as const;
const SHOWN = 4;

interface Props {
  channel: SignalChannel;
  pairName: (id: string) => string;
  /** The kind being sent to this channel right now, if any. */
  sending: SendKind | null;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onSend: (kind: SendKind) => void;
}

/** A connected channel: who it is, what it receives, when the reports come, and what can be done with it. */
export function ChannelCard({ channel: c, pairName, sending, onToggle, onEdit, onDelete, onSend }: Props) {
  const t = useT();
  const [all, setAll] = useState(false);
  const link = useChannelLink();
  const strategies = all ? c.strategies : c.strategies.slice(0, SHOWN);
  const hidden = c.strategies.length - SHOWN;
  const hour = `${String(c.reportHour).padStart(2, '0')}:00`;

  const item = (kind: SendKind): NonNullable<MenuProps['items']>[number] => ({ key: kind, label: t(SEND_LABEL[kind]), onClick: () => onSend(kind) });
  const menu: MenuProps = {
    items: [
      { type: 'group', label: t('signals.groupCheck'), children: [item('test'), item('sample')] },
      { type: 'group', label: t('signals.groupReports'), children: [item('day'), item('week'), item('month')] },
      { type: 'group', label: t('signals.groupExcel'), children: [item('dayXlsx'), item('weekXlsx'), item('monthXlsx')] },
    ],
  };

  return (
    <li className={`chan${c.enabled ? '' : ' chan--off'}`}>
      <div className="chan__head">
        <span className="chan__avatar" aria-hidden>
          {c.title.trim().slice(0, 2).toUpperCase()}
        </span>
        <div className="chan__who">
          <strong className="chan__title">{c.title}</strong>
          <span className="chan__meta">
            <i className={`chan__dot${c.enabled ? ' chan__dot--on' : ''}`} />
            {c.enabled ? t('signals.statusOn') : t('signals.statusOff')}
            <span className="chan__lang">{c.language === 'ru' ? 'RU' : 'UZ'}</span>
          </span>
        </div>
        <Switch checked={c.enabled} aria-label={c.title} onChange={onToggle} />
      </div>

      <div className="chan__grid">
        <section className="chan__block chan__block--wide">
          <h4>
            {t('signals.strategies')} <b>{c.strategies.length}</b>
          </h4>
          <div className="chan__chips">
            {strategies.map((id) => (
              <span key={id} className="chan__chip">
                <i style={{ background: strategyHex(id) }} />
                {t(strategyNameKey(id))}
              </span>
            ))}
            {hidden > 0 && (
              <button type="button" className="chan__chip chan__chip--more" onClick={() => setAll(!all)}>
                {all ? t('signals.less') : t('signals.more', { n: hidden })}
              </button>
            )}
          </div>
          <h4 style={{ marginTop: 14 }}>
            {t('signals.pairs')} <b>{c.symbols.length}</b>
          </h4>
          <div className="chan__chips">
            {c.symbols.map((id) => (
              <span key={id} className="chan__chip chan__chip--pair">
                {pairName(id)}
              </span>
            ))}
          </div>
        </section>

        <section className="chan__block">
          <h4>{t('signals.cardSignals')}</h4>
          <ul className="chan__events">
            <li className="is-on">{t('signals.event.entry')}</li>
            {FOLLOW.map((e) => (
              <li key={e} className={c.events.includes(e) ? 'is-on' : ''}>
                {t(`signals.event.${e}` as const)}
              </li>
            ))}
          </ul>
        </section>

        <section className="chan__block">
          <h4>
            {t('signals.cardReports')} <span className="chan__hour">{hour}</span>
          </h4>
          <ul className="chan__reports">
            {PERIODS.map(({ event, xlsx }) => (
              <li key={event}>
                <span className="chan__rname">{t(`signals.event.${event}` as const)}</span>
                <span className={`chan__badge${c.events.includes(event) ? ' is-on' : ''}`} title={t('signals.repMessage')}>
                  <MailOutlined />
                </span>
                <span className={`chan__badge${c.events.includes(xlsx) ? ' is-on is-xlsx' : ''}`} title={t('signals.repExcel')}>
                  <FileExcelOutlined />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="chan__link">
        <h4>{t('signals.inviteLink')}</h4>
        {c.inviteLink ? (
          <Typography.Link href={c.inviteLink} target="_blank" rel="noreferrer" copyable={{ text: c.inviteLink }}>
            {c.inviteLink}
          </Typography.Link>
        ) : (
          <Button size="small" loading={link.isPending} onClick={() => link.mutate(c.id)}>
            {t('signals.getLink')}
          </Button>
        )}
        {link.error && <Alert type="error" showIcon title={link.error instanceof ApiError && link.error.detail ? link.error.detail : link.error.message} />}
      </div>

      {c.progressOn && (
        <div className="chan__progress">
          <FieldTimeOutlined /> {t('signals.cardProgress')}: {c.progressStages.map((s) => t(`signals.progress.${s}` as const)).join(' · ')}
        </div>
      )}

      {c.lastError && <Alert type="error" showIcon title={c.lastError} />}

      <div className="chan__actions">
        <Dropdown menu={menu} trigger={['click']}>
          <Button icon={<SendOutlined />} loading={sending !== null}>
            {t('signals.sendMenu')} <DownOutlined />
          </Button>
        </Dropdown>
        <Button type="primary" icon={<EditOutlined />} onClick={onEdit}>
          {t('signals.edit')}
        </Button>
        <Popconfirm title={t('signals.deleteConfirm')} okText={t('signals.delete')} cancelText={t('signals.cancel')} onConfirm={onDelete}>
          <Button danger type="text" icon={<DeleteOutlined />} aria-label={t('signals.delete')} className="chan__delete" />
        </Popconfirm>
      </div>
    </li>
  );
}
