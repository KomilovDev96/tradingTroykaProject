import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, sendJson } from '../../../shared/api/httpClient';

export type ChannelLanguage = 'uz' | 'ru';
export type ChannelEvent = 'target' | 'stop' | 'close' | 'daily' | 'weekly' | 'monthly' | 'dailyXlsx' | 'weeklyXlsx' | 'monthlyXlsx';
export type MessageField = 'chart' | 'explain' | 'stop' | 'targets' | 'time' | 'disclaimer';
export type ProgressStage = 'early' | 'start' | 'prepare' | 'soon';
export type SendKind = 'sample' | 'test' | 'day' | 'week' | 'month' | 'dayXlsx' | 'weekXlsx' | 'monthXlsx';

export interface SignalChannel {
  id: string;
  chatId: string;
  title: string;
  enabled: boolean;
  language: ChannelLanguage;
  strategies: string[];
  symbols: string[];
  events: ChannelEvent[];
  fields: MessageField[];
  reportHour: number;
  progressOn: boolean;
  progressStages: ProgressStage[];
  progressStrategies: string[];
  lastError: string | null;
  inviteLink: string | null;
}

export interface SignalsState {
  bot: { configured: boolean; own: boolean; username: string | null; tokenMask: string | null };
  channels: SignalChannel[];
  strategies: string[];
  instruments: { id: string; name: string }[];
  seenChats: { id: string; title: string }[];
}

export type ChannelInput = Partial<Pick<SignalChannel, 'enabled' | 'language' | 'strategies' | 'symbols' | 'events' | 'fields' | 'reportHour' | 'progressOn' | 'progressStages' | 'progressStrategies'>>;

const KEY = ['admin', 'signals'] as const;

/** Refetched now and then so a delivery error of the background publisher shows up. */
export function useSignalsQuery() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<SignalsState>('/api/admin/signals'), refetchInterval: 15_000 });
}

function useSignalsMutation<V>(mutationFn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSettled: () => qc.invalidateQueries({ queryKey: KEY }) });
}

export const useSaveSignalToken = () => useSignalsMutation((token: string) => sendJson('PUT', '/api/admin/signals/token', { token }));
export const useCreateChannel = () => useSignalsMutation((v: ChannelInput & { chatId: string }) => sendJson('POST', '/api/admin/signals/channels', v));
export const useUpdateChannel = () => useSignalsMutation(({ id, ...v }: ChannelInput & { id: string }) => sendJson('PATCH', `/api/admin/signals/channels/${id}`, v));
export const useDeleteChannel = () => useSignalsMutation((id: string) => sendJson('DELETE', `/api/admin/signals/channels/${id}`));
export const useChannelLink = () => useSignalsMutation((id: string) => sendJson('POST', `/api/admin/signals/channels/${id}/link`, {}));
export const usePreviewSignal = () =>
  useMutation({ mutationFn: (v: ChannelInput) => sendJson('POST', '/api/admin/signals/preview', v) as Promise<{ text: string; images: string[] }> });
export const useSendToChannel = () => useSignalsMutation(({ id, kind }: { id: string; kind: SendKind }) => sendJson('POST', `/api/admin/signals/channels/${id}/send`, { kind }));
