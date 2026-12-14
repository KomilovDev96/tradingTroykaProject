import { readSetting, writeSetting } from '../db/aiRepository';
import { env } from '../env';

/** The bot that posts signals: its own token from the admin panel, else the server's Mini App bot. */
const TOKEN_KEY = 'signals.token';
const CHATS_KEY = 'signals.seenChats';

export async function signalToken(): Promise<{ token: string | null; own: boolean }> {
  const own = await readSetting(TOKEN_KEY);
  return own ? { token: own, own: true } : { token: env.telegramBotToken, own: false };
}

export const saveSignalToken = (token: string) => writeSetting(TOKEN_KEY, token);

/** One Bot API call. The error text is Telegram's own description and never contains the token. */
export async function callBot<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('Не удалось связаться с Telegram');
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!data?.ok) throw new Error(`Telegram: ${data?.description ?? `ошибка ${res.status}`}`);
  return data.result as T;
}

export interface SeenChat {
  id: string;
  title: string;
}

export async function listSeenChats(): Promise<SeenChat[]> {
  try {
    return JSON.parse((await readSetting(CHATS_KEY)) || '[]') as SeenChat[];
  } catch {
    return [];
  }
}

/** The server bot was added to (or removed from) a channel or group: remember it so it can be picked in the admin panel. */
export async function rememberChat(chat: SeenChat, present: boolean): Promise<void> {
  const rest = (await listSeenChats()).filter((c) => c.id !== chat.id);
  await writeSetting(CHATS_KEY, JSON.stringify(present ? [chat, ...rest].slice(0, 20) : rest));
}
