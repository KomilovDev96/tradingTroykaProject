import { useQuery } from '@tanstack/react-query';
import { getJson } from '../../../shared/api/httpClient';

export interface StrategyResult {
  strategy: string;
  trades: number;
  wins: number;
  losses: number;
  net: number;
  since: number;
}

/** The public scoreboard: open to visitors, so it asks nothing about who is looking. */
export function usePublicResults() {
  return useQuery({
    queryKey: ['public-results'],
    queryFn: () => getJson<{ symbol: string; strategies: StrategyResult[]; updatedAt: number }>('/api/public/results'),
    staleTime: 60_000,
    retry: 1,
  });
}
