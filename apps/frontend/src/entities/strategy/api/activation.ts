import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { getJson, sendJson } from '../../../shared/api/httpClient';
import { translateError, useT } from '../../../shared/i18n';
import type { ApiError } from '../../../shared/api/httpClient';
import { useMarketStore } from '../../market/model/store';
import { GOLD } from '../../../shared/lib/instrument';

/** The map key of a switch: gold keeps the plain strategy id, every other pair has `STRATEGY@SYMBOL`. */
export const activationKey = (strategy: string, symbol: string) => (symbol === GOLD ? strategy : `${strategy}@${symbol}`);

type ActivationMap = Record<string, boolean>;
const KEY = ['strategy-activation'] as const;

/** Per-account on/off of every strategy. A missing entry means OFF — the server's default for everyone. */
export function useActivationQuery() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await getJson<{ activation: ActivationMap }>('/api/strategies/activation')).activation,
    staleTime: 30_000,
  });
}

/**
 * `enabled` is undefined until the first answer: UI shows neither state meanwhile, so it never flashes the wrong one.
 * The switch is per pair: `symbol` defaults to the pair on screen; the AI modules always mean gold.
 */
export function useStrategyActivation(strategy: string, symbol?: string) {
  const selected = useMarketStore((s) => s.symbol);
  const pair = strategy === 'AI' || strategy === 'AI_LONG' ? GOLD : (symbol ?? selected);
  const key = activationKey(strategy, pair);
  const t = useT();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const query = useActivationQuery();

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) =>
      (await sendJson<{ activation: ActivationMap }>('PUT', `/api/strategies/${strategy}/activation`, { enabled, symbol: pair === GOLD ? undefined : pair })).activation,
    // Optimistic: flip at once, roll back if the server refuses.
    onMutate: async (enabled) => {
      await qc.cancelQueries({ queryKey: KEY });
      const previous = qc.getQueryData<ActivationMap>(KEY);
      qc.setQueryData<ActivationMap>(KEY, { ...(previous ?? {}), [key]: enabled });
      return { previous };
    },
    onError: (err, _enabled, ctx) => {
      if (ctx?.previous) qc.setQueryData(KEY, ctx.previous);
      const e = err as ApiError;
      message.error(translateError(t, e.code, e.status ?? 0));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });

  return {
    pair,
    loading: query.isLoading,
    enabled: query.data ? query.data[key] === true : undefined,
    pending: mutation.isPending,
    set: (enabled: boolean) => mutation.mutate(enabled),
  };
}
