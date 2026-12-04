import { useState } from 'react';
import { App, Avatar, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Typography } from 'antd';
import {
  useAuthorsQuery,
  useCreateAuthor,
  useDeleteAuthor,
  useSaveAssignments,
  useUpdateAuthor,
  type AuthorDTO,
  type AuthorInput,
} from '../../entities/author/api/authors';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { useT } from '../../shared/i18n';
import { ItemList } from '../../shared/ui/ItemList';

const initials = (name: string) => name.trim().slice(0, 2).toUpperCase() || '?';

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

function AuthorForm({ author, onClose }: { author: AuthorDTO | 'new' | null; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const create = useCreateAuthor();
  const update = useUpdateAuthor();
  const [form] = Form.useForm<AuthorInput>();
  const [avatar, setAvatar] = useState<string | null>(null);
  const editing = author && author !== 'new' ? author : null;
  const color: string = Form.useWatch('color', form) ?? editing?.color ?? '#1677ff';
  const name: string = Form.useWatch('name', form) ?? editing?.name ?? '';

  const submit = async (values: AuthorInput) => {
    const body = { name: values.name, bio: values.bio ?? '', color: values.color, avatar };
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
      afterOpenChange={(open) => {
        if (open) {
          form.setFieldsValue({ name: editing?.name ?? '', bio: editing?.bio ?? '', color: editing?.color ?? '#1677ff' });
          setAvatar(editing?.avatar ?? null);
        }
      }}
    >
      <Form form={form} layout="vertical" onFinish={submit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
          <Avatar size={72} src={avatar ?? undefined} style={{ background: color, fontWeight: 700 }}>
            {initials(name)}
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
        <Form.Item name="bio" label={t('authors.bio')} rules={[{ max: 300 }]}>
          <Input.TextArea rows={3} maxLength={300} showCount />
        </Form.Item>
        <Form.Item name="color" label={t('authors.color')}>
          <Input type="color" style={{ width: 64, padding: 2 }} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** antd Select options must not have a null value, so "no author" is an empty string here. */
const NO_AUTHOR = '';

/** Super admin: create/edit authors (name, bio, avatar) and say whose each strategy is. */
export function AuthorsCard() {
  const t = useT();
  const { message } = App.useApp();
  const { data, isLoading } = useAuthorsQuery();
  const remove = useDeleteAuthor();
  const saveAssign = useSaveAssignments();
  const [editing, setEditing] = useState<AuthorDTO | 'new' | null>(null);
  const authors = data?.authors ?? [];
  const assignments = data?.assignments ?? {};

  const assign = async (strategyId: string, authorId: string | undefined) => {
    try {
      await saveAssign.mutateAsync({ ...assignments, [strategyId]: authorId });
      message.success(t('authors.saved'));
    } catch {
      message.error(t('authors.failed'));
    }
  };

  return (
    <Card
      title={t('authors.title')}
      extra={
        <Button type="primary" size="small" onClick={() => setEditing('new')}>
          {t('authors.add')}
        </Button>
      }
    >
      <Typography.Paragraph type="secondary">{t('authors.hint')}</Typography.Paragraph>
      <ItemList
        loading={isLoading}
        emptyText={t('authors.empty')}
        items={authors}
        rowKey={(a) => a.id}
        renderActions={(a) => (
          <Space>
            <Button size="small" onClick={() => setEditing(a)}>
              {t('authors.edit')}
            </Button>
            <Popconfirm title={t('authors.deleteConfirm')} onConfirm={() => remove.mutate(a.id)}>
              <Button size="small" danger>
                {t('authors.delete')}
              </Button>
            </Popconfirm>
          </Space>
        )}
        renderItem={(a) => (
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Avatar size={44} src={a.avatar ?? undefined} style={{ background: a.color, fontWeight: 700, flexShrink: 0 }}>
              {initials(a.name)}
            </Avatar>
            <div style={{ minWidth: 0 }}>
              <Typography.Text strong style={{ display: 'block' }}>{a.name}</Typography.Text>
              <Typography.Text type="secondary">{a.bio}</Typography.Text>
            </div>
          </div>
        )}
      />
      <Typography.Title level={5} style={{ marginTop: 16 }}>
        {t('authors.assignTitle')}
      </Typography.Title>
      <Space orientation="vertical" style={{ width: '100%' }}>
        {CATALOG.map((s) => (
          <div key={s.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Typography.Text>{t(s.nameKey)}</Typography.Text>
            <Select
              style={{ minWidth: 220 }}
              value={assignments[s.id] ?? NO_AUTHOR}
              onChange={(v) => assign(s.id, v === NO_AUTHOR ? undefined : v)}
              options={[{ value: NO_AUTHOR, label: t('authors.none') }, ...authors.map((a) => ({ value: a.id, label: a.name }))]}
            />
          </div>
        ))}
      </Space>
      <AuthorForm author={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}
