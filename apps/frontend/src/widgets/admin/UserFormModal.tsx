import { App, Avatar, Button, Drawer, Form, Grid, Input, Space, Switch, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useCreateUser, useUpdateUser, type AdminUser, type UserInput } from '../../entities/admin/api/admin';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';
import { resizeImage } from '../../shared/lib/image';
import { checkPhoneInput, formatPhone } from '../../shared/lib/phone';

const LATIN_NAME = /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/;

/** Side panel from the right. Create (user = null) or edit an account. On edit an empty password keeps the current one. */
export function UserFormModal({ open, user, onClose }: { open: boolean; user: AdminUser | null; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const [form] = Form.useForm<UserInput>();
  const create = useCreateUser();
  const update = useUpdateUser();
  const isEdit = user !== null;
  const isPhone = !Grid.useBreakpoint().sm;
  const [avatar, setAvatar] = useState<string | null>(null);
  const name = Form.useWatch('name', form) ?? '';

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setAvatar(user?.avatar ?? null);
    if (user) form.setFieldsValue({ name: user.name, login: user.login, email: user.email ?? '', phone: user.phone ? formatPhone(user.phone) : '+998 ', analysisPaused: user.analysisPaused });
    else form.setFieldsValue({ phone: '+998 ' });
  }, [open, user, form]);

  const submit = async () => {
    const values = await form.validateFields();
    try {
      if (isEdit) {
        await update.mutateAsync({ id: user.id, ...values, avatar, password: values.password || undefined });
        message.success(t('admin.saved'));
      } else {
        await create.mutateAsync({ ...values, avatar });
        message.success(t('admin.created'));
      }
      onClose();
    } catch (err) {
      message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : String(err));
    }
  };

  return (
    <Drawer
      open={open}
      placement="right"
      size={isPhone ? '100%' : 440}
      title={isEdit ? t('admin.edit') : t('admin.create')}
      onClose={onClose}
      destroyOnHidden
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('admin.cancel')}</Button>
          <Button type="primary" loading={create.isPending || update.isPending} onClick={submit}>
            {t('admin.save')}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
        <Avatar size={72} src={avatar ?? undefined} style={{ flexShrink: 0, fontWeight: 700 }}>
          {name.trim().slice(0, 2).toUpperCase() || '?'}
        </Avatar>
        <Space orientation="vertical" size={6}>
          <Typography.Text type="secondary">
            {t('authors.avatar')} ({t('auth.optional')})
          </Typography.Text>
          <Space wrap>
            <Button size="small" onClick={() => document.getElementById('user-avatar-file')?.click()}>
              {t('authors.upload')}
            </Button>
            {avatar && (
              <Button size="small" onClick={() => setAvatar(null)}>
                {t('authors.removeAvatar')}
              </Button>
            )}
          </Space>
          <input
            id="user-avatar-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) setAvatar(await resizeImage(file).catch(() => null));
            }}
          />
        </Space>
      </div>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item
          name="name"
          label={t('auth.name')}
          rules={[
            { required: true, whitespace: true, message: t('auth.nameRequired') },
            {
              validator: (_, v?: string) =>
                !v?.trim() || LATIN_NAME.test(v.trim()) ? Promise.resolve() : Promise.reject(new Error(t('error.NAME_INVALID'))),
            },
          ]}
        >
          <Input placeholder={t('auth.namePlaceholder')} />
        </Form.Item>
        <Form.Item
          name="login"
          label={t('auth.login')}
          rules={[
            { required: true, message: t('auth.loginRequired') },
            { pattern: /^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$/, message: t('error.LOGIN_INVALID') },
          ]}
        >
          <Input autoCapitalize="none" />
        </Form.Item>
        <Form.Item
          name="email"
          label={`${t('auth.email')} (${t('auth.optional')})`}
          rules={[{ type: 'email', message: t('error.EMAIL_INVALID') }]}
        >
          <Input type="email" />
        </Form.Item>
        <Form.Item
          name="phone"
          label={t('auth.phone')}
          normalize={(v: string) => formatPhone(v)}
          rules={[
            {
              validator: (_, v?: string) => {
                const state = checkPhoneInput(v);
                return state === 'ok' ? Promise.resolve() : Promise.reject(new Error(t(state === 'empty' ? 'auth.phoneRequired' : 'error.PHONE_INVALID')));
              },
            },
          ]}
        >
          <Input type="tel" inputMode="tel" placeholder="+998 90 999 99 99" />
        </Form.Item>
        <Form.Item
          name="password"
          label={isEdit ? t('admin.newPassword') : t('auth.password')}
          extra={isEdit ? t('admin.newPasswordHint') : t('auth.passwordHint')}
          rules={[
            ...(isEdit ? [] : [{ required: true, message: t('auth.passwordRequired') }]),
            { min: 8, message: t('error.PASSWORD_TOO_SHORT') },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        {isEdit && (
          <Form.Item name="analysisPaused" label={t('admin.paused')} valuePropName="checked">
            <Switch />
          </Form.Item>
        )}
      </Form>
    </Drawer>
  );
}
