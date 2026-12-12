import { Alert } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { useT } from '../../shared/i18n';
import { formatTime } from '../../shared/lib/time';

export interface MarketInfo {
  open: boolean;
  reason: string | null;
  reopensAt: number | null;
}

/** «Market closed — the AI is paused»: shown while there are no quotes (weekend, break); nothing when the market trades. */
export function MarketClosedAlert({ market, enabled }: { market: MarketInfo; enabled: boolean }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  if (market.open) return null;
  return (
    <Alert
      type="info"
      showIcon
      title={t('ai.market.closed')}
      description={
        <>
          {t(enabled ? 'ai.market.pausedOn' : 'ai.market.pausedOff')}
          {market.reopensAt !== null && <> {t('ai.market.reopens', { time: formatTime(market.reopensAt, timezone, 'DD.MM HH:mm') })}</>}
        </>
      }
    />
  );
}
