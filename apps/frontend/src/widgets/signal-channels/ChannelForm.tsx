import { ArrowLeftOutlined, BellOutlined, FieldTimeOutlined, FileTextOutlined, GlobalOutlined, LineChartOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { App, Button, Form, Input, Segmented, Select, Switch, Tag } from 'antd';
import { useCreateChannel, usePreviewSignal, useUpdateChannel, type ChannelEvent, type ChannelLanguage, type MessageField, type ProgressStage, type SignalChannel, type SignalsState } from '../../entities/signals/api/signals';
import { strategyHex, strategyNameKey } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { ChipPicker } from './ChipPicker';
import { errorText } from './errorText';
import { MessagePreview } from './MessagePreview';
import { ReportsGrid } from './ReportsGrid';
import { Section } from './Section';

const DEFAULT_EVENTS: ChannelEvent[] = ['target', 'close', 'daily', 'weekly', 'monthly'];
const FOLLOW: ChannelEvent[] = ['target', 'stop', 'close'];
const FIELDS: MessageField[] = ['chart', 'explain', 'stop', 'targets', 'time', 'disclaimer'];
const STAGES: ProgressStage[] = ['early', 'start', 'prepare', 'soon'];

interface Values {
  chatId: string;
  language: ChannelLanguage;
  strategies: string[];
  symbols: string[];
  events: ChannelEvent[];
  fields: MessageField[];
  reportHour: number;
  progressOn: boolean;
  progressStages: ProgressStage[];
  progressStrategies: string[];
}

/** The follow-up events of a signal as chips; the report events in the same value pass through untouched. */
function FollowPicker({ value = [], onChange }: { value?: ChannelEvent[]; onChange?: (next: ChannelEvent[]) => void }) {
  const t = useT();
  return (
    <ChipPicker<ChannelEvent>
      value={value.filter((e) => FOLLOW.includes(e))}
      onChange={(picked) => onChange?.([...value.filter((e) => !FOLLOW.includes(e)), ...picked])}
      options={FOLLOW.map((id) => ({ value: id, label: t(`signals.event.${id}` as const) }))}
    />
  );
}

/** Connect a channel or group, or change what it receives: the settings, with the example post beside them. `channel`: null = a new one. */
export function ChannelForm({ channel, state, onClose }: { channel: SignalChannel | null; state: SignalsState; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const create = useCreateChannel();
  const update = useUpdateChannel();
  const preview = usePreviewSignal();
  const events = Form.useWatch('events', form);
  const progressOn = Form.useWatch('progressOn', form);
  const pickedStrategies = Form.useWatch('strategies', form) ?? [];
  const pickedSymbols = Form.useWatch('symbols', form) ?? [];
  // Read once: the list is refetched in the background and must not overwrite what is being typed.
  const initial: Values = channel
    ? { chatId: channel.chatId, language: channel.language, strategies: channel.strategies, symbols: channel.symbols, events: channel.events, fields: channel.fields, reportHour: channel.reportHour, progressOn: channel.progressOn, progressStages: channel.progressStages, progressStrategies: channel.progressStrategies }
    : { chatId: '', language: 'uz', strategies: [], symbols: [], events: DEFAULT_EVENTS, fields: FIELDS, reportHour: 6, progressOn: false, progressStages: STAGES, progressStrategies: [] };

  const submit = async ({ chatId, ...values }: Values) => {
    try {
      if (channel) await update.mutateAsync({ id: channel.id, ...values });
      else await create.mutateAsync({ chatId: chatId.trim(), ...values });
      message.success(t('signals.saved'));
      onClose();
    } catch (e) {
      message.error(errorText(t, e), 6);
    }
  };

  const showExample = async () => {
    try {
      const { language, strategies, symbols, fields } = await form.validateFields(['language', 'strategies', 'symbols', 'fields']).then(() => form.getFieldsValue(true) as Values);
      await preview.mutateAsync({ language, strategies, symbols, fields });
    } catch (e) {
      // A validation failure is already shown under its field.
      if (!(e && typeof e === 'object' && 'errorFields' in e)) message.error(errorText(t, e), 6);
    }
  };

  const known = new Set(state.channels.map((c) => c.chatId));
  const seen = state.seenChats.filter((c) => !known.has(c.id));
  const required = [{ required: true, type: 'array' as const, min: 1, message: t('signals.required') }];

  return (
    <div className="cf">
      <div className="cf__top">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={onClose}>
          {t('signals.back')}
        </Button>
      </div>

      <div className="hero hero--ok" style={{ marginBottom: 20 }}>
        <span className="hero__icon">{channel ? channel.title.trim().slice(0, 2).toUpperCase() : <PlusOutlined />}</span>
        <div className="hero__text">
          <strong>{channel ? channel.title : t('signals.add')}</strong>
          <span>{channel ? channel.chatId : t('signals.chatHint')}</span>
        </div>
        <span className="hero__pill">
          {t('signals.strategies')}: {pickedStrategies.length} · {t('signals.pairs')}: {pickedSymbols.length}
        </span>
      </div>

      <div className="cf__layout">
        <Form form={form} initialValues={initial} layout="vertical" onFinish={(v) => void submit(v)} requiredMark={false} className="cf__form">
          <Section icon={<GlobalOutlined />} title={t('signals.secChannel')} hint={channel ? undefined : t('signals.chatHint')}>
            {!channel && (
              <>
                <Form.Item name="chatId" rules={[{ required: true, message: t('signals.required') }]}>
                  <Input size="large" placeholder="@kanal_nomi" maxLength={64} />
                </Form.Item>
                {seen.length > 0 && (
                  <div className="cf__seen">
                    {seen.map((c) => (
                      <Tag.CheckableTag key={c.id} checked={false} onChange={() => form.setFieldsValue({ chatId: c.id })}>
                        + {c.title}
                      </Tag.CheckableTag>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="cf__label">{t('signals.language')}</div>
            <Form.Item name="language" style={{ marginBottom: 0 }}>
              <Segmented
                options={[
                  { value: 'uz', label: 'Özbekça' },
                  { value: 'ru', label: 'Русский' },
                ]}
              />
            </Form.Item>
          </Section>

          <Section icon={<LineChartOutlined />} title={t('signals.secWhat')}>
            <div className="cf__label">{t('signals.strategies')}</div>
            <Form.Item name="strategies" rules={required}>
              <ChipPicker bulk options={state.strategies.map((id) => ({ value: id, label: t(strategyNameKey(id)), color: strategyHex(id) }))} />
            </Form.Item>
            <div className="cf__label">
              {t('signals.pairs')} <span>{t('signals.pairsHint')}</span>
            </div>
            <Form.Item name="symbols" rules={required} style={{ marginBottom: 0 }}>
              <ChipPicker bulk options={state.instruments.map((i) => ({ value: i.id, label: i.name }))} />
            </Form.Item>
          </Section>

          <Section icon={<ThunderboltOutlined />} title={t('signals.secSignals')} hint={t('signals.followHint')}>
            <Form.Item name="events" style={{ marginBottom: 0 }}>
              <FollowPicker />
            </Form.Item>
          </Section>

          <Section icon={<BellOutlined />} title={t('signals.secReports')} hint={t('signals.reportsAllHint2')}>
            <ReportsGrid value={events} onChange={(next) => form.setFieldValue('events', next)} />
            <div className="cf__hourrow">
              <div className="cf__label" style={{ margin: 0 }}>
                {t('signals.reportHour')}
              </div>
              <Form.Item name="reportHour" noStyle>
                <Select style={{ width: 110 }} options={Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: `${String(hour).padStart(2, '0')}:00` }))} />
              </Form.Item>
              <Button size="small" onClick={() => form.setFieldsValue({ events: [...(events ?? []).filter((e) => FOLLOW.includes(e)), 'daily', 'weekly', 'monthly'], reportHour: 6 })}>
                {t('signals.reportsDefault')}
              </Button>
            </div>
          </Section>

          <Section icon={<FieldTimeOutlined />} title={t('signals.secProgress')} hint={t('signals.progressHint')}>
            <Form.Item name="progressOn" valuePropName="checked" style={{ marginBottom: 12 }}>
              <Switch checkedChildren={t('signals.on')} unCheckedChildren={t('signals.off')} />
            </Form.Item>
            <div style={{ opacity: progressOn ? 1 : 0.45, pointerEvents: progressOn ? undefined : 'none' }}>
              <Form.Item name="progressStages" style={{ marginBottom: 8 }}>
                <ChipPicker<ProgressStage> options={STAGES.map((id) => ({ value: id, label: t(`signals.progress.${id}` as const) }))} />
              </Form.Item>
              <div className="cf__label">{t('signals.progressStrategies')}</div>
              <Form.Item name="progressStrategies" style={{ marginBottom: 8 }}>
                <ChipPicker bulk options={pickedStrategies.map((id) => ({ value: id, label: t(strategyNameKey(id)), color: strategyHex(id) }))} />
              </Form.Item>
              <p className="cf__note">{t('signals.progressNote')}</p>
            </div>
          </Section>

          <Section icon={<FileTextOutlined />} title={t('signals.secPost')} hint={t('signals.fieldsHint')}>
            <Form.Item name="fields" style={{ marginBottom: 0 }}>
              <ChipPicker<MessageField> options={FIELDS.map((id) => ({ value: id, label: t(`signals.field.${id}` as const) }))} />
            </Form.Item>
          </Section>

          <div className="cf__bar">
            <Button onClick={onClose}>{t('signals.cancel')}</Button>
            <Button type="primary" size="large" loading={create.isPending || update.isPending} onClick={() => form.submit()}>
              {channel ? t('signals.save') : t('signals.connect')}
            </Button>
          </div>
        </Form>

        <aside className="cf__preview">
          <div className="cf__phone">
            <div className="tg-head">
              <span className="chan__avatar tg-head__av">{(channel?.title ?? 'TG').trim().slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{channel?.title ?? t('signals.add')}</strong>
                <span>{t('signals.previewTitle')}</span>
              </div>
            </div>
            <div className="tg-chat">
              {preview.data ? <MessagePreview text={preview.data.text} images={preview.data.images} /> : <div className="tg-empty">{t('signals.previewEmpty')}</div>}
            </div>
            <Button block type="primary" ghost loading={preview.isPending} onClick={() => void showExample()}>
              {t('signals.preview')}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
