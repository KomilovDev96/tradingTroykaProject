import type { SocialKey } from '../../entities/author/api/authors';

const HANDLE_BASE: Partial<Record<SocialKey, string>> = {
  telegram: 'https://t.me/',
  instagram: 'https://instagram.com/',
  x: 'https://x.com/',
};

/**
 * Normalizes what an admin typed into a full http(s) URL: '' for empty, null for something unacceptable.
 * Mirrors the backend (which is the authority); here it gives instant feedback in the form.
 */
export function normalizeSocial(key: SocialKey, raw: string): string | null {
  const value = raw.trim();
  if (value === '') return '';
  if (value.length > 300) return null;
  const base = HANDLE_BASE[key];
  if (base && value.startsWith('@')) {
    const handle = value.slice(1);
    return /^[A-Za-z0-9._]{1,64}$/.test(handle) ? base + handle : null;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value) && !/^https?:\/\//i.test(value) && !/^[A-Za-z0-9.-]+:\d+(\/|$)/.test(value)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** For rendering: only plain http(s) links ever become an href. */
export const isSafeHttpUrl = (value: string): boolean => /^https?:\/\//i.test(value);
