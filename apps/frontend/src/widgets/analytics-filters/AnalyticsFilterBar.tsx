import { useState } from 'react';
import { Avatar, Badge, Button, DatePicker, Drawer, Grid, Segmented } from 'antd';
import dayjs from 'dayjs';
import { CloseOutlined, FilterOutlined } from '@ant-design/icons';
import { DATE_PRESETS, DAY_FMT, type AnalyticsFilters, type DatePreset } from '../../features/analytics-filters/model/useAnalyticsFilters';
import { strategyHex, strategyNameKey } from '../../entities/strategy/model/types';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

const PRESET_KEY: Record<DatePreset, TranslationKey> = {
  today: 'af.today',
  '7d': 'af.d7',
  '30d': 'af.d30',
  '90d': 'af.d90',
  all: 'af.all',
  custom: 'af.custom',
};

const initials = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** Period label for the summary: preset name, or the actual dates for a custom / relative window. */
export function usePeriodLabel(f: AnalyticsFilters) {
  const t = useT();
  if (f.preset === 'custom' && f.custom) return `${dayjs(f.custom.from).format('DD.MM.YYYY')} — ${dayjs(f.custom.to).format('DD.MM.YYYY')}`;
  if (f.preset === 'all') return t('af.all');
  return `${t(PRESET_KEY[f.preset])} · ${formatTime(f.range.from, f.timezone, 'DD.MM')} — ${formatTime(f.range.to, f.timezone, 'DD.MM')}`;
}

