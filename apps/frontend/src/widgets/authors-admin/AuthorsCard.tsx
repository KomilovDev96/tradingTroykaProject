import { useState } from 'react';
import { App, Avatar, Button, Card, Popconfirm, Select, Space, Typography } from 'antd';
import {
  useAuthorsQuery,
  useDeleteAuthor,
  useSaveAssignments,
  type AuthorDTO,
} from '../../entities/author/api/authors';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { useT } from '../../shared/i18n';
import { ItemList } from '../../shared/ui/ItemList';
import { AuthorForm, authorInitials as initials } from '../author-form/AuthorForm';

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
