import { Card, Col, Empty, Input, Row, Select, Space, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNews } from '../../entities/news/api/news';
import { useMarketStore } from '../../entities/market/model/store';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import { TelegramCard } from '../../widgets/telegram-settings/TelegramCard';
import { useT } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';
import { formatTime } from '../../shared/lib/time';
import { ItemList } from '../../shared/ui/ItemList';

/** News, the economic calendar and the Telegram bot — for the super admin. */
export function NewsPage() {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const { data } = useNews();
  const [source, setSource] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const sources = useMemo(() => [...new Set((data?.headlines ?? []).map((h) => h.source))].sort(), [data?.headlines]);
  const headlines = useMemo(
    () => (data?.headlines ?? []).filter((h) => (!source || h.source === source) && (!query || h.title.toLowerCase().includes(query.toLowerCase()))),
    [data?.headlines, source, query],
  );

  return (
    <Space orientation="vertical" size="large" className="page">
      <PageTitle>{t('nav.news')}</PageTitle>
      <BriefingCard showLists={false} />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card
            title={`${t('news.headlines')} (${headlines.length})`}
            extra={
              <Space wrap>
                <Select allowClear placeholder={t('news.allSources')} style={{ width: 170 }} value={source} onChange={setSource} options={sources.map((s) => ({ value: s, label: s }))} />
                <Input.Search allowClear placeholder={t('news.search')} style={{ width: 200 }} onChange={(e) => setQuery(e.target.value)} />
              </Space>
            }
          >
            <ItemList
              size="small"
              items={headlines}
              rowKey={(h) => `${h.time}-${h.title}`}
              emptyText={<Empty description={t('briefing.noHeadlines')} />}
              pagination={{ pageSize: 15, hideOnSinglePage: true }}
              renderItem={(h) => (
                <Space wrap>
                  <Typography.Text type="secondary">{formatTime(h.time, timezone)}</Typography.Text>
                  <Tag>{h.source}</Tag>
                  <Typography.Text>{h.title}</Typography.Text>
                </Space>
              )}
            />
            <Typography.Text type="secondary">{t('news.sourcesNote')}</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title={`${t('briefing.events')} (${data?.events.length ?? 0})`}>
            <ItemList
              size="small"
              items={data?.events ?? []}
              rowKey={(e) => `${e.time}-${e.title}`}
              emptyText={t('briefing.noEvents')}
              itemStyle={(e) => ({ opacity: e.time < now ? 0.5 : 1 })}
              renderItem={(e) => (
                  <Space orientation="vertical" size={2}>
                    <Space wrap>
                      <Tag color={e.impact === 'High' ? 'error' : 'warning'}>{e.impact}</Tag>
                      <Typography.Text strong>{e.title}</Typography.Text>
                    </Space>
                    <Typography.Text type="secondary">
                      {formatTime(e.time, timezone)}
                      {e.forecast ? ` · ${t('briefing.forecast')} ${e.forecast}` : ''}
                      {e.previous ? ` · ${t('briefing.previous')} ${e.previous}` : ''}
                    </Typography.Text>
                  </Space>
              )}
            />
          </Card>
        </Col>
      </Row>

      <TelegramCard />
    </Space>
  );
}
