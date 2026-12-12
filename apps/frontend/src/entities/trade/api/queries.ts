import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { getJson } from '../../../shared/api/httpClient';
import { useMarketStore } from '../../market/model/store';
import type {
  ByDirectionStats,
  DayOfWeekStats,
  PnlCurvePoint,
  StopLossStats,
  SummaryStats,
  TradeDTO,
  TradeFilters,
} from '../model/types';
import { AI, AI_LONG, type StrategyId } from '../../strategy/model/types';

/** One strategy, several, or none (= all) → the query-string params the backend understands. */
export type StrategySelection = string | string[] | undefined;
const strategyParams = (strategy: StrategySelection): { strategy?: string; strategies?: string } =>
  Array.isArray(strategy) ? (strategy.length > 0 ? { strategies: strategy.join(',') } : {}) : { strategy };

/** The pair the screens show: statistics and «my position» follow it. */
export const useSelectedSymbol = () => useMarketStore((s) => s.symbol);

/**
 * Open positions. With a strategy: that strategy's position on the pair being shown (the AI modules live on gold only,
 * so they are not filtered). Without one: the whole journal, every pair.
 */
export function useOpenTradesQuery(strategy?: StrategyId, onSymbol?: string) {
  const selected = useSelectedSymbol();
  const symbol = onSymbol ?? (strategy === undefined || strategy === AI || strategy === AI_LONG ? undefined : selected);
  return useQuery({
    queryKey: ['open-trades', strategy, symbol],
    queryFn: () => getJson<TradeDTO[]>('/api/trades/open', { strategy, symbol }),
    refetchInterval: 5000,
  });
}

export function useTradesQuery(filters: TradeFilters, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['trades', filters],
    queryFn: () =>
      getJson<TradeDTO[]>('/api/trades', {
        from: filters.from,
        to: filters.to,
        symbol: filters.symbol,
        direction: filters.direction,
        result: filters.result,
        status: filters.status,
        ...strategyParams(filters.strategies ?? filters.strategy),
        closed: filters.closedOnly ? 1 : undefined,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useSummaryStatsQuery(from: number, to: number, strategy?: StrategySelection) {
  const symbol = useSelectedSymbol();
  return useQuery({
    queryKey: ['stats', 'summary', from, to, strategy, symbol],
    queryFn: () => getJson<SummaryStats>('/api/stats/summary', { from, to, symbol, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useByDirectionStatsQuery(from: number, to: number, strategy?: StrategySelection) {
  const symbol = useSelectedSymbol();
  return useQuery({
    queryKey: ['stats', 'by-direction', from, to, strategy, symbol],
    queryFn: () => getJson<ByDirectionStats>('/api/stats/by-direction', { from, to, symbol, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useStopLossStatsQuery(from: number, to: number, strategy?: StrategySelection) {
  const symbol = useSelectedSymbol();
  return useQuery({
    queryKey: ['stats', 'stoploss', from, to, strategy, symbol],
    queryFn: () => getJson<StopLossStats>('/api/stats/stoploss', { from, to, symbol, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useByDayStatsQuery(from: number, to: number, timezone: string, strategy?: StrategySelection) {
  const symbol = useSelectedSymbol();
  return useQuery({
    queryKey: ['stats', 'by-day', from, to, timezone, strategy, symbol],
    queryFn: () => getJson<DayOfWeekStats[]>('/api/stats/by-day', { from, to, timezone, symbol, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

/** Cumulative P&L; with `range` it starts from zero at the beginning of that window. */
export function usePnlCurveQuery(strategy?: StrategySelection, range?: { from: number; to: number }, enabled = true) {
  const symbol = useSelectedSymbol();
  return useQuery({
    queryKey: ['stats', 'pnl-curve', strategy, range?.from, range?.to, symbol],
    queryFn: () => getJson<PnlCurvePoint[]>('/api/stats/pnl-curve', { ...strategyParams(strategy), from: range?.from, to: range?.to, symbol }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One cumulative curve per strategy (for the split chart); empty list → no requests. */
export function usePnlCurvesQuery(strategies: string[] | undefined, range: { from: number; to: number }) {
  const symbol = useSelectedSymbol();
  return useQueries({
    queries: (strategies ?? []).map((id) => ({
      queryKey: ['stats', 'pnl-curve', id, range.from, range.to, symbol],
      queryFn: () => getJson<PnlCurvePoint[]>('/api/stats/pnl-curve', { strategy: id, from: range.from, to: range.to, symbol }),
      placeholderData: keepPreviousData,
    })),
  });
}
