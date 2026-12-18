import { useState } from 'react';
import { CheckCircleFilled, CloseCircleFilled, PictureOutlined } from '@ant-design/icons';
import { Empty, Pagination, Spin, Typography } from 'antd';
import { useHistoryQuery } from '../../entities/signals/api/history';
import { useT } from '../../shared/i18n';

const clock = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Super admin: everything the bot sent to channels and groups, delivered or refused. */
export function HistoryCard() {
  const t = useT();
  const [page, setPage] = useState(1);
  const [chatId, setChatId] = useState<string>();
  const { data, isLoading } = useHistoryQuery(page, chatId);
  const title = (id: string) => data?.channels.find((c) => c.chatId === id)?.title ?? id;
  const choose = (id: string | undefined) => {
    setChatId(id);
    setPage(1);
  };

  return (
    <div className="cf__form">
      <div className="hist__bar">
        <div className="pick__chips">
          <button type="button" aria-pressed={!chatId} className={`pick__chip${!chatId ? ' is-on' : ''}`} onClick={() => choose(undefined)}>
            {t('history.allChannels')}
          </button>
          {data?.channels.map((c) => (
            <button key={c.chatId} type="button" aria-pressed={chatId === c.chatId} className={`pick__chip${chatId === c.chatId ? ' is-on' : ''}`} onClick={() => choose(c.chatId)}>
              {c.title}
            </button>
          ))}
        </div>
        {data && <span className="hist__total">{t('history.total', { n: data.total })}</span>}
      </div>

      {isLoading && !data ? (
        <Spin />
      ) : data?.items.length ? (
        <ul className="feed">
          {data.items.map((m) => (
            <li key={m.id} className={`feed__item feed__item--${m.error ? 'bad' : 'ok'}`}>
              <div className="feed__head">
                {m.error ? <CloseCircleFilled style={{ color: 'var(--neg)' }} /> : <CheckCircleFilled style={{ color: 'var(--pos)' }} />}
                <strong>{title(m.chatId)}</strong>
                <span className="feed__chan">{clock(m.createdAt)}</span>
                {m.hasImage && (
                  <span className="feed__img">
                    <PictureOutlined /> {t('posts.image')}
                  </span>
                )}
              </div>
              <Typography.Paragraph ellipsis={{ rows: 3, expandable: 'collapsible', symbol: (open: boolean) => (open ? '▲' : '▼') }} className="feed__text" style={{ marginBottom: 0 }}>
                {m.text}
              </Typography.Paragraph>
              {m.error && <Typography.Text type="danger">{m.error}</Typography.Text>}
            </li>
          ))}
        </ul>
      ) : (
        <Empty description={t('history.empty')} />
      )}

      {data && data.total > data.size && <Pagination current={page} pageSize={data.size} total={data.total} onChange={setPage} showSizeChanger={false} align="center" />}
    </div>
  );
}
