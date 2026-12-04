import { useMemo } from 'react';
import { useAuthorBook, type AuthorDTO } from '../../entities/author/api/authors';
import { CATALOG, type CatalogStrategy } from '../../entities/strategy/model/catalog';
import { useT } from '../../shared/i18n';

export interface AuthorGroup {
  author: AuthorDTO;
  list: CatalogStrategy[];
}

/** Authors with at least one strategy, each with their strategies (plus a "no author" bucket for the rest). */
export function useAuthorGroups(): AuthorGroup[] {
  const t = useT();
  const { authors, authorOf } = useAuthorBook();
  return useMemo(() => {
    const noAuthor: AuthorDTO = { id: '', name: t('authors.none'), bio: '', about: '', socials: {}, avatar: null, color: '#8c8c8c', sortOrder: 99 };
    return [...authors, noAuthor]
      .map((author) => ({ author, list: CATALOG.filter((s) => (authorOf(s.id)?.id ?? '') === author.id) }))
      .filter((g) => g.list.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authors, authorOf]);
}
