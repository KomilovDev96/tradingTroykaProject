import { useMutation, useQueryClient } from '@tanstack/react-query';
import { postJson } from '../../../shared/api/httpClient';
import { useMarketStore } from '../../../entities/market/model/store';
import type { StrategyId } from '../../../entities/strategy/model/types';

/**
 * Section 10: «Закрыть позицию» closes only this account's position (never a real order).
 * Other accounts keep theirs, so no shared WebSocket event fires — refresh our own lists here.
 */
export function useClosePosition(strategy: StrategyId, symbol?: string, signalId?: string) {
  const queryClient = useQueryClient();
  const selected = useMarketStore((s) => s.symbol);
  return useMutation({
    mutationFn: () => postJson('/api/close-position', { strategy, symbol: symbol ?? selected, signalId }),
    onSettled: () =>
      queryClient.invalidateQueries({ predicate: (q) => ['open-trades', 'trades', 'stats'].includes(q.queryKey[0] as string) }),
  });
}
