import { useQuery } from '@tanstack/react-query';
import { Badge, Card, Select, Space, Statistic, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { TIMEZONE_OPTIONS } from '../../shared/lib/time';
import { useMeQuery } from '../../entities/session/api/session';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { LONG_TERM, SCALPING, type StrategyId } from '../../entities/strategy/model/types';
import { useT, type TranslationKey } from '../../shared/i18n';
import { instrumentName, priceDecimals } from '../../shared/lib/instrument';
import { getJson } from '../../shared/api/httpClient';
import { MarketStatus, type MarketInfo } from '../market-closed/MarketStatus';
import { PairSwitch } from '../pair-switch/PairSwitch';

const PHASE_COLOR: Record<string, string> = {
  WAITING: 'default',
  ANALYZING_15M: 'processing',
  BUY_READY: 'warning',
  SELL_READY: 'warning',
  BUY_ACTIVE: 'success',
  SELL_ACTIVE: 'error',
  STOP_LOSS_HIT: 'error',
  CLOSED: 'default',
  PAUSED: 'warning',
  ANALYZING_H1: 'processing',
  TAKE_PROFIT_HIT: 'success',
  NO_SPEED: 'warning',
};

/**
 * `strategy` picks whose engine phase is shown. The engine's position is shared, but «Закрыть позицию» only
 * closes the caller's own: an account without its own position sees ЗАКРЫТО, not the others' BUY/SELL.
 */
export function MarketHeader({ strategy = SCALPING }: { strategy?: StrategyId } = {}) {
  const symbol = useMarketStore((s) => s.symbol);
  const goldOnly = strategy === 'AI' || strategy === 'AI_LONG';
  const output = useMarketStore((s) => s.output);
  const lastClose = useMarketStore((s) => s.candles.at(-1)?.close ?? null);
  // Is the pair trading right now? The price feed decides; a closed market also tells when it opens.
  const marketQuery = useQuery({
    queryKey: ['pair-market', symbol, strategy],
    queryFn: () => getJson<{ market: MarketInfo }>('/api/pair-view', { symbol, strategy }),
    refetchInterval: 15_000,
  });
  const market = marketQuery.data?.market;
  const closed = market !== undefined && !market.open;
  const enginePhaseOf = useMarketStore((s) => (strategy === LONG_TERM ? s.longTermOutput : s.output)?.phase);
  const openTrades = useOpenTradesQuery(strategy).data;
  const connectionStatus = useMarketStore((s) => s.connectionStatus);
  const timezone = useMarketStore((s) => s.timezone);
  const setTimezone = useMarketStore((s) => s.setTimezone);

  const t = useT();
  const paused = useMeQuery().data?.analysisPaused ?? false;
  // The engine's phase is shared; a paused account sees PAUSED instead of the shared signal hunt.
  const sharedPhase = enginePhaseOf ?? 'WAITING';
  const closedByMe = sharedPhase.endsWith('_ACTIVE') && openTrades !== undefined && openTrades.length === 0;
  const enginePhase = closedByMe ? 'CLOSED' : sharedPhase;
  const phase = paused && !enginePhase.endsWith('_ACTIVE') ? 'PAUSED' : enginePhase;

  return (
    <Card>
      <Space size="large" align="center" wrap>
        <div>
          <Typography.Text type="secondary">{t('market.market')}</Typography.Text>
          <Typography.Title level={3} style={{ margin: 0 }}>
            {instrumentName(symbol)}
          </Typography.Title>
          {!goldOnly && <PairSwitch />}
        </div>

        <Statistic title={t('market.currentPrice')} value={output?.currentPrice ?? lastClose ?? undefined} precision={priceDecimals(symbol)} />

        <div>
          <Typography.Text type="secondary">{t('market.status')}</Typography.Text>
          <div>
            {closed ? (
              <MarketStatus market={market} />
            ) : (
              <Badge status={PHASE_COLOR[phase] as any} text={<Typography.Text strong>{t(`phase.${phase}` as TranslationKey)}{phase.endsWith('_ACTIVE') && (openTrades?.length ?? 0) > 1 ? ` × ${openTrades!.length}` : ''}</Typography.Text>} />
            )}
          </div>
        </div>

        <div>
          <Typography.Text type="secondary">{t('market.connection')}</Typography.Text>
          <div>
            <Badge
              status={connectionStatus === 'open' ? 'success' : connectionStatus === 'connecting' ? 'processing' : 'error'}
              text={t(`connection.${connectionStatus}` as TranslationKey)}
            />
          </div>
        </div>

        <div>
          <Typography.Text type="secondary">{t('market.timezone')}</Typography.Text>
          <div>
            <Select size="small" style={{ width: 200, maxWidth: '100%' }} value={timezone} onChange={setTimezone} options={TIMEZONE_OPTIONS} />
          </div>
        </div>
      </Space>
    </Card>
  );
}
