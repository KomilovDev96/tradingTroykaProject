import { useState } from 'react';
import { Card, Select, Table, Tag, Typography } from 'antd';
import { useHistoryQuery, type BotMessage } from '../../entities/signals/api/history';
import { useT } from '../../shared/i18n';

const clock = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Super admin: everything the bot sent to channels and groups, delivered or refused. */
export function HistoryCard() {
  const t = useT();
  const [page, setPage] = useState(1);
  const [chatId, setChatId] = useState<string>();
  const { data, isLoading } = useHistoryQuery(page, chatId);
  const title = (id: string) => data?.channels.find((c) => c.chatId === id)?.title ?? id;

  return (
    <Card
      title={t('history.title')}
      extra={
        <Select
          allowClear
          placeholder={t('history.allChannels')}
          style={{ width: 200 }}
          value={chatId}
          onChange={(value) => { setChatId(value); setPage(1); }}
          options={data?.channels.map((c) => ({ value: c.chatId, label: c.title }))}
        />
      }
    >
      <Table<BotMessage>
        rowKey="id"
        size="small"
        loading={isLoading}
        dataSource={data?.items}
        scroll={{ x: 640 }}
        locale={{ emptyText: t('history.empty') }}
        pagination={{ current: page, pageSize: data?.size ?? 20, total: data?.total, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: t('history.time'), width: 130, render: (_, m) => clock(m.createdAt) },
          { title: t('history.channel'), width: 160, render: (_, m) => title(m.chatId) },
          {
            title: t('history.message'),
            render: (_, m) => (
              <>
                {m.hasImage && <Tag>{t('posts.image')}</Tag>}
                <Typography.Paragraph ellipsis={{ rows: 2, expandable: true, symbol: '…' }} style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {m.text}
                </Typography.Paragraph>
                {m.error && <Typography.Text type="danger">{m.error}</Typography.Text>}
              </>
            ),
          },
          { title: t('history.status'), width: 120, render: (_, m) => (m.error ? <Tag color="red">{t('posts.failed')}</Tag> : <Tag color="green">{t('signals.sent')}</Tag>) },
        ]}
      />
    </Card>
  );
}
