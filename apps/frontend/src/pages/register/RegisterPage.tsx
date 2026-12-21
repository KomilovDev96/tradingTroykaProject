import { Alert, Button, Checkbox, Divider, Form, Input } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { useRegister } from '../../entities/session/api/session';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';
import { checkPhoneInput, formatPhone } from '../../shared/lib/phone';
import { AuthCard } from '../../widgets/auth-card/AuthCard';
import { TelegramLogin } from '../../widgets/auth-card/TelegramLogin';

/** Same rules as the backend (src/auth/validation.ts), checked here first for instant feedback. */
const LATIN_NAME = /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/;
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$/;
const MIN_PASSWORD_LENGTH = 8;

export function RegisterPage() {
  const t = useT();
  const register = useRegister();
  const navigate = useNavigate();

  const onFinish = async (values: { name: string; login: string; email?: string; phone: string; password: string }) => {
    try {
      await register.mutateAsync({ ...values, name: values.name.trim(), login: values.login.trim(), email: values.email?.trim() || undefined, phone: values.phone.trim() });
      navigate('/', { replace: true });
    } catch {
      // shown below via register.error
    }
  };

  const error = register.error instanceof ApiError ? translateError(t, register.error.code, register.error.status) : null;

  return (
    <AuthCard title={t('auth.registerTitle')}>
      <TelegramLogin />
      <Divider plain>{t('tglogin.or')}</Divider>
      <Form layout="vertical" onFinish={onFinish} requiredMark={false} initialValues={{ phone: '+998 ' }}>
        <Form.Item
          name="name"
          label={t('auth.name')}
          rules={[
            { required: true, whitespace: true, message: t('auth.nameRequired') },
            {
              validator: (_, value?: string) => {
                const name = value?.trim() ?? '';
                return !name || (name.length >= 2 && name.length <= 50 && LATIN_NAME.test(name))
                  ? Promise.resolve()
                  : Promise.reject(new Error(t('error.NAME_INVALID')));
              },
            },
          ]}
        >
          <Input autoComplete="name" placeholder={t('auth.namePlaceholder')} />
        </Form.Item>
        <Form.Item
          name="login"
          label={t('auth.login')}
          extra={t('auth.loginHint')}
          rules={[
            { required: true, message: t('auth.loginRequired') },
            { pattern: LOGIN, message: t('error.LOGIN_INVALID') },
          ]}
        >
          <Input autoComplete="username" autoCapitalize="none" />
        </Form.Item>
        <Form.Item
          name="email"
          label={`${t('auth.email')} (${t('auth.optional')})`}
          rules={[{ type: 'email', message: t('error.EMAIL_INVALID') }]}
        >
          <Input type="email" autoComplete="email" inputMode="email" />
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
          <Input type="tel" autoComplete="tel" inputMode="tel" placeholder="+998 90 999 99 99" />
        </Form.Item>
        <Form.Item
          name="password"
          label={t('auth.password')}
          extra={t('auth.passwordHint')}
          rules={[
            { required: true, message: t('auth.passwordRequired') },
            { min: MIN_PASSWORD_LENGTH, message: t('error.PASSWORD_TOO_SHORT') },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="terms"
          valuePropName="checked"
          rules={[{ validator: (_, v?: boolean) => (v ? Promise.resolve() : Promise.reject(new Error(t('terms.required')))) }]}
        >
          <Checkbox>
            {t('terms.agree')} (<Link to="/terms" target="_blank">{t('terms.link')}</Link>)
          </Checkbox>
        </Form.Item>
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" block loading={register.isPending}>
          {t('auth.submitRegister')}
        </Button>
      </Form>

      <div style={{ marginTop: 16 }}>
        {t('auth.haveAccount')} <Link to="/login">{t('auth.loginTitle')}</Link>
      </div>
    </AuthCard>
  );
}
