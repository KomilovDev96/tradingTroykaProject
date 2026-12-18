import { Checkbox, Typography } from 'antd';
import type { ChannelEvent } from '../../entities/signals/api/signals';
import { useT } from '../../shared/i18n';

const PERIODS = ['daily', 'weekly', 'monthly'] as const;

/** The reports of a channel as a small table: per period, a message and/or an Excel file. Edits only those events; the others pass through. */
export function ReportsGrid({ value = [], onChange }: { value?: ChannelEvent[]; onChange?: (next: ChannelEvent[]) => void }) {
  const t = useT();
  const toggle = (event: ChannelEvent, on: boolean) => onChange?.(on ? [...new Set([...value, event])] : value.filter((e) => e !== event));
  return (
    <table className="reports-grid">
      <thead>
        <tr>
          <th />
          <th>{t('signals.repMessage')}</th>
          <th>{t('signals.repExcel')}</th>
          <th>{t('signals.repWhen')}</th>
        </tr>
      </thead>
      <tbody>
        {PERIODS.map((p) => (
          <tr key={p}>
            <td>{t(`signals.event.${p}` as const)}</td>
            <td>
              <Checkbox checked={value.includes(p)} onChange={(e) => toggle(p, e.target.checked)} aria-label={`${t(`signals.event.${p}` as const)} · ${t('signals.repMessage')}`} />
            </td>
            <td>
              <Checkbox checked={value.includes(`${p}Xlsx`)} onChange={(e) => toggle(`${p}Xlsx`, e.target.checked)} aria-label={`${t(`signals.event.${p}` as const)} · Excel`} />
            </td>
            <td className="reports-grid__when">{t(`signals.rep.when.${p}` as const)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const SIGNAL_EVENTS = ['target', 'stop', 'close'] as const;
export const REPORT_EVENTS: ChannelEvent[] = ['daily', 'weekly', 'monthly', 'dailyXlsx', 'weeklyXlsx', 'monthlyXlsx'];

/** All the extra events of a channel: what follows an entry, and the reports. One form value. */
export function EventsControl({ value = [], onChange }: { value?: ChannelEvent[]; onChange?: (next: ChannelEvent[]) => void }) {
  const t = useT();
  const follow = value.filter((e) => (SIGNAL_EVENTS as readonly string[]).includes(e));
  return (
    <div className="events-control">
      <Checkbox.Group
        className="signal-checks"
        value={follow}
        options={SIGNAL_EVENTS.map((id) => ({ value: id, label: t(`signals.event.${id}` as const) }))}
        onChange={(picked) => onChange?.([...value.filter((e) => !(SIGNAL_EVENTS as readonly string[]).includes(e)), ...(picked as ChannelEvent[])])}
      />
      <Typography.Text strong style={{ display: 'block', margin: '16px 0 4px' }}>
        {t('signals.reportsTitle')}
      </Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
        {t('signals.reportsAllHint2')}
      </Typography.Paragraph>
      <ReportsGrid value={value} onChange={onChange} />
    </div>
  );
}
