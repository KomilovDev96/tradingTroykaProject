import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, DatePicker, Space, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { sendJson, type ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';
import { useMarketStore } from '../../entities/market/model/store';
import { GOLD } from '../../shared/lib/instrument';

interface ReplaySummary {
  setups: number;
  entries: number;
  closed: number;
}

/** How far back the server allows a replay (FIBO_QM_REPLAY_MAX_DAYS). */
const MAX_DAYS = 31;

/**
 * Super admin, for testing: «Включить с даты» plays Fibo QM over the history from the chosen day until now and writes
 * this account's trades as they would have happened; the strategy is switched on and keeps running live afterwards.
 */
export function FiboQmReplay() {
  const t = useT();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const symbol = useMarketStore((s) => s.symbol);
  const [day, setDay] = useState<Dayjs | null>(() => dayjs().startOf('month'));

  const replay = useMutation({
    mutationFn: async (from: number) =>
      (await sendJson<{ summary: ReplaySummary }>('POST', '/api/strategies/FIBO_QM/replay', { from, symbol: symbol === GOLD ? undefined : symbol })).summary,
    onSuccess: (s) => message.success(t('replay.done', { setups: s.setups, entries: s.entries, closed: s.closed })),
    onError: (err) => {
      const e = err as ApiError;
      message.error(translateError(t, e.code, e.status ?? 0));
    },
    // Trades, statistics and the switch itself all changed.
    onSettled: () => qc.invalidateQueries(),
  });

  return (
    <Card size="small" title={t('replay.title')}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">{t('replay.hint')}</Typography.Text>
        <Space wrap>
          <DatePicker
            value={day}
            onChange={setDay}
            format="DD.MM.YYYY"
            allowClear={false}
            disabledDate={(d) => d.isAfter(dayjs(), 'day') || d.isBefore(dayjs().subtract(MAX_DAYS - 1, 'day'), 'day')}
          />
          <Button type="primary" loading={replay.isPending} disabled={!day} onClick={() => day && replay.mutate(day.startOf('day').valueOf())}>
            {t('replay.run')}
          </Button>
        </Space>
      </Space>
    </Card>
  );
}
