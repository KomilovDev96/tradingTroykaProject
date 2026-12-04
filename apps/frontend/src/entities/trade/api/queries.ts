import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { getJson } from '../../../shared/api/httpClient';
import type {
  ByDirectionStats,
  DayOfWeekStats,
  PnlCurvePoint,
  StopLossStats,
  SummaryStats,
  TradeDTO,
  TradeFilters,
} from '../model/types';
import type { StrategyId } from '../../strategy/model/types';

/** One strategy, several, or none (= all) → the query-string params the backend understands. */
export type StrategySelection = string | string[] | undefined;
const strategyParams = (strategy: StrategySelection): { strategy?: string; strategies?: string } =>
  Array.isArray(strategy) ? (strategy.length > 0 ? { strategies: strategy.join(',') } : {}) : { strategy };

/** Without a strategy: open positions of both strategies (the trade journal). */
export function useOpenTradesQuery(strategy?: StrategyId) {
  return useQuery({
    queryKey: ['open-trades', strategy],
    queryFn: () => getJson<TradeDTO[]>('/api/trades/open', { strategy }),
    refetchInterval: 5000,
  });
}

export function useTradesQuery(filters: TradeFilters) {
  return useQuery({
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
  return useQuery({
    queryKey: ['stats', 'summary', from, to, strategy],
    queryFn: () => getJson<SummaryStats>('/api/stats/summary', { from, to, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useByDirectionStatsQuery(from: number, to: number, strategy?: StrategySelection) {
  return useQuery({
    queryKey: ['stats', 'by-direction', from, to, strategy],
    queryFn: () => getJson<ByDirectionStats>('/api/stats/by-direction', { from, to, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useStopLossStatsQuery(from: number, to: number, strategy?: StrategySelection) {
  return useQuery({
    queryKey: ['stats', 'stoploss', from, to, strategy],
    queryFn: () => getJson<StopLossStats>('/api/stats/stoploss', { from, to, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

export function useByDayStatsQuery(from: number, to: number, timezone: string, strategy?: StrategySelection) {
  return useQuery({
    queryKey: ['stats', 'by-day', from, to, timezone, strategy],
    queryFn: () => getJson<DayOfWeekStats[]>('/api/stats/by-day', { from, to, timezone, ...strategyParams(strategy) }),
    placeholderData: keepPreviousData,
  });
}

/** Cumulative P&L; with `range` it starts from zero at the beginning of that window. */
export function usePnlCurveQuery(strategy?: StrategySelection, range?: { from: number; to: number }, enabled = true) {
  return useQuery({
    queryKey: ['stats', 'pnl-curve', strategy, range?.from, range?.to],
    queryFn: () => getJson<PnlCurvePoint[]>('/api/stats/pnl-curve', { ...strategyParams(strategy), from: range?.from, to: range?.to }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One cumulative curve per strategy (for the split chart); empty list → no requests. */
export function usePnlCurvesQuery(strategies: string[] | undefined, range: { from: number; to: number }) {
  return useQueries({
    queries: (strategies ?? []).map((id) => ({
      queryKey: ['stats', 'pnl-curve', id, range.from, range.to],
      queryFn: () => getJson<PnlCurvePoint[]>('/api/stats/pnl-curve', { strategy: id, from: range.from, to: range.to }),
      placeholderData: keepPreviousData,
    })),
  });
}
