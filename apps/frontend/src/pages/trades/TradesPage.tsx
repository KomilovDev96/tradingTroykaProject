import { Space } from 'antd';
import { useT } from '../../shared/i18n';
import { PageTitle } from '../../shared/ui/PageTitle';
import { OpenTrades } from '../../widgets/open-trades/OpenTrades';
import { TradeHistoryTable } from '../../widgets/trade-history-table/TradeHistoryTable';

export function TradesPage() {
  const t = useT();
  return (
    <Space orientation="vertical" size="large" className="page">
      <PageTitle>{t('nav.trades')}</PageTitle>
      <OpenTrades />
      <TradeHistoryTable />
    </Space>
  );
}
