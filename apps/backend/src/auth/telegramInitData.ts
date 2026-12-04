import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TelegramUser {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
}

export type InitDataError = 'INITDATA_INVALID' | 'INITDATA_EXPIRED';

/** Telegram recommends rejecting stale data; 24 h is the documented example. */
export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;

/**
 * Validates Mini App `initData` per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app:
 * secret = HMAC_SHA256(key = "WebAppData", message = bot token); hash = hex(HMAC_SHA256(key = secret, message = data-check-string)).
 * The hash is compared in constant time. `nowSec` is injectable for tests.
 */
export function validateInitData(
  initData: string,
  botToken: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): { ok: true; user: TelegramUser } | { ok: false; error: InitDataError } {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return { ok: false, error: 'INITDATA_INVALID' };
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dataCheckString).digest();
  const actual = Buffer.from(hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return { ok: false, error: 'INITDATA_INVALID' };

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || authDate <= 0) return { ok: false, error: 'INITDATA_INVALID' };
  if (nowSec - authDate > INIT_DATA_MAX_AGE_SEC || authDate - nowSec > 300) return { ok: false, error: 'INITDATA_EXPIRED' };

  let raw: unknown;
  try {
    raw = JSON.parse(params.get('user') ?? '');
  } catch {
    return { ok: false, error: 'INITDATA_INVALID' };
  }
  const u = raw as { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown; is_bot?: unknown };
  if (typeof u?.id !== 'number' || !Number.isSafeInteger(u.id) || u.id <= 0 || u.is_bot === true) return { ok: false, error: 'INITDATA_INVALID' };
  return {
    ok: true,
    user: {
      id: u.id,
      firstName: typeof u.first_name === 'string' ? u.first_name : '',
      lastName: typeof u.last_name === 'string' ? u.last_name : null,
      username: typeof u.username === 'string' ? u.username : null,
    },
  };
}
