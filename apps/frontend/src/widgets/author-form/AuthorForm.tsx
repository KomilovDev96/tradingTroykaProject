import { useState } from 'react';
import { App, Avatar, Button, Form, Input, Modal, Space, Typography } from 'antd';
import {
  SOCIAL_KEYS,
  useCreateAuthor,
  useUpdateAuthor,
  type AuthorDTO,
  type AuthorInput,
  type SocialKey,
} from '../../entities/author/api/authors';
import { useT } from '../../shared/i18n';
import { normalizeSocial } from '../../shared/lib/socials';
import { SOCIAL_ICONS, SOCIAL_LABEL } from '../author-socials/SocialLinks';

export const BIO_MAX = 160;
export const ABOUT_MAX = 1000;

export const authorInitials = (name: string) => name.trim().slice(0, 2).toUpperCase() || '?';

/** Square 128px JPEG data URL: small enough to live in the database. */
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const side = Math.min(img.width, img.height);
      canvas.getContext('2d')?.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('bad image'));
    };
    img.src = url;
  });
}

type FormValues = { name: string; bio?: string; about?: string; color: string; socials?: Partial<Record<SocialKey, string>> };

const HANDLE_KEYS: SocialKey[] = ['telegram', 'instagram', 'x'];

/**
 * Create/edit dialog for an author: avatar, name, short description, longer "about" text and social networks.
 * Used by the admin card and by the author page (super admin only: the backend enforces it too).
 * `author`: null = closed, 'new' = create, a DTO = edit.
 */
export function AuthorForm({ author, onClose }: { author: AuthorDTO | 'new' | null; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const create = useCreateAuthor();
  const update = useUpdateAuthor();
  const [form] = Form.useForm<FormValues>();
  const [avatar, setAvatar] = useState<string | null>(null);
  const editing = author && author !== 'new' ? author : null;
  const color: string = Form.useWatch('color', form) ?? editing?.color ?? '#1677ff';
  const name: string = Form.useWatch('name', form) ?? editing?.name ?? '';

  const submit = async (values: FormValues) => {
    const socials: Partial<Record<SocialKey, string>> = {};
    for (const k of SOCIAL_KEYS) {
      const url = normalizeSocial(k, values.socials?.[k] ?? '');
      if (url) socials[k] = url;
    }
    const body: AuthorInput = { name: values.name, bio: values.bio ?? '', about: values.about ?? '', socials, color: values.color, avatar };
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...body });
      else await create.mutateAsync(body);
      message.success(t('authors.saved'));
      onClose();
    } catch {
      message.error(t('authors.failed'));
    }
  };

  return (
    <Modal
      open={author !== null}
      title={editing ? t('authors.edit') : t('authors.add')}
      okText={t('authors.save')}
      cancelText={t('authors.cancel')}
      confirmLoading={create.isPending || update.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingInline: 2 } }}
      afterOpenChange={(open) => {
        if (open) {
          form.setFieldsValue({
            name: editing?.name ?? '',
            bio: editing?.bio ?? '',
            about: editing?.about ?? '',
            color: editing?.color ?? '#1677ff',
            socials: { ...(editing?.socials ?? {}) },
          });
          setAvatar(editing?.avatar ?? null);
        }
      }}
    >
      <Form form={form} layout="vertical" onFinish={submit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
          <Avatar size={72} src={avatar ?? undefined} style={{ background: color, fontWeight: 700 }}>
            {authorInitials(name)}
          </Avatar>
          <Space orientation="vertical" size={6}>
            <Typography.Text type="secondary">{t('authors.avatar')}</Typography.Text>
            <Space wrap>
              <Button size="small" onClick={() => document.getElementById('author-avatar-file')?.click()}>
                {t('authors.upload')}
              </Button>
              {avatar && (
                <Button size="small" onClick={() => setAvatar(null)}>
                  {t('authors.removeAvatar')}
                </Button>
              )}
            </Space>
            <input
              id="author-avatar-file"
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
        <Form.Item name="name" label={t('authors.name')} rules={[{ required: true, whitespace: true, max: 60 }]}>
          <Input maxLength={60} />
        </Form.Item>
        <Form.Item name="bio" label={t('authors.bio')} extra={t('authors.bioHint')} rules={[{ max: BIO_MAX }]}>
          <Input.TextArea rows={2} maxLength={BIO_MAX} showCount />
        </Form.Item>
        <Form.Item name="about" label={t('authors.about')} rules={[{ max: ABOUT_MAX }]}>
          <Input.TextArea rows={4} maxLength={ABOUT_MAX} showCount />
        </Form.Item>
        <Form.Item name="color" label={t('authors.color')}>
          <Input type="color" style={{ width: 64, padding: 2 }} />
        </Form.Item>
        <Typography.Title level={5} style={{ margin: '4px 0 2px' }}>
          {t('authors.socials')}
        </Typography.Title>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          {t('authors.socialsHint')}
        </Typography.Paragraph>
        {SOCIAL_KEYS.map((k) => (
          <Form.Item
            key={k}
            name={['socials', k]}
            label={t(SOCIAL_LABEL[k])}
            validateTrigger="onBlur"
            rules={[
              {
                validator: (_, v?: string) => (!v || normalizeSocial(k, v) !== null ? Promise.resolve() : Promise.reject(new Error(t('authors.socialInvalid')))),
              },
            ]}
          >
            <Input
              prefix={SOCIAL_ICONS[k]}
              maxLength={300}
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              placeholder={HANDLE_KEYS.includes(k) ? '@handle / https://…' : 'https://…'}
            />
          </Form.Item>
        ))}
      </Form>
    </Modal>
  );
}
