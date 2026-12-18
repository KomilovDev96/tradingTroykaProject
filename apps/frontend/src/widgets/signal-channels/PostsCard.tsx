import { useState } from 'react';
import { Alert, App, Button, Card, Empty, Input, Popconfirm, Select, Space, Tag, Typography } from 'antd';
import { useCreatePost, useDeletePost, usePostsQuery, type ChannelPost } from '../../entities/signals/api/posts';
import { useSignalsQuery } from '../../entities/signals/api/signals';
import { useT } from '../../shared/i18n';
import { errorText } from './errorText';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** The times of the form and the list are Tashkent time, wherever the admin's computer is. */
const ZONE = '+05:00';
const clock = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Super admin: write a post by hand (text, picture) for a channel or group and choose when it goes out. */
export function PostsCard() {
  const t = useT();
  const { message } = App.useApp();
  const channels = useSignalsQuery().data?.channels ?? [];
  const posts = usePostsQuery().data?.posts ?? [];
  const create = useCreatePost();
  const remove = useDeletePost();
  const [channelId, setChannelId] = useState<string>();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [time, setTime] = useState('');
  const target = channelId ?? channels[0]?.id;
  const limit = image ? 1024 : 4096;

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) return void message.error(t('posts.imageTooBig'));
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    try {
      await create.mutateAsync({ channelId: target!, text, image, sendAt: time ? `${time}:00${ZONE}` : null });
      message.success(t(time ? 'posts.scheduled' : 'signals.sent'));
      setText('');
      setImage(null);
      setTime('');
    } catch (e) {
      message.error(errorText(t, e), 6);
    }
  };

  const state = (p: ChannelPost) =>
    p.error ? <Tag color="red">{t('posts.failed')}</Tag> : p.sentAt ? <Tag color="green">{t('signals.sent')}</Tag> : <Tag color="gold">{t('posts.waiting')}</Tag>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <Card title={t('posts.new')}>
        {channels.length === 0 ? (
          <Empty description={t('signals.empty')} />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
            <Select value={target} onChange={setChannelId} options={channels.map((c) => ({ value: c.id, label: c.title }))} />
            <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('posts.text')} autoSize={{ minRows: 4, maxRows: 14 }} maxLength={limit} showCount />
            <Space wrap>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              {image && <Button size="small" onClick={() => setImage(null)}>{t('posts.removeImage')}</Button>}
            </Space>
            {image && <img src={image} alt="" style={{ maxWidth: 320, borderRadius: 8 }} />}
            <div>
              <Typography.Text type="secondary">{t('posts.time')}</Typography.Text>
              <Input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} style={{ display: 'block', maxWidth: 260, marginTop: 4, colorScheme: 'dark' }} />
            </div>
            <Button type="primary" loading={create.isPending} disabled={(!text.trim() && !image) || text.length > limit} onClick={() => void submit()} style={{ alignSelf: 'flex-start' }}>
              {time ? t('posts.schedule') : t('posts.sendNow')}
            </Button>
          </div>
        )}
      </Card>

      <Card title={t('posts.list')}>
        {posts.length === 0 ? (
          <Empty description={t('posts.empty')} />
        ) : (
          <ul className="signal-rows">
            {posts.map((p) => (
              <li key={p.id} className="signal-row">
                <Space wrap>
                  {state(p)}
                  <Typography.Text strong>{clock(p.sentAt ?? p.sendAt)}</Typography.Text>
                  <Typography.Text type="secondary">{channels.find((c) => c.id === p.channelId)?.title}</Typography.Text>
                  {p.hasImage && <Tag>{t('posts.image')}</Tag>}
                </Space>
                <Typography.Paragraph ellipsis={{ rows: 3 }} style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{p.text}</Typography.Paragraph>
                {p.error && <Alert type="error" showIcon title={p.error} />}
                <Popconfirm title={t('posts.deleteConfirm')} okText={t('signals.delete')} cancelText={t('signals.cancel')} onConfirm={() => remove.mutate(p.id)}>
                  <Button size="small" danger style={{ alignSelf: 'flex-start' }}>{t('signals.delete')}</Button>
                </Popconfirm>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
