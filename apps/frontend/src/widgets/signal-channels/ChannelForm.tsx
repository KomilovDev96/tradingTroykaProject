import { App, Button, Checkbox, Card, Col, Empty, Form, Row, Input, Segmented, Select, Space, Tag } from 'antd';
import { useCreateChannel, usePreviewSignal, useUpdateChannel, type ChannelEvent, type ChannelLanguage, type MessageField, type SignalChannel, type SignalsState } from '../../entities/signals/api/signals';
import { strategyNameKey } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { errorText } from './errorText';
import { MessagePreview } from './MessagePreview';

const EVENTS: ChannelEvent[] = ['target', 'stop', 'close', 'daily', 'weekly', 'monthly'];
const DEFAULT_EVENTS: ChannelEvent[] = ['target', 'close', 'daily', 'weekly', 'monthly'];
const FIELDS: MessageField[] = ['chart', 'explain', 'stop', 'targets', 'time', 'disclaimer'];

interface Values {
  chatId: string;
  language: ChannelLanguage;
  strategies: string[];
  symbols: string[];
  events: ChannelEvent[];
  fields: MessageField[];
  reportHour: number;
}

/** Connect a channel or group, or change what it receives: the settings, with the example post beside them. `channel`: null = a new one. */
export function ChannelForm({ channel, state, onClose }: { channel: SignalChannel | null; state: SignalsState; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const create = useCreateChannel();
  const update = useUpdateChannel();
  const preview = usePreviewSignal();
  // Read once: the list is refetched in the background and must not overwrite what is being typed.
  const initial: Values = channel
    ? { chatId: channel.chatId, language: channel.language, strategies: channel.strategies, symbols: channel.symbols, events: channel.events, fields: channel.fields, reportHour: channel.reportHour }
    : { chatId: '', language: 'uz', strategies: [], symbols: [], events: DEFAULT_EVENTS, fields: FIELDS, reportHour: 6 };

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

  return (
    <Card
      title={channel ? channel.title : t('signals.add')}
      extra={
        <Space>
          <Button onClick={onClose}>{t('signals.cancel')}</Button>
          <Button type="primary" loading={create.isPending || update.isPending} onClick={() => form.submit()}>
            {channel ? t('signals.save') : t('signals.connect')}
          </Button>
        </Space>
      }
    >
      <Row gutter={[32, 24]}>
        <Col xs={24} lg={13}>
      <Form form={form} initialValues={initial} layout="vertical" onFinish={(v) => void submit(v)} requiredMark={false}>
        {!channel && (
          <>
            <Form.Item name="chatId" label={t('signals.chat')} extra={t('signals.chatHint')} rules={[{ required: true, message: t('signals.required') }]}>
              <Input placeholder="@kanal_nomi" maxLength={64} />
            </Form.Item>
            {seen.length > 0 && (
              <Space wrap style={{ marginTop: -8, marginBottom: 16 }}>
                {seen.map((c) => (
                  <Tag.CheckableTag key={c.id} checked={false} onChange={() => form.setFieldsValue({ chatId: c.id })}>
                    + {c.title}
                  </Tag.CheckableTag>
                ))}
              </Space>
            )}
          </>
        )}
        <Form.Item name="language" label={t('signals.language')}>
          <Segmented
            options={[
              { value: 'uz', label: 'Özbekça' },
              { value: 'ru', label: 'Русский' },
            ]}
          />
        </Form.Item>
        <Form.Item name="strategies" label={t('signals.strategies')} rules={[{ required: true, type: 'array', min: 1, message: t('signals.required') }]}>
          <Checkbox.Group className="signal-checks" options={(state.strategies).map((id) => ({ value: id, label: t(strategyNameKey(id)) }))} />
        </Form.Item>
        <Form.Item name="symbols" label={t('signals.pairs')} extra={t('signals.pairsHint')} rules={[{ required: true, type: 'array', min: 1, message: t('signals.required') }]}>
          <Select mode="multiple" options={(state.instruments).map((i) => ({ value: i.id, label: i.name }))} />
        </Form.Item>
        <Form.Item name="events" label={t('signals.events')} extra={t('signals.eventsHint')}>
          <Checkbox.Group className="signal-checks" options={EVENTS.map((id) => ({ value: id, label: t(`signals.event.${id}` as const) }))} />
        </Form.Item>
        <Button size="small" style={{ marginBottom: 16 }} onClick={() => form.setFieldsValue({ events: DEFAULT_EVENTS, reportHour: 6 })}>
          {t('signals.reportsDefault')}
        </Button>
        <Form.Item name="reportHour" label={t('signals.reportHour')}>
          <Select style={{ width: 120 }} options={Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: `${String(hour).padStart(2, '0')}:00` }))} />
        </Form.Item>
        <Form.Item name="fields" label={t('signals.fields')} extra={t('signals.fieldsHint')}>
          <Checkbox.Group className="signal-checks" options={FIELDS.map((id) => ({ value: id, label: t(`signals.field.${id}` as const) }))} />
        </Form.Item>
      </Form>
        </Col>
        <Col xs={24} lg={11}>
          <Button block loading={preview.isPending} onClick={() => void showExample()}>
            {t('signals.preview')}
          </Button>
          {preview.data ? <MessagePreview text={preview.data.text} images={preview.data.images} /> : <Empty description={t('signals.previewEmpty')} style={{ marginTop: 32 }} />}
        </Col>
      </Row>
    </Card>
  );
}
