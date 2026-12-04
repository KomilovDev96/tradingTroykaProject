/** Banner button targets. Only app-relative paths and http(s) URLs are ever rendered as links. */
export type BannerLink = { kind: 'internal'; to: string } | { kind: 'external'; href: string };

export function parseBannerLink(raw: string | null | undefined): BannerLink | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (value.startsWith('/')) {
    // "//host" and "/\host" are protocol-relative tricks, not app paths.
    return value.startsWith('//') || value.includes('\\') ? null : { kind: 'internal', to: value };
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? { kind: 'external', href: url.toString() } : null;
  } catch {
    return null;
  }
}

/** The editor's check; empty is fine (a banner without a button). */
export const isValidBannerLink = (raw: string): boolean => raw.trim() === '' || parseBannerLink(raw.trim()) !== null;
