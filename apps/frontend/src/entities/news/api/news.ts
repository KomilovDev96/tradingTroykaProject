import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson, sendJson } from '../../../shared/api/httpClient';
import type { AiBriefingState } from '../../ai/api/ai';

export type NewsCategory = 'metals' | 'rates' | 'data' | 'geo' | 'crypto' | 'currency' | 'other';
export type NewsLevel = 'high' | 'medium' | 'low';

export type NewsHeadline = AiBriefingState['headlines'][number] & { category: NewsCategory; level: NewsLevel; pairs: string[] };
/** Calendar events of every currency, with the pairs they move. */
export type NewsEvent = AiBriefingState['events'][number] & { country: string; pairs: string[] };

export type NewsState = Omit<AiBriefingState, 'headlines' | 'events'> & { headlines: NewsHeadline[]; events: NewsEvent[] };

export function useNews() {
  return useQuery({ queryKey: ['news'], queryFn: () => getJson<NewsState>('/api/news'), refetchInterval: 30000 });
}

export interface NewsFeedItem {
  title: string;
  source: string;
  time: number;
  link: string | null;
  image: string | null;
  category: NewsCategory;
  level: NewsLevel;
  pairs: string[];
}

/** Strong and medium headlines of the last day for the home page carousel. */
export function useNewsFeed() {
  return useQuery({ queryKey: ['news-feed'], queryFn: () => getJson<{ items: NewsFeedItem[] }>('/api/news/feed').then((r) => r.items), refetchInterval: 5 * 60_000, staleTime: 60_000 });
}

export interface TelegramOptions {
  briefing: boolean;
  events: boolean;
  headlines: boolean;
}

export interface TelegramView {
  configured: boolean;
  /** Masked bot token; the real one never comes back from the server. */
  tokenMask: string | null;
  chatId: string;
  enabled: boolean;
  options: TelegramOptions;
  lastError: string | null;
  lastSentAt: number | null;
}

export interface TelegramInput {
  /** Empty or omitted keeps the stored token. */
  token?: string;
  chatId?: string;
  enabled?: boolean;
  options?: Partial<TelegramOptions>;
}

export interface TelegramChat {
  id: string;
  title: string;
  type: string;
}

const KEY = ['telegram'] as const;

export function useTelegram() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<TelegramView>('/api/news/telegram') });
}

export function useSaveTelegram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TelegramInput) => sendJson<TelegramView>('PUT', '/api/news/telegram', input),
    onSuccess: (view) => queryClient.setQueryData(KEY, view),
  });
}

export function useDeleteTelegramToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sendJson<TelegramView>('DELETE', '/api/news/telegram/token'),
    onSuccess: (view) => queryClient.setQueryData(KEY, view),
  });
}

/** `test`, `send-briefing` or `send-headlines`. */
export function useTelegramAction(action: 'test' | 'send-briefing' | 'send-headlines') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<{ ok: true } & TelegramView>(`/api/news/telegram/${action}`),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useTelegramChats() {
  return useMutation({ mutationFn: () => getJson<{ chats: TelegramChat[] }>('/api/news/telegram/chats') });
}
