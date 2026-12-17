import { useQuery } from '@tanstack/react-query';
import { useMarketStore } from '../../entities/market/model/store';
import type { Candle } from '../../entities/strategy/model/types';
import { getJson } from '../../shared/api/httpClient';
import type { Timeframe } from '../strategy-chart/StrategyChart';

/** The candles of the pair on screen for an indicator (up to 600, asked again every 10 seconds). */
export function useIndicatorCandles(tf: Timeframe) {
  const symbol = useMarketStore((s) => s.symbol);
  const query = useQuery({
    queryKey: ['candles', tf, symbol],
    queryFn: () => getJson<Candle[]>('/api/candles', { tf, symbol }),
    refetchInterval: 10_000,
  });
  return { symbol, candles: query.data ?? [], isLoading: query.isLoading, isError: query.isError };
}
