import { randomBytes, randomInt } from 'node:crypto';

/**
 * Sign-in through the bot, without a password. The site makes a one-time request and opens the bot with its code;
 * the person presses «confirm» there; the browser, which alone holds the poll token, then gets the session.
 * The same digits are shown on the site and in the bot, so a link sent by somebody else is noticed.
 * Kept in memory: a request lives ten minutes, and after a restart the person just presses the button again.
 */

const TTL = 10 * 60_000;
const MAX_PENDING = 5000;

export interface TelegramPerson {
  telegramId: string;
  username: string | null;
  name: string;
}

export interface PendingLogin {
  code: string;
  pollToken: string;
  digits: string;
  /** Set when a signed-in account is connecting its Telegram instead of signing in. */
  accountId: string | null;
  person: TelegramPerson | null;
  expires: number;
}

const pending = new Map<string, PendingLogin>();

function sweep(now: number) {
  for (const [code, item] of pending) if (item.expires <= now) pending.delete(code);
}

export function startBotLogin(accountId: string | null, now = Date.now()): PendingLogin | null {
  sweep(now);
  if (pending.size >= MAX_PENDING) return null;
  const item: PendingLogin = {
    code: randomBytes(16).toString('hex'),
    pollToken: randomBytes(32).toString('hex'),
    digits: String(randomInt(1000, 10_000)),
    accountId,
    person: null,
    expires: now + TTL,
  };
  pending.set(item.code, item);
  return item;
}

export function findByCode(code: string, now = Date.now()): PendingLogin | null {
  const item = pending.get(code);
  return item && item.expires > now ? item : null;
}

/** The person pressed «confirm» in the bot. Only the first confirmation counts. */
export function confirmBotLogin(code: string, person: TelegramPerson, now = Date.now()): boolean {
  const item = findByCode(code, now);
  if (!item || item.person) return false;
  item.person = person;
  return true;
}

export const dropBotLogin = (code: string) => void pending.delete(code);

/** What the waiting browser gets: nothing yet, expired, or who confirmed (handed out once). */
export function takeBotLogin(pollToken: string, now = Date.now()): 'waiting' | 'expired' | PendingLogin {
  for (const item of pending.values()) {
    if (item.pollToken !== pollToken) continue;
    if (item.expires <= now) break;
    if (!item.person) return 'waiting';
    pending.delete(item.code);
    return item;
  }
  return 'expired';
}