function Controls({ f, phone }: { f: AnalyticsFilters; phone: boolean }) {
  const t = useT();
  const presetOptions = DATE_PRESETS.map((p) => ({ value: p as string, label: t(PRESET_KEY[p]) }));
  const pickerValue = f.custom ? ([dayjs(f.custom.from), dayjs(f.custom.to)] as [dayjs.Dayjs, dayjs.Dayjs]) : null;

  return (
    <>
      <div className="af__group">
        <div className="af__label">{t('af.author')}</div>
        <div className="chip-row" role="group" aria-label={t('af.author')}>
          <button type="button" className={`chip${f.author === null ? ' chip--on' : ''}`} aria-pressed={f.author === null} onClick={() => f.setAuthor(null)}>
            {t('af.allAuthors')}
          </button>
          {f.authors.map((a) => (
            <button key={a.id} type="button" className={`chip${f.author === a.id ? ' chip--on' : ''}`} aria-pressed={f.author === a.id} onClick={() => f.setAuthor(f.author === a.id ? null : a.id)}>
              <Avatar size={22} src={a.avatar ?? undefined} style={{ background: a.color, fontSize: 10, flexShrink: 0 }}>
                {initials(a.name)}
              </Avatar>
              {a.name}
            </button>
          ))}
        </div>
      </div>

      <div className="af__grid">
        <div className="af__group af__group--strategies">
          <div className="af__label">{t('af.strategies')}</div>
          <div className="chip-row chip-row--wrap" role="group" aria-label={t('af.strategies')}>
            <button type="button" className={`chip chip--plain${f.selected.length === 0 ? ' chip--on' : ''}`} aria-pressed={f.selected.length === 0} onClick={() => f.setStrategies([])}>
              {t('af.allStrategies')}
            </button>
            {f.strategyChoices.map((s) => {
              const on = f.selected.includes(s.id);
              return (
                <button key={s.id} type="button" className={`chip chip--plain${on ? ' chip--on' : ''}`} aria-pressed={on} onClick={() => f.setStrategies(on ? f.selected.filter((x) => x !== s.id) : [...f.selected, s.id])}>
                  <i className="af__dot" style={{ background: strategyHex(s.id) }} />
                  {t(strategyNameKey(s.id))}
                </button>
              );
            })}
          </div>
        </div>

        <div className="af__group af__group--period">
          <div className="af__label">{t('af.period')}</div>
          {phone ? (
            <div className="chip-row chip-row--wrap" role="group" aria-label={t('af.period')}>
              {presetOptions.map((o) => (
                <button key={o.value} type="button" className={`chip${f.preset === o.value ? ' chip--on' : ''}`} aria-pressed={f.preset === o.value} onClick={() => f.setPreset(o.value as DatePreset)}>
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <Segmented options={[...presetOptions, { value: '__custom', label: t('af.custom'), disabled: true, className: 'af__seg-custom' }]} value={f.preset === 'custom' ? '__custom' : f.preset} onChange={(v) => f.setPreset(v as DatePreset)} />
          )}
        </div>

        <div className="af__group af__group--range">
          <div className="af__label">{t('af.custom')}</div>
          <DatePicker.RangePicker
            style={{ width: '100%' }}
            size={phone ? 'large' : 'middle'}
            allowClear={false}
            value={pickerValue ?? undefined}
            disabledDate={(d) => d.isAfter(dayjs().tz(f.timezone), 'day')}
            onChange={(r) => {
              if (r?.[0] && r?.[1]) f.setCustomRange(r[0].format(DAY_FMT), r[1].format(DAY_FMT));
            }}
          />
        </div>
      </div>
    </>
  );
}

/** One line: who / what / when is currently shown (kept short so the sticky bar stays low). */
function Summary({ f }: { f: AnalyticsFilters }) {
  const t = useT();
  const period = usePeriodLabel(f);
  const author = f.authors.find((a) => a.id === f.author);
  const strategies = f.selected.length > 0 ? f.selected.map((id) => t(strategyNameKey(id))).join(', ') : author ? t('af.authorStrategies') : t('af.allStrategies');
  const text = [author?.name ?? t('af.allAuthors'), strategies, period].join(' · ');
  return (
    <div className="af__summary" aria-live="polite" title={text}>
      <span className="af__summary-label">{t('af.shown')}</span>
      <span className="af__summary-text">{text}</span>
    </div>
  );
}

/** Sticky filter bar; on phones it collapses to a «Фильтры» button (with active count) that opens a bottom drawer. */
export function AnalyticsFilterBar({ filters: f }: { filters: AnalyticsFilters }) {
  const t = useT();
  const screens = Grid.useBreakpoint();
  const phone = !screens.md;
  const [open, setOpen] = useState(false);

  return (
    <div className="af">
      {phone ? (
        <>
          <div className="af__phone-row">
            <Badge count={f.activeCount} offset={[-6, 6]}>
              <Button size="large" icon={<FilterOutlined />} onClick={() => setOpen(true)} aria-label={t('af.title')} style={{ minHeight: 44 }}>
                {t('af.title')}
              </Button>
            </Badge>
            {f.activeCount > 0 && (
              <Button size="large" type="text" icon={<CloseOutlined />} onClick={f.reset} style={{ minHeight: 44 }}>
                {t('af.reset')}
              </Button>
            )}
          </div>
          <Summary f={f} />
          <Drawer
            placement="bottom"
            open={open}
            onClose={() => setOpen(false)}
            title={t('af.title')}
            size="auto"
            styles={{ body: { paddingBottom: 8 } }}
            footer={
              <div className="af__drawer-footer">
                <Button size="large" onClick={f.reset} disabled={f.activeCount === 0} style={{ minHeight: 44 }}>{t('af.reset')}</Button>
                <Button size="large" type="primary" onClick={() => setOpen(false)} style={{ minHeight: 44 }}>{t('af.done')}</Button>
              </div>
            }
          >
            <div className="af__body"><Controls f={f} phone /></div>
          </Drawer>
        </>
      ) : (
        <>
          <div className="af__body"><Controls f={f} phone={false} /></div>
          <div className="af__bottom">
            <Summary f={f} />
            <Button onClick={f.reset} disabled={f.activeCount === 0} icon={<CloseOutlined />}>
              {t('af.reset')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
