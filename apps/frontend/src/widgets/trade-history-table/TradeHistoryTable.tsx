import { TradeDetail } from '../trade-detail/TradeDetail';
import { useState } from 'react';
import { Button, Card, DatePicker, Empty, Grid, Select, Table } from 'antd';
import { useTradesQuery } from '../../entities/trade/api/queries';
import type { TradeDTO, TradeFilters } from '../../entities/trade/model/types';
import { AI, AI_LONG, FIBO_QM, LONG_TERM, SCALPING, SR_ZONE, TREND_FIBO, KUNLIK_BIAS, SNR_KVAZIMODO, BIAS_SNR, MONTH_MID, BANK_SWEEP, TR_FIBO, ZONA_TROYKA, HOURLY_TROIKA, ZONA_SHAM } from '../../entities/strategy/model/types';
import { exportTradesCsv } from '../../features/export-trades/model/useExportTrades';
import { useMeQuery } from '../../entities/session/api/session';
import { useT } from '../../shared/i18n';
import { stackColumns } from '../../shared/lib/stackColumns';
import { useTradeHistoryColumns } from './useTradeHistoryColumns';

interface TradeHistoryTableProps {
  /** Embedded (analytics): filters come from outside, the table's own filter row is hidden. */
  fixedFilters?: TradeFilters;
  title?: string;
}

export function TradeHistoryTable({ fixedFilters, title }: TradeHistoryTableProps = {}) {
  const [ownFilters, setFilters] = useState<TradeFilters>({});
  const filters = fixedFilters ?? ownFilters;
  const [opened, setOpened] = useState<TradeDTO | null>(null);
  const t = useT();
  const columns = useTradeHistoryColumns();
  const isSuperAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const screens = Grid.useBreakpoint();
  // Clients see cards instead of a sideways-scrolling table up to tablet width.
  const isPhone = isSuperAdmin ? !screens.sm : !screens.lg;

  const { data: trades = [], isLoading } = useTradesQuery(filters);

  return (
    <Card
      title={title ?? t('trades.history')}
      extra={
        <Button size="small" onClick={() => exportTradesCsv(filters)}>
          {t('trades.exportCsv')}
        </Button>
      }
    >
      {!fixedFilters && <div className="trade-filters">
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
        <Select
          allowClear
          placeholder={t('trades.colStrategy')}
          options={[
            { value: SCALPING, label: t('strategyName.scalping') },
            { value: LONG_TERM, label: t('strategyName.longTerm') },
            { value: FIBO_QM, label: t('strategyName.fiboQm') },
            { value: 'FIBO_QM_H1', label: t('strategyName.fiboQmH1') },
            { value: 'FIBO_QM_H4', label: t('strategyName.fiboQmH4') },
            { value: 'FIBO_QM_M5', label: t('strategyName.fiboQmM5') },
            { value: SR_ZONE, label: t('strategyName.srZone') },
            { value: ZONA_SHAM, label: t('strategyName.zonaSham') },
            { value: TREND_FIBO, label: t('strategyName.trendFibo') },
            { value: KUNLIK_BIAS, label: t('strategyName.kunlikBias') },
            { value: SNR_KVAZIMODO, label: t('strategyName.snr') },
            { value: BIAS_SNR, label: t('strategyName.biasSnr') },
            { value: MONTH_MID, label: t('strategyName.monthMid') },
            { value: BANK_SWEEP, label: t('strategyName.bankSweep') },
            { value: TR_FIBO, label: t('strategyName.trFibo') },
            { value: ZONA_TROYKA, label: t('strategyName.zonaTroyka') },
            { value: HOURLY_TROIKA, label: t('strategyName.hourlyTroika') },
            { value: 'BRAT_30', label: t('strategyName.brat30') },
            { value: 'TROYKA_30', label: t('strategyName.troyka30') },
            { value: 'SNR_STRATEGY', label: t('strategyName.snrStrategy') },
            ...(isSuperAdmin ? [{ value: AI, label: t('strategyName.ai') }, { value: AI_LONG, label: t('strategyName.aiLong') }] : []),
          ]}
          onChange={(v) => setFilters((f) => ({ ...f, strategy: v }))}
        />
        <Select
          allowClear
          placeholder={t('trades.colDirection')}
          options={[
            { value: 'BUY', label: 'BUY' },
            { value: 'SELL', label: 'SELL' },
          ]}
          onChange={(v) => setFilters((f) => ({ ...f, direction: v }))}
        />
        <Select
          allowClear
          placeholder={t('trades.colResult')}
          options={[
            { value: 'PROFIT', label: t('result.PROFIT') },
            { value: 'STOP_LOSS', label: t('result.STOP_LOSS') },
            { value: 'MANUAL_CLOSE', label: t('result.MANUAL_CLOSE') },
          ]}
          onChange={(v) => setFilters((f) => ({ ...f, result: v }))}
        />
        <Select
          allowClear
          placeholder={t('trades.colStatus')}
          options={[
            { value: 'OPEN', label: t('status.OPEN') },
            { value: 'CLOSED', label: t('status.CLOSED') },
            { value: 'STOP_LOSS', label: t('status.STOP_LOSS') },
          ]}
          onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
        />
      </div>}

      <Table<TradeDTO>
        className="table-stack"
        scroll={isPhone ? undefined : { x: 'max-content' }}
        size="small"
        rowKey="id"
        loading={isLoading}
        dataSource={trades}
        pagination={{ pageSize: 15 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><div>{t('trades.noData')}</div><div style={{ fontSize: 12 }}>{t('trades.noDataHint')}</div></>} /> }}
        columns={stackColumns(columns)}
        onRow={(trade) => ({
          style: { cursor: 'pointer' },
          // A click on a button in the row (close, export) keeps its own meaning.
          onClick: (e) => {
            if (!(e.target as HTMLElement).closest('button,a')) setOpened(trade);
          },
        })}
      />
      <TradeDetail trade={opened} onClose={() => setOpened(null)} />
    </Card>
  );
}
