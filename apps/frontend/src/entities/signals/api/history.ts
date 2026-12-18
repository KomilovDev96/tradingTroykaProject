import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getJson } from '../../../shared/api/httpClient';

export interface BotMessage {
  id: string;
  chatId: string;
  text: string;
  hasImage: boolean;
  error: string | null;
  createdAt: string;
}

export interface BotHistory {
  items: BotMessage[];
  total: number;
  size: number;
  channels: { chatId: string; title: string }[];
}

export function useHistoryQuery(page: number, chatId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'signals', 'history', page, chatId ?? ''],
    queryFn: () => getJson<BotHistory>(`/api/admin/signals/history?page=${page}${chatId ? `&chatId=${encodeURIComponent(chatId)}` : ''}`),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
