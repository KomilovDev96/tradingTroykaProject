import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from '../../../shared/api/httpClient';
import { ME_QUERY_KEY, type Account } from './session';

/** What a client still has to do before the app opens (the server enforces the same). */
export interface GateStatus {
  required: boolean;
  linked: boolean;
  member: boolean;
  channel: { title: string; link: string | null } | null;
}

export const GATE_QUERY_KEY = ['gate'] as const;

export function useGateQuery(enabled: boolean) {
  return useQuery({ queryKey: GATE_QUERY_KEY, queryFn: () => getJson<GateStatus>('/api/auth/gate'), enabled, refetchInterval: 60_000, retry: 1 });
}

/** «I have subscribed»: asks Telegram anew instead of waiting for the remembered answer to expire. */
export function useGateCheck() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => postJson<GateStatus>('/api/auth/gate/check'), onSuccess: (status) => qc.setQueryData(GATE_QUERY_KEY, status) });
}

export interface BotLogin {
  url: string;
  pollToken: string;
  digits: string;
}

export const useStartBotLogin = () => useMutation({ mutationFn: () => postJson<BotLogin>('/api/auth/bot/start') });

export type BotLoginState = { status: 'waiting' | 'expired' | 'taken' } | { status: 'ok'; account: Account };

/** Asks every two seconds whether «confirm» was pressed in the bot; on success the session cookie is already set. */
export function useBotLoginPoll(pollToken: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['bot-login', pollToken],
    queryFn: async () => {
      const state = await postJson<BotLoginState>('/api/auth/bot/poll', { pollToken });
      if (state.status === 'ok') {
        qc.setQueryData(ME_QUERY_KEY, state.account);
        void qc.invalidateQueries({ queryKey: GATE_QUERY_KEY });
      }
      return state;
    },
    enabled: pollToken !== null,
    refetchInterval: (query) => (query.state.data && query.state.data.status !== 'waiting' ? false : 2000),
    refetchIntervalInBackground: true,
    gcTime: 0,
    retry: false,
  });
}

export function useLandingChannel() {
  return useQuery({ queryKey: ['landing'], queryFn: () => getJson<{ channel: { title: string; link: string } | null; required: boolean }>('/api/auth/landing'), retry: false });
}
