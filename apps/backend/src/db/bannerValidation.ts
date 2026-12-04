/** Pure validation/sanitizing of home-page banner input (no database), so it can be tested on its own. */
import { normalizeSocial } from './authorValidation';

export const TITLE_MAX = 80;
export const TEXT_MAX = 200;
export const BUTTON_MAX = 30;
const LINK_MAX = 300;
/** Cap on the data URL (≈ 450 KB of image). The JSON body limit for /api/banners is set above this. */
export const IMAGE_MAX = 600_000;
const IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
/** Bundled artwork served by the frontend (public/banners), e.g. the opt-in example banners. */
const STATIC_IMAGE_RE = /^\/banners\/[A-Za-z0-9._-]{1,80}\.(svg|png|jpe?g|webp)$/;
export const isValidBannerImage = (v: unknown): v is string =>
  typeof v === 'string' && (STATIC_IMAGE_RE.test(v) || (v.length <= IMAGE_MAX && IMAGE_RE.test(v)));

/**
 * A banner link is either an app-relative path ("/strategies", never "//host" or "/\host") or an http(s) URL.
 * Returns the normalized value, '' for empty, or null when unacceptable (javascript:, data:, ... are rejected).
 */
export function sanitizeLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === '') return '';
  if (value.length > LINK_MAX) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s\\]/.test(value)) return null;
  if (value.startsWith('/')) return value.startsWith('//') ? null : value;
  return normalizeSocial('website', value);
}

/** ISO date/time string -> Date; null/'' -> null (no limit); anything else -> undefined (invalid). */
export function parseDate(raw: unknown): Date | null | undefined {
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Is a banner with this window visible at `now`? */
export function inDateRange(startsAt: Date | null, endsAt: Date | null, now: Date): boolean {
  if (startsAt && now < startsAt) return false;
  if (endsAt && now > endsAt) return false;
  return true;
}

export interface BannerInput {
  title: string;
  text: string;
  buttonLabel: string;
  linkUrl: string;
  image: string;
  active: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

/** Validates a create/update body. `partial` = PATCH (absent fields stay untouched). null = invalid. */
export function parseBannerInput(body: unknown, partial: boolean): Partial<BannerInput> | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const out: Partial<BannerInput> = {};

  const str = (key: 'title' | 'text' | 'buttonLabel', max: number): boolean => {
    if (b[key] === undefined) {
      if (!partial) out[key] = '';
      return true;
    }
    if (typeof b[key] !== 'string') return false;
    const v = (b[key] as string).trim();
    if (v.length > max) return false;
    out[key] = v;
    return true;
  };
  if (!str('title', TITLE_MAX) || !str('text', TEXT_MAX) || !str('buttonLabel', BUTTON_MAX)) return null;

  if (b.linkUrl !== undefined) {
    const link = sanitizeLink(b.linkUrl);
    if (link === null) return null;
    out.linkUrl = link;
  } else if (!partial) out.linkUrl = '';

  if (b.image !== undefined) {
    if (!isValidBannerImage(b.image)) return null;
    out.image = b.image;
  } else if (!partial) return null; // a banner without a picture makes no sense

  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean') return null;
    out.active = b.active;
  } else if (!partial) out.active = true;

  for (const key of ['startsAt', 'endsAt'] as const) {
    if (b[key] !== undefined) {
      const d = parseDate(b[key]);
      if (d === undefined) return null;
      out[key] = d;
    } else if (!partial) out[key] = null;
  }
  if (out.startsAt && out.endsAt && out.startsAt > out.endsAt) return null;

  // A link alone makes the whole banner clickable; a button label needs a link to point to.
  if (!partial) {
    if (out.buttonLabel && !out.linkUrl) return null;
  }
  return out;
}
