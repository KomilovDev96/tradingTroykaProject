import { useState } from 'react';
import { App, Button, Checkbox, Drawer, Form, Input, Segmented, Select, Space, Tag } from 'antd';
import { useCreateChannel, usePreviewSignal, useUpdateChannel, type ChannelEvent, type ChannelLanguage, type MessageField, type SignalChannel, type SignalsState } from '../../entities/signals/api/signals';
import { strategyNameKey } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { errorText } from './errorText';
import { MessagePreview } from './MessagePreview';

const EVENTS: ChannelEvent[] = ['target', 'stop', 'close', 'weekly', 'monthly'];
const DEFAULT_EVENTS: ChannelEvent[] = ['target', 'close', 'weekly', 'monthly'];
const FIELDS: MessageField[] = ['chart', 'stop', 'targets', 'time', 'disclaimer'];

interface Values {
  chatId: string;
  language: ChannelLanguage;
  strategies: string[];
  symbols: string[];
  events: ChannelEvent[];
  fields: MessageField[];
}

/** Right-side panel: connect a channel or group, or change what it receives. `channel`: null = closed, 'new' = connect. */
export function ChannelDrawer({ channel, state, onClose }: { channel: SignalChannel | 'new' | null; state: SignalsState | undefined; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const create = useCreateChannel();
  const update = useUpdateChannel();
  const preview = usePreviewSignal();
  const editing = channel && channel !== 'new' ? channel : null;

  // Kept while the panel slides out, so the content does not flash into the "new" form.
  const [shown, setShown] = useState<SignalChannel | null>(null);
  if (channel !== null && shown !== editing) setShown(editing);

  const fill = () => {
    form.resetFields();
    preview.reset();
    form.setFieldsValue(
      editing
        ? { chatId: editing.chatId, language: editing.language, strategies: editing.strategies, symbols: editing.symbols, events: editing.events, fields: editing.fields }
        : { chatId: '', language: 'uz', strategies: [], symbols: [], events: DEFAULT_EVENTS, fields: FIELDS },
    );
  };

  const submit = async ({ chatId, ...values }: Values) => {
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...values });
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

  const known = new Set(state?.channels.map((c) => c.chatId));
  const seen = state?.seenChats.filter((c) => !known.has(c.id)) ?? [];

  return (
    <Drawer
      title={shown ? shown.title : t('signals.add')}
      open={channel !== null}
      onClose={onClose}
      size={460}
      styles={{ wrapper: { maxWidth: '100vw' } }}
      forceRender
      afterOpenChange={(open) => open && fill()}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('signals.cancel')}</Button>
          <Button type="primary" loading={create.isPending || update.isPending} onClick={() => form.submit()}>
            {shown ? t('signals.save') : t('signals.connect')}
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical" onFinish={(v) => void submit(v)} requiredMark={false}>
        {!shown && (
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
          <Checkbox.Group className="signal-checks" options={(state?.strategies ?? []).map((id) => ({ value: id, label: t(strategyNameKey(id)) }))} />
        </Form.Item>
        <Form.Item name="symbols" label={t('signals.pairs')} extra={t('signals.pairsHint')} rules={[{ required: true, type: 'array', min: 1, message: t('signals.required') }]}>
          <Select mode="multiple" options={(state?.instruments ?? []).map((i) => ({ value: i.id, label: i.name }))} />
        </Form.Item>
        <Form.Item name="events" label={t('signals.events')} extra={t('signals.eventsHint')}>
          <Checkbox.Group className="signal-checks" options={EVENTS.map((id) => ({ value: id, label: t(`signals.event.${id}` as const) }))} />
        </Form.Item>
        <Form.Item name="fields" label={t('signals.fields')} extra={t('signals.fieldsHint')}>
          <Checkbox.Group className="signal-checks" options={FIELDS.map((id) => ({ value: id, label: t(`signals.field.${id}` as const) }))} />
        </Form.Item>
      </Form>
      <Button block loading={preview.isPending} onClick={() => void showExample()}>
        {t('signals.preview')}
      </Button>
      {preview.data && <MessagePreview text={preview.data.text} image={preview.data.image} />}
    </Drawer>
  );
}
