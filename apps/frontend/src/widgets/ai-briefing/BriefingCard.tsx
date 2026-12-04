import { App, Button, Card, Space, Tag, Typography } from 'antd';
import { useAiBriefing, useRefreshAiBriefing } from '../../entities/ai/api/ai';
import { useMarketStore } from '../../entities/market/model/store';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

const BIAS_COLOR = { bullish: 'success', bearish: 'error', neutral: 'default' } as const;
const ADVICE_COLOR = { normal: 'success', cautious: 'warning', 'no-trade': 'error' } as const;

/** What the latest news mean for gold: shared by both AI strategies, written by the model every few hours. */
export function BriefingCard() {
  const t = useT();
  const { message } = App.useApp();
  const timezone = useMarketStore((s) => s.timezone);
  const { data } = useAiBriefing();
  const refresh = useRefreshAiBriefing();
  const briefing = data?.briefing ?? null;

  const handleRefresh = async () => {
    try {
      await refresh.mutateAsync();
    } catch {
      message.error(t('briefing.refreshFailed'));
    }
  };

  return (
    <Card
      title={t('briefing.title')}
      extra={
        <Button size="small" onClick={handleRefresh} loading={refresh.isPending || data?.refreshing}>
          {t('briefing.refresh')}
        </Button>
      }
    >
      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
        {briefing ? (
          <>
            <Space wrap>
              <Tag color={BIAS_COLOR[briefing.bias]}>
                {t(`briefing.bias.${briefing.bias}` as TranslationKey)} ({briefing.score >= 0 ? '+' : ''}
                {briefing.score})
              </Tag>
              <Tag color={ADVICE_COLOR[briefing.advice]}>{t(`briefing.advice.${briefing.advice}` as TranslationKey)}</Tag>
              <Typography.Text type="secondary">
                {formatTime(briefing.createdAt, timezone)} · {t('briefing.headlines').replace('{n}', String(briefing.headlines))}
              </Typography.Text>
            </Space>
            {briefing.adviceReason && <Typography.Text strong>{briefing.adviceReason}</Typography.Text>}
            <Typography.Paragraph style={{ marginBottom: 0 }}>{briefing.summary}</Typography.Paragraph>
            {briefing.drivers.length > 0 && (
              <Space wrap>
                {briefing.drivers.map((d) => (
                  <Tag key={d}>{d}</Tag>
                ))}
              </Space>
            )}
          </>
        ) : (
          <Typography.Text type="secondary">{data?.refreshing ? t('briefing.writing') : t('briefing.none')}</Typography.Text>
        )}
        {data?.lastError && <Typography.Text type="warning">{data.lastError}</Typography.Text>}
        <Typography.Text type="secondary">{t('briefing.note')}</Typography.Text>
      </Space>
    </Card>
  );
}
