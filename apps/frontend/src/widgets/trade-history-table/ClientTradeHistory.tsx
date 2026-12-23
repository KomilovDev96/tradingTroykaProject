import { useState } from 'react';
import { DatePicker, Select } from 'antd';
import { CATALOG } from '../../entities/strategy/model/catalog';
import type { TradeFilters } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';
import { TradeFeed } from '../trade-feed/TradeFeed';

/** A client's closed trades: three simple filters and the readable cards (win / loss chips are in the feed itself). */
export function ClientTradeHistory() {
  const t = useT();
  const [filters, setFilters] = useState<TradeFilters>({});
  const strategies = [
    ...CATALOG.filter((s) => !s.adminOnly).map((s) => ({ value: s.id as string, label: t(s.nameKey) })),
    { value: 'FIBO_QM_H1', label: t('strategyName.fiboQmH1') },
    { value: 'FIBO_QM_H4', label: t('strategyName.fiboQmH4') },
    { value: 'FIBO_QM_M5', label: t('strategyName.fiboQmM5') },
  ];

  return (
    <div>
      <div className="trade-filters">
        <DatePicker.RangePicker
          placeholder={[t('trades.dateFrom'), t('trades.dateTo')]}
          onChange={(range) =>
            setFilters((f) => ({
              ...f,
              from: range?.[0] ? range[0].startOf('day').valueOf() : undefined,
              to: range?.[1] ? range[1].endOf('day').valueOf() : undefined,
            }))
          }
        />
        <Select allowClear placeholder={t('trades.colStrategy')} options={strategies} onChange={(v) => setFilters((f) => ({ ...f, strategy: v as TradeFilters['strategy'] }))} />
        <Select
          allowClear
          placeholder={t('trades.colDirection')}
          options={[
            { value: 'BUY', label: t('feed.buy') },
            { value: 'SELL', label: t('feed.sell') },
          ]}
          onChange={(v) => setFilters((f) => ({ ...f, direction: v }))}
        />
      </div>
      <TradeFeed title={t('trades.history')} filters={filters} />
    </div>
  );
}
