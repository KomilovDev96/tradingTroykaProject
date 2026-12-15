import { Tag, theme, Typography } from 'antd';
import type { NewsEvent, NewsHeadline, NewsLevel } from '../../entities/news/api/news';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';
import { eventLevel } from './newsModel';

const LEVEL_COLOR: Record<NewsLevel, string> = { high: 'red', medium: 'gold', low: 'default' };

function useLevelBar(level: NewsLevel): React.CSSProperties {
  const { token } = theme.useToken();
  const color = level === 'high' ? token.colorError : level === 'medium' ? token.colorWarning : token.colorBorder;
  return { borderInlineStart: `3px solid ${color}`, paddingInlineStart: 12, width: '100%' };
}

function Meta({ level, pairs, children }: { level: NewsLevel; pairs: string[]; children?: React.ReactNode }) {
  const t = useT();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 }}>
      <Tag color={LEVEL_COLOR[level]} style={{ marginInlineEnd: 0 }}>
        {t(`news.level.${level}` as TranslationKey)}
      </Tag>
      {pairs.map((p) => (
        <Tag key={p} color="blue" variant="outlined" style={{ marginInlineEnd: 0 }}>
          {p}
        </Tag>
      ))}
      {children}
    </div>
  );
}

export function HeadlineRow({ item, timezone }: { item: NewsHeadline; timezone: string }) {
  const t = useT();
  return (
    <div style={useLevelBar(item.level)}>
      <Typography.Text strong={item.level === 'high'}>{item.title}</Typography.Text>
      <Meta level={item.level} pairs={item.pairs}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t(`news.cat.${item.category}` as TranslationKey)} · {item.source} · {formatTime(item.time, timezone, 'HH:mm')}
        </Typography.Text>
      </Meta>
    </div>
  );
}

export function EventRow({ event, timezone, past }: { event: NewsEvent; timezone: string; past: boolean }) {
  const t = useT();
  const level = eventLevel(event);
  return (
    <div style={{ ...useLevelBar(level), opacity: past ? 0.55 : 1 }}>
      <Typography.Text strong={level === 'high'}>
        {formatTime(event.time, timezone, 'HH:mm')} · {event.country} · {event.title}
      </Typography.Text>
      <Meta level={level} pairs={event.pairs}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {[event.forecast && `${t('briefing.forecast')} ${event.forecast}`, event.previous && `${t('briefing.previous')} ${event.previous}`].filter(Boolean).join(' · ')}
        </Typography.Text>
      </Meta>
    </div>
  );
}
