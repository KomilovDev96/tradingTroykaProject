import { Space } from 'antd';
import { useMeQuery } from '../../entities/session/api/session';
import { useT } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';
import { OpenTrades } from '../../widgets/open-trades/OpenTrades';
import { ClientTradeHistory } from '../../widgets/trade-history-table/ClientTradeHistory';
import { TradeHistoryTable } from '../../widgets/trade-history-table/TradeHistoryTable';

export function TradesPage() {
  const t = useT();
  const isSuperAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  return (
    <Space orientation="vertical" size="large" className="page">
      <PageTitle subtitle={t('page.trades.sub')}>{t('nav.trades')}</PageTitle>
      <OpenTrades />
      {isSuperAdmin ? <TradeHistoryTable /> : <ClientTradeHistory />}
    </Space>
  );
}
