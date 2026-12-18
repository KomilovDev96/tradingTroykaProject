import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, sendJson } from '../../../shared/api/httpClient';

export interface ChannelPost {
  id: string;
  channelId: string;
  text: string;
  sendAt: string;
  sentAt: string | null;
  error: string | null;
  hasImage: boolean;
}

export interface NewPost {
  channelId: string;
  text: string;
  image: string | null;
  /** ISO time; null = right away. */
  sendAt: string | null;
}

const KEY = ['admin', 'signals', 'posts'] as const;

/** Refetched often: a waiting post turns into a sent one on its own. */
export function usePostsQuery() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<{ posts: ChannelPost[] }>('/api/admin/signals/posts'), refetchInterval: 5000 });
}

function usePostsMutation<V>(mutationFn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSettled: () => qc.invalidateQueries({ queryKey: KEY }) });
}

export const useCreatePost = () => usePostsMutation((v: NewPost) => sendJson('POST', '/api/admin/signals/posts', v));
export const useDeletePost = () => usePostsMutation((id: string) => sendJson('DELETE', `/api/admin/signals/posts/${id}`));
