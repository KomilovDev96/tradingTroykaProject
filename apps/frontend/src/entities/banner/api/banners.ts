import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, sendJson } from '../../../shared/api/httpClient';

export interface BannerDTO {
  id: string;
  title: string;
  text: string;
  buttonLabel: string;
  linkUrl: string;
  image: string;
  active: boolean;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
}

export interface BannerInput {
  title: string;
  text: string;
  buttonLabel: string;
  linkUrl: string;
  image: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export const BANNER_LIMITS = { title: 80, text: 200, button: 30, imageChars: 600_000 } as const;

const PUBLIC_KEY = ['banners'] as const;
const ALL_KEY = ['banners', 'all'] as const;

/** What the home page shows (active, inside their dates, in order). A failure just means "no banners". */
export function useBannersQuery() {
  return useQuery({
    queryKey: PUBLIC_KEY,
    queryFn: async () => (await getJson<{ banners: BannerDTO[] }>('/api/banners')).banners,
    staleTime: 60_000,
    retry: false,
  });
}

/** Super admin editor list: everything, including disabled and out-of-date banners. */
export function useAllBannersQuery() {
  return useQuery({ queryKey: ALL_KEY, queryFn: async () => (await getJson<{ banners: BannerDTO[] }>('/api/banners/all')).banners });
}

function useBannerMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: PUBLIC_KEY }) });
}

export const useCreateBanner = () => useBannerMutation((v: BannerInput) => sendJson('POST', '/api/banners', v));
export const useUpdateBanner = () => useBannerMutation((v: { id: string } & Partial<BannerInput>) => {
  const { id, ...body } = v;
  return sendJson('PATCH', `/api/banners/${id}`, body);
});
export const useDeleteBanner = () => useBannerMutation((id: string) => sendJson('DELETE', `/api/banners/${id}`));
export const useReorderBanners = () => useBannerMutation((ids: string[]) => sendJson('PUT', '/api/banners/order', { ids }));
