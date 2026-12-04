import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { getJson, sendJson } from '../../../shared/api/httpClient';
import { translateError, useT } from '../../../shared/i18n';
import type { ApiError } from '../../../shared/api/httpClient';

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

/** `enabled` is undefined until the first answer: UI shows neither state meanwhile, so it never flashes the wrong one. */
export function useStrategyActivation(strategy: string) {
  const t = useT();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const query = useActivationQuery();

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) =>
      (await sendJson<{ activation: ActivationMap }>('PUT', `/api/strategies/${strategy}/activation`, { enabled })).activation,
    // Optimistic: flip at once, roll back if the server refuses.
    onMutate: async (enabled) => {
      await qc.cancelQueries({ queryKey: KEY });
      const previous = qc.getQueryData<ActivationMap>(KEY);
      qc.setQueryData<ActivationMap>(KEY, { ...(previous ?? {}), [strategy]: enabled });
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
    loading: query.isLoading,
    enabled: query.data ? query.data[strategy] === true : undefined,
    pending: mutation.isPending,
    set: (enabled: boolean) => mutation.mutate(enabled),
  };
}
