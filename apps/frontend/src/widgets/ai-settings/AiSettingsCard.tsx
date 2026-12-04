import { Alert, App, Button, Collapse, Form, Input, Popconfirm, Space, Typography } from 'antd';
import { useState } from 'react';
import { useAiConfig, useDeleteAiKey, useSaveAiConfig, useTestAi, type AiTestResult } from '../../entities/ai/api/ai';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';

/** doppitech.uz gives one key; the address, model and request format are always the same. */
const PRESET = { baseUrl: 'https://doppitech.uz/api/v1/ai', model: 'auto', authStyle: 'bearer', protocol: 'openai' } as const;

/** Super admin: the AI key (write-only: the server only returns a mask) and a test request. */
export function AiSettingsCard() {
  const t = useT();
  const { message } = App.useApp();
  const { data: config } = useAiConfig();
  const save = useSaveAiConfig();
  const deleteKey = useDeleteAiKey();
  const test = useTestAi();
  const [result, setResult] = useState<AiTestResult | null>(null);
  const [form] = Form.useForm<{ apiKey: string }>();

  if (!config) return null;

  const fail = (err: unknown) => message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t('aiSettings.saveFailed'));

  const onSave = async ({ apiKey }: { apiKey: string }) => {
    try {
      await save.mutateAsync({ apiKey: apiKey?.trim() || undefined, ...PRESET });
      form.resetFields();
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
    <Collapse
      defaultActiveKey={config.configured ? [] : ['key']}
      items={[
        {
          key: 'key',
          label: (
            <Space wrap>
              {t('aiSettings.title')}
              <Typography.Text type="secondary">
                {config.configured ? t('aiSettings.current').replace('{key}', config.apiKeyMask ?? '') : t('aiSettings.noKey')}
              </Typography.Text>
            </Space>
          ),
          children: (
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Form form={form} layout="vertical" onFinish={onSave}>
          <Form.Item name="apiKey" label={t('aiSettings.apiKey')} extra={t('aiSettings.apiKeyHint')}>
            <Input.Password autoComplete="off" placeholder={config.apiKeyMask ?? ''} />
          </Form.Item>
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
          ),
        },
      ]}
    />
  );
}
