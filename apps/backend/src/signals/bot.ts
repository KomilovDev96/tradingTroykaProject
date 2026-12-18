import { readSetting, writeSetting } from '../db/aiRepository';
import { prisma } from '../db/prisma';
import { env } from '../env';
import { sentEntry } from './sentEntry';

/** The bot that posts signals: its own token from the admin panel, else the server's Mini App bot. */
const TOKEN_KEY = 'signals.token';
const CHATS_KEY = 'signals.seenChats';

export async function signalToken(): Promise<{ token: string | null; own: boolean }> {
  const own = await readSetting(TOKEN_KEY);
  return own ? { token: own, own: true } : { token: env.telegramBotToken, own: false };
}

export const saveSignalToken = (token: string) => writeSetting(TOKEN_KEY, token);

/** Runs a send call and writes it into the history, delivered or not. A failed write never stops a message. */
async function logged<T>(method: string, body: Record<string, unknown>, call: Promise<T>): Promise<T> {
  const entry = sentEntry(method, body);
  if (!entry) return call;
  const save = (error: string | null) =>
    prisma.botMessage.create({ data: { ...entry, error } }).catch((err) => console.error('[signals] history not saved:', err instanceof Error ? err.message : err));
  try {
    const result = await call;
    void save(null);
    return result;
  } catch (err) {
    void save(err instanceof Error ? err.message : String(err));
    throw err;
  }
}

/** One Bot API call. The error text is Telegram's own description and never contains the token. */
export async function callBot<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  return logged(method, body, request<T>(token, method, { headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) }));
}

/** A picture with its text under it. */
export function sendPhoto<T>(token: string, fields: Record<string, unknown>, png: Buffer): Promise<T> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  form.set('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'chart.png');
  return logged('sendPhoto', fields, request<T>(token, 'sendPhoto', { body: form }));
}

/** A file (the Excel report) with a short caption. */
export function sendDocument<T>(token: string, fields: Record<string, unknown>, file: Buffer, filename: string): Promise<T> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  form.set('document', new Blob([new Uint8Array(file)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
  return logged('sendDocument', fields, request<T>(token, 'sendDocument', { body: form }));
}

async function request<T>(token: string, method: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { ...init, method: 'POST', signal: AbortSignal.timeout(30_000) });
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
