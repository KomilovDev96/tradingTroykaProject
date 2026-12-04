/** Pure validation/sanitizing of author input (no database), so it can be tested on its own. */

export const SOCIAL_KEYS = ['telegram', 'instagram', 'youtube', 'x', 'facebook', 'website'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type Socials = Partial<Record<SocialKey, string>>;

export const BIO_MAX = 160;
export const ABOUT_MAX = 1000;
export const NAME_MAX = 60;
const URL_MAX = 300;

/** `@handle` shortcuts: where a bare handle points to. */
const HANDLE_BASE: Partial<Record<SocialKey, string>> = {
  telegram: 'https://t.me/',
  instagram: 'https://instagram.com/',
  x: 'https://x.com/',
};
const HANDLE_RE = /^[A-Za-z0-9._]{1,64}$/;

/** Returns a normalized https/http URL, '' for an empty value, or null if the value is not acceptable. */
export function normalizeSocial(key: SocialKey, raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === '') return '';
  if (value.length > URL_MAX) return null;
  const base = HANDLE_BASE[key];
  if (base && value.startsWith('@')) {
    const handle = value.slice(1);
    return HANDLE_RE.test(handle) ? base + handle : null;
  }
  // Only http(s) is accepted; a bare "example.com/x" gets https://. Anything with another scheme (javascript:, data:...) is rejected.
  const hasScheme = /^[A-Za-z][A-Za-z0-9+.-]*:/.test(value);
  if (hasScheme && !/^https?:\/\//i.test(value)) {
    // "example.com:8080" looks like a scheme to the regexp but is host:port.
    if (!/^[A-Za-z0-9.-]+:\d+(\/|$)/.test(value)) return null;
  }
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  if (!url.hostname.includes('.')) return null;
  return url.toString();
}

/** Whitelisted keys only; empty values are dropped. Returns null if anything is invalid. */
export function sanitizeSocials(input: unknown): Socials | null {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const src = input as Record<string, unknown>;
  const out: Socials = {};
  for (const k of Object.keys(src)) {
    if (!(SOCIAL_KEYS as readonly string[]).includes(k)) return null;
  }
  for (const key of SOCIAL_KEYS) {
    if (src[key] === undefined || src[key] === null) continue;
    const url = normalizeSocial(key, src[key]);
    if (url === null) return null;
    if (url !== '') out[key] = url;
  }
  return out;
}

/** Reads stored JSON defensively (legacy rows, manual edits): keeps only valid whitelisted entries. */
export function readSocials(stored: unknown): Socials {
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const out: Socials = {};
  for (const key of SOCIAL_KEYS) {
    const v = (stored as Record<string, unknown>)[key];
    const url = typeof v === 'string' ? normalizeSocial(key, v) : null;
    if (url) out[key] = url;
  }
  return out;
}

export interface AuthorInput {
  name: string;
  bio: string;
  about: string;
  socials: Socials;
  avatar: string | null;
  color: string;
}

/** Validates a create/update body. `partial` = PATCH (absent fields stay untouched). null = invalid. */
export function parseAuthorInput(body: unknown, partial: boolean): Partial<AuthorInput> | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const out: Partial<AuthorInput> = {};
  if (b.name !== undefined || !partial) {
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > NAME_MAX) return null;
    out.name = name;
  }
  if (b.bio !== undefined) {
    if (typeof b.bio !== 'string') return null;
    const bio = b.bio.trim();
    if (bio.length > BIO_MAX) return null;
    out.bio = bio;
  } else if (!partial) out.bio = '';
  if (b.about !== undefined) {
    if (typeof b.about !== 'string') return null;
    const about = b.about.trim();
    if (about.length > ABOUT_MAX) return null;
    out.about = about;
  } else if (!partial) out.about = '';
  if (b.socials !== undefined) {
    const socials = sanitizeSocials(b.socials);
    if (!socials) return null;
    out.socials = socials;
  } else if (!partial) out.socials = {};
  if (b.color !== undefined) {
    if (typeof b.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(b.color)) return null;
    out.color = b.color;
  } else if (!partial) out.color = '#1677ff';
  if (b.avatar !== undefined) {
    if (b.avatar !== null && (typeof b.avatar !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.avatar) || b.avatar.length > 60000)) return null;
    out.avatar = b.avatar as string | null;
  } else if (!partial) out.avatar = null;
  return out;
}
