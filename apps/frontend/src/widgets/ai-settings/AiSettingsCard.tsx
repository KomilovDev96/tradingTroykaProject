import { Alert, App, Button, Card, Form, Input, Popconfirm, Segmented, Space, Typography } from 'antd';
import { useState } from 'react';
import { useAiConfig, useDeleteAiKey, useSaveAiConfig, useTestAi, type AiConfigView, type AiTestResult } from '../../entities/ai/api/ai';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';

/** «По ключу»: just the project key — address, model and format are preset for doppitech.uz. */
const KEY_PRESET = { baseUrl: 'https://doppitech.uz/api/v1/ai', model: 'auto', authStyle: 'bearer', protocol: 'openai' } as const;
type Mode = 'key' | 'custom';

interface FormValues {
  apiKey: string;
  baseUrl: string;
  model: string;
  authStyle: AiConfigView['authStyle'];
  protocol: AiConfigView['protocol'];
}

/** Super admin: edit the AI key / endpoint / model and run a test request. The key is write-only. */
export function AiSettingsCard() {
  const t = useT();
  const { message } = App.useApp();
  const { data: config } = useAiConfig();
  const save = useSaveAiConfig();
  const deleteKey = useDeleteAiKey();
  const test = useTestAi();
  const [result, setResult] = useState<AiTestResult | null>(null);
  const [mode, setMode] = useState<Mode>(config && config.baseUrl === KEY_PRESET.baseUrl && config.protocol === 'openai' ? 'key' : config && config.configured ? 'custom' : 'key');
  const [form] = Form.useForm<FormValues>();

  if (!config) return null;

  const fail = (err: unknown) => message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t('aiSettings.saveFailed'));

  const onSave = async (values: FormValues) => {
    try {
      const apiKey = values.apiKey?.trim() || undefined;
      await save.mutateAsync(mode === 'key' ? { apiKey, ...KEY_PRESET } : { apiKey, baseUrl: values.baseUrl ?? '', model: values.model, authStyle: values.authStyle, protocol: values.protocol });
      form.setFieldValue('apiKey', '');
      setResult(null);
      message.success(t('aiSettings.saved'));
    } catch (err) {
      fail(err);
    }
  };

  const onTest = async () => {
    try {
      setResult(await test.mutateAsync());
    } catch (err) {
      fail(err);
    }
  };

  return (
    <Card title={t('aiSettings.title')}>
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          {config.configured ? t('aiSettings.current').replace('{key}', config.apiKeyMask ?? '') : t('aiSettings.noKey')}
        </Typography.Text>
        <Segmented
          value={mode}
          onChange={(v) => setMode(v as Mode)}
          options={[
            { value: 'key', label: t('aiSettings.modeKey') },
            { value: 'custom', label: t('aiSettings.modeCustom') },
          ]}
        />
        {mode === 'key' && <Typography.Text type="secondary">{t('aiSettings.modeKeyHint')}</Typography.Text>}
        <Form
          form={form}
          layout="vertical"
          onFinish={onSave}
          initialValues={{ apiKey: '', baseUrl: config.baseUrl, model: config.model, authStyle: config.authStyle, protocol: config.protocol }}
          onValuesChange={(changed: Partial<FormValues>) => {
            if (changed.protocol === 'openai') form.setFieldValue('authStyle', 'bearer');
          }}
        >
          <Form.Item name="apiKey" label={t('aiSettings.apiKey')} extra={t('aiSettings.apiKeyHint')}>
            <Input.Password autoComplete="off" placeholder={config.apiKeyMask ?? ''} />
          </Form.Item>
          {mode === 'custom' && (
            <>
          <Form.Item name="protocol" label={t('aiSettings.protocol')} extra={t('aiSettings.protocolHint')}>
            <Segmented
              options={[
                { value: 'anthropic', label: 'Anthropic (/v1/messages)' },
                { value: 'openai', label: 'OpenAI (doppitech.uz)' },
              ]}
            />
          </Form.Item>
          <Form.Item name="baseUrl" label={t('aiSettings.baseUrl')} extra={t('aiSettings.baseUrlHint')}>
            <Input autoComplete="off" placeholder="https://api.anthropic.com" />
          </Form.Item>
          <Form.Item name="model" label={t('aiSettings.model')} rules={[{ required: true }]}>
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item name="authStyle" label={t('aiSettings.authStyle')}>
            <Segmented
              options={[
                { value: 'x-api-key', label: 'x-api-key' },
                { value: 'bearer', label: 'Authorization: Bearer' },
              ]}
            />
          </Form.Item>
            </>
          )}
          <Space wrap>
            <Button type="primary" htmlType="submit" loading={save.isPending}>
              {t('aiSettings.save')}
            </Button>
            <Button onClick={onTest} loading={test.isPending} disabled={!config.configured}>
              {t('aiSettings.test')}
            </Button>
            {config.configured && (
              <Popconfirm title={t('aiSettings.deleteConfirm')} onConfirm={() => deleteKey.mutate()}>
                <Button danger loading={deleteKey.isPending}>
                  {t('aiSettings.deleteKey')}
                </Button>
              </Popconfirm>
            )}
          </Space>
        </Form>
        {result &&
          (result.ok ? (
            <Alert type="success" showIcon title={t('aiSettings.testOk').replace('{ms}', String(result.ms))} description={result.reply} />
          ) : (
            <Alert type="error" showIcon title={t('aiSettings.testFail')} description={result.error} />
          ))}
      </Space>
    </Card>
  );
}
