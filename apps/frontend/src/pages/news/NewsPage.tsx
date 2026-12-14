import { Card, Col, Empty, Input, Row, Segmented, Select, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { useNews, type NewsCategory, type NewsLevel } from '../../entities/news/api/news';
import { useMarketStore } from '../../entities/market/model/store';
import { BriefingCard } from '../../widgets/ai-briefing/BriefingCard';
import { TelegramCard } from '../../widgets/telegram-settings/TelegramCard';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';
import { PageTitle } from '../../shared/ui/PageTitle';
import { ItemList } from '../../shared/ui/ItemList';
import { dayKey, eventLevel } from './newsModel';
import { EventRow, HeadlineRow } from './newsView';

const CATEGORIES: NewsCategory[] = ['rates', 'data', 'geo', 'metals', 'currency', 'crypto', 'other'];
const LEVELS: NewsLevel[] = ['high', 'medium', 'low'];

type Day = 'today' | 'yesterday' | 'all';

/** News by day, topic and strength, the economic calendar and the Telegram bot — for the super admin. */
export function NewsPage() {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const { data } = useNews();
  const [day, setDay] = useState<Day>('today');
  const [category, setCategory] = useState<NewsCategory | 'all'>('all');
  const [level, setLevel] = useState<NewsLevel | undefined>();
  const [pair, setPair] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const today = dayKey(now, timezone);
  const yesterday = dayKey(dayjs(now).subtract(1, 'day').valueOf(), timezone);
  const tomorrow = dayKey(dayjs(now).add(1, 'day').valueOf(), timezone);
  const headlines = data?.headlines ?? [];
  const events = data?.events ?? [];

  const inDay = headlines.filter((h) => day === 'all' || dayKey(h.time, timezone) === (day === 'today' ? today : yesterday));
  const matching = inDay.filter(
    (h) => (!level || h.level === level) && (!pair || h.pairs.includes(pair)) && (!query || h.title.toLowerCase().includes(query.toLowerCase())),
  );
  const shown = matching.filter((h) => category === 'all' || h.category === category);

  const todayEvents = events.filter((e) => dayKey(e.time, timezone) === today);
  const todayNews = headlines.filter((h) => dayKey(h.time, timezone) === today);
  const strongEvents = todayEvents.filter((e) => eventLevel(e) === 'high');
  const strongNews = todayNews.filter((h) => h.level === 'high' && (!pair || h.pairs.includes(pair))).slice(0, 4);
  const strongShownEvents = strongEvents.filter((e) => !pair || e.pairs.includes(pair));

  // How many strong items touch each pair today.
  const byPair = new Map<string, number>();
  for (const item of [...strongEvents, ...todayNews.filter((h) => h.level === 'high')]) {
    for (const p of item.pairs) byPair.set(p, (byPair.get(p) ?? 0) + 1);
  }
  const pairCounts = [...byPair.entries()].sort((a, b) => b[1] - a[1]);
  const pairOptions = [...new Set([...headlines, ...events].flatMap((x) => x.pairs))].sort();

  // The calendar follows the day tabs; "all" means everything from today on.
  const calendar = events.filter((e) => {
    const key = dayKey(e.time, timezone);
    const inTab = day === 'all' ? key >= today : key === (day === 'today' ? today : yesterday);
    return inTab && (!level || eventLevel(e) === level) && (!pair || e.pairs.includes(pair));
  });
  const calendarDays = [...new Set(calendar.map((e) => dayKey(e.time, timezone)))];
  const dayName = (key: string) =>
    key === today ? t('news.today') : key === tomorrow ? t('news.tomorrow') : key === yesterday ? t('news.yesterday') : dayjs(key).format('DD.MM');

  return (
    <Space orientation="vertical" size="large" className="page">
      <PageTitle>{t('nav.news')}</PageTitle>

      <Card title={t('news.strong')}>
        {pairCounts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Typography.Text type="secondary">{t('news.byPair')}:</Typography.Text>
            {pairCounts.map(([name, count]) => (
              <Tag.CheckableTag key={name} checked={pair === name} onChange={(on) => setPair(on ? name : undefined)}>
                {name} · {count}
              </Tag.CheckableTag>
            ))}
          </div>
        )}
        {strongShownEvents.length + strongNews.length === 0 ? (
          <Typography.Text type="secondary">{t('news.noStrong')}</Typography.Text>
        ) : (
          <Row gutter={[16, 16]}>
            {strongShownEvents.map((e) => (
              <Col key={`${e.time}-${e.country}-${e.title}`} xs={24} md={12} xxl={8}>
                <EventRow event={e} timezone={timezone} past={e.time < now} />
              </Col>
            ))}
            {strongNews.map((h) => (
              <Col key={`${h.time}-${h.title}`} xs={24} md={12} xxl={8}>
                <HeadlineRow item={h} timezone={timezone} />
              </Col>
            ))}
          </Row>
        )}
      </Card>

      <Space wrap size="middle">
        <Segmented<Day>
          value={day}
          onChange={setDay}
          options={[
            { value: 'today', label: t('news.today') },
            { value: 'yesterday', label: t('news.yesterday') },
            { value: 'all', label: t('news.all') },
          ]}
        />
        <Select
          allowClear
          placeholder={t('news.allLevels')}
          style={{ width: 170 }}
          value={level}
          onChange={setLevel}
          options={LEVELS.map((l) => ({ value: l, label: t(`news.level.${l}` as TranslationKey) }))}
        />
        <Select allowClear placeholder={t('settings.instrument')} style={{ width: 140 }} value={pair} onChange={setPair} options={pairOptions.map((p) => ({ value: p, label: p }))} />
        <Input.Search allowClear placeholder={t('news.search')} style={{ width: 200 }} onChange={(e) => setQuery(e.target.value)} />
      </Space>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title={`${t('news.headlines')} (${shown.length})`}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <Tag.CheckableTag checked={category === 'all'} onChange={() => setCategory('all')}>
                {t('news.allCategories')} · {matching.length}
              </Tag.CheckableTag>
              {CATEGORIES.map((c) => {
                const count = matching.filter((h) => h.category === c).length;
                return count === 0 && category !== c ? null : (
                  <Tag.CheckableTag key={c} checked={category === c} onChange={() => setCategory(c)}>
                    {t(`news.cat.${c}` as TranslationKey)} · {count}
                  </Tag.CheckableTag>
                );
              })}
            </div>
            <ItemList
              key={`${day}-${category}-${level}-${pair}-${query}`}
              items={shown}
              rowKey={(h) => `${h.time}-${h.title}`}
              emptyText={<Empty description={t('briefing.noHeadlines')} />}
              pagination={{ pageSize: 15, hideOnSinglePage: true }}
              renderItem={(h) => <HeadlineRow item={h} timezone={timezone} />}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
              {t('news.rulesNote')} {t('news.sourcesNote')}
              {data?.news?.lastOk ? ` ${formatTime(data.news.lastOk, timezone, 'HH:mm')}` : ''}
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title={`${t('news.calendar')} (${calendar.length})`}>
            {calendarDays.length === 0 && <Typography.Text type="secondary">{t('briefing.noEvents')}</Typography.Text>}
            {calendarDays.map((key) => (
              <div key={key} style={{ marginBottom: 12 }}>
                <Typography.Title level={5} style={{ marginTop: 0 }}>
                  {dayName(key)}
                </Typography.Title>
                <ItemList
                  size="small"
                  items={calendar.filter((e) => dayKey(e.time, timezone) === key)}
                  rowKey={(e) => `${e.time}-${e.country}-${e.title}`}
                  renderItem={(e) => <EventRow event={e} timezone={timezone} past={e.time < now} />}
                />
              </div>
            ))}
          </Card>
        </Col>
      </Row>

      <BriefingCard showLists={false} />
      <TelegramCard />
    </Space>
  );
}
