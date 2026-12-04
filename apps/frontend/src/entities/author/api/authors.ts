import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, sendJson } from '../../../shared/api/httpClient';
import { AUTHORS, CATALOG } from '../../strategy/model/catalog';
import { useT } from '../../../shared/i18n';

export const SOCIAL_KEYS = ['telegram', 'instagram', 'youtube', 'x', 'facebook', 'website'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type Socials = Partial<Record<SocialKey, string>>;

export interface AuthorDTO {
  id: string;
  name: string;
  /** Short description: shown on cards and list rows. */
  bio: string;
  /** Optional longer text for the author page. */
  about?: string;
  socials?: Socials;
  avatar: string | null;
  color: string;
  sortOrder: number;
}
export type Assignments = Record<string, string | undefined>;
export interface AuthorInput {
  name: string;
  bio: string;
  about: string;
  socials: Socials;
  color: string;
  avatar: string | null;
}

const KEY = ['authors'] as const;

export function useAuthorsQuery() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<{ authors: AuthorDTO[]; assignments: Assignments }>('/api/authors'), staleTime: 60_000 });
}

function useAuthorMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) });
}

export const useCreateAuthor = () => useAuthorMutation((v: AuthorInput) => sendJson('POST', '/api/authors', v));
export const useUpdateAuthor = () => useAuthorMutation((v: { id: string } & Partial<AuthorInput>) => sendJson('PATCH', `/api/authors/${v.id}`, { ...v, id: undefined }));
export const useDeleteAuthor = () => useAuthorMutation((id: string) => sendJson('DELETE', `/api/authors/${id}`));
export const useSaveAssignments = () => useAuthorMutation((v: Assignments) => sendJson('PUT', '/api/authors/assignments', v));

/**
 * The authors the client shows. Until the server answers (or if it has none) the built-in defaults
 * stand in, so the showcase is never empty.
 */
export function useAuthorBook() {
  const t = useT();
  const { data } = useAuthorsQuery();
  const authors: AuthorDTO[] =
    data?.authors ?? AUTHORS.map((a, i) => ({ id: a.id, name: t(a.nameKey), bio: t(a.bioKey), about: '', socials: {}, avatar: null, color: a.color, sortOrder: i }));
  const assignments = data?.assignments ?? {};
  const authorOf = (strategyId: string) => {
    const id = data ? assignments[strategyId] : (assignments[strategyId] ?? CATALOG.find((s) => s.id === strategyId)?.authorId);
    return authors.find((a) => a.id === id);
  };
  return { authors, authorOf };
}
