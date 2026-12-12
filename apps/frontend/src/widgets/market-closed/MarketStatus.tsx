import { useEffect, useState } from 'react';
import { Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { useT } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

export interface MarketInfo {
  open: boolean;
  reopensAt: number | null;
}

/** «Рынок открыт» / «Рынок закрыт · откроется 01:00, через 5 ч 20 мин» — the countdown ticks on its own. */
export function MarketStatus({ market }: { market: MarketInfo }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (market.open) return <Tag color="success" style={{ margin: 0 }}>{t('multi.market.open')}</Tag>;
  const left = market.reopensAt !== null ? Math.max(0, market.reopensAt - now) : null;
  const hours = left === null ? 0 : Math.floor(left / 3_600_000);
  const minutes = left === null ? 0 : Math.floor((left % 3_600_000) / 60_000);
  return (
    <Space size={6} wrap>
      <Tag color="error" style={{ margin: 0 }}>{t('multi.market.closed')}</Tag>
      {market.reopensAt !== null && left !== null ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t('multi.market.opens', { time: formatTime(market.reopensAt, timezone, 'DD.MM HH:mm'), left: t('multi.market.left', { h: hours, m: minutes }) })}
        </Typography.Text>
      ) : (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('multi.market.noQuotes')}</Typography.Text>
      )}
    </Space>
  );
}
