import { useState } from 'react';
import { ClockCircleOutlined, DeleteOutlined, EditOutlined, PictureOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';
import { Alert, App, Button, Empty, Input, Popconfirm, Segmented } from 'antd';
import { useCreatePost, useDeletePost, usePostsQuery, type ChannelPost } from '../../entities/signals/api/posts';
import { useSignalsQuery } from '../../entities/signals/api/signals';
import { useT } from '../../shared/i18n';
import { errorText } from './errorText';
import { Section } from './Section';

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
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [time, setTime] = useState('');
  const target = channelId ?? channels[0]?.id;
  const limit = image ? 1024 : 4096;
  const scheduled = when === 'later' && time !== '';

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) return void message.error(t('posts.imageTooBig'));
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    try {
      await create.mutateAsync({ channelId: target!, text, image, sendAt: scheduled ? `${time}:00${ZONE}` : null });
      message.success(t(scheduled ? 'posts.scheduled' : 'signals.sent'));
      setText('');
      setImage(null);
      setTime('');
      setWhen('now');
    } catch (e) {
      message.error(errorText(t, e), 6);
    }
  };

  const status = (p: ChannelPost) => (p.error ? { key: 'bad', label: t('posts.failed') } : p.sentAt ? { key: 'ok', label: t('signals.sent') } : { key: 'wait', label: t('posts.waiting') });
  const channelTitle = channels.find((c) => c.id === target)?.title ?? '';

  if (channels.length === 0) return <Empty description={t('signals.empty')} />;

  return (
    <div className="cf">
      <div className="cf__layout">
        <div className="cf__form">
          <Section icon={<SendOutlined />} title={t('posts.secWhere')}>
            <div className="pick__chips">
              {channels.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === target} className={`pick__chip${c.id === target ? ' is-on' : ''}`} onClick={() => setChannelId(c.id)}>
                  {c.title}
                </button>
              ))}
            </div>
          </Section>

          <Section icon={<EditOutlined />} title={t('posts.secContent')}>
            <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('posts.text')} autoSize={{ minRows: 5, maxRows: 14 }} maxLength={limit} showCount />
            <div style={{ marginTop: 14 }}>
              {image ? (
                <div className="postimg">
                  <img src={image} alt="" />
                  <Button size="small" danger icon={<DeleteOutlined />} onClick={() => setImage(null)}>
                    {t('posts.removeImage')}
                  </Button>
                </div>
              ) : (
                <label className="dropzone">
                  <PictureOutlined />
                  <strong>{t('posts.pickImage')}</strong>
                  <span>{t('posts.pickImageHint')}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              )}
            </div>
          </Section>

          <Section icon={<ClockCircleOutlined />} title={t('posts.secWhen')} hint={when === 'later' ? t('posts.time') : undefined}>
            <Segmented
              value={when}
              onChange={(v) => { setWhen(v as 'now' | 'later'); if (v === 'now') setTime(''); }}
              options={[
                { value: 'now', label: t('posts.whenNow') },
                { value: 'later', label: t('posts.whenLater') },
              ]}
            />
            {when === 'later' && <Input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} style={{ display: 'block', maxWidth: 260, marginTop: 12, colorScheme: 'dark' }} />}
          </Section>

          <div className="cf__bar">
            <Button
              type="primary"
              size="large"
              icon={scheduled ? <ClockCircleOutlined /> : <SendOutlined />}
              loading={create.isPending}
              disabled={(!text.trim() && !image) || text.length > limit || (when === 'later' && !time)}
              onClick={() => void submit()}
            >
              {scheduled ? t('posts.schedule') : t('posts.sendNow')}
            </Button>
          </div>

          <Section icon={<PlusOutlined />} title={t('posts.list')}>
            {posts.length === 0 ? (
              <Empty description={t('posts.empty')} />
            ) : (
              <ul className="feed">
                {posts.map((p) => {
                  const s = status(p);
                  return (
                    <li key={p.id} className={`feed__item feed__item--${s.key}`}>
                      <div className="feed__head">
                        <span className={`feed__pill feed__pill--${s.key}`}>{s.label}</span>
                        <strong>{clock(p.sentAt ?? p.sendAt)}</strong>
                        <span className="feed__chan">{channels.find((c) => c.id === p.channelId)?.title}</span>
                        {p.hasImage && (
                          <span className="feed__img">
                            <PictureOutlined /> {t('posts.image')}
                          </span>
                        )}
                        <Popconfirm title={t('posts.deleteConfirm')} okText={t('signals.delete')} cancelText={t('signals.cancel')} onConfirm={() => remove.mutate(p.id)}>
                          <Button type="text" danger size="small" icon={<DeleteOutlined />} aria-label={t('signals.delete')} style={{ marginLeft: 'auto' }} />
                        </Popconfirm>
                      </div>
                      <p className="feed__text">{p.text}</p>
                      {p.error && <Alert type="error" showIcon title={p.error} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>

        <aside className="cf__preview">
          <div className="cf__phone">
            <div className="tg-head">
              <span className="chan__avatar tg-head__av">{channelTitle.slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{channelTitle}</strong>
                <span>{t('signals.previewTitle')}</span>
              </div>
            </div>
            <div className="tg-chat">
              {text.trim() || image ? (
                <div className="tg-bubble">
                  {image && <img src={image} alt="" />}
                  {text && <p>{text}</p>}
                </div>
              ) : (
                <div className="tg-empty">{t('posts.previewEmpty')}</div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
