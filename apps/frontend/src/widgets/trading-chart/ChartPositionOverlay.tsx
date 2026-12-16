import { Space, Tag } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { LONG_TERM, type StrategyId } from '../../entities/strategy/model/types';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT } from '../../shared/i18n';
import { pointsText } from '../../shared/lib/instrument';

/** On top of the chart: «Закрыть позицию» for everyone, plus direction and live P&L while this account holds a position. */
export function ChartPositionOverlay({ strategy }: { strategy: StrategyId }) {
  const t = useT();
  const positions = useOpenTradesQuery(strategy).data ?? [];
  const myPosition = positions[0] ?? null;
  const currentPrice = useMarketStore((s) => (strategy === LONG_TERM ? s.longTermOutput : s.output)?.currentPrice ?? null);

  const pnl =
    !myPosition || currentPrice === null
      ? null
      : myPosition.direction === 'BUY'
        ? currentPrice - myPosition.entryPrice
        : myPosition.entryPrice - currentPrice;

  return (
    <Space size={8} wrap style={{ background: 'var(--overlay-bg)', border: '1px solid var(--border-strong)', borderRadius: 10, backdropFilter: 'blur(6px)', padding: '6px 8px' }}>
      {myPosition && (
        <>
          <Tag color={myPosition.direction === 'BUY' ? 'success' : 'error'} style={{ margin: 0 }}>
            {myPosition.direction}{positions.length > 1 ? ` × ${positions.length}` : ''}
          </Tag>
          <span style={{ color: 'var(--overlay-text)' }}>
            {t('signal.pnlPoints')}:{' '}
            <b style={{ color: pnl !== null && pnl < 0 ? 'var(--neg)' : 'var(--pos)' }}>{pnl === null ? '—' : pointsText(pnl, myPosition?.symbol)}</b>
          </span>
        </>
      )}
      <ClosePositionButton strategy={strategy} type="primary" size="small" />
    </Space>
  );
}
