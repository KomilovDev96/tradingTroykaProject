import { readSetting, writeSetting } from '../db/aiRepository';
import { getBriefing, type Briefing } from '../ai/briefing';
import { eventsAround, type CalendarEvent } from '../marketdata/calendar';
import { getHeadlines } from '../marketdata/news';

/**
 * Sends the briefing, high-impact event reminders and a gold headlines digest to a Telegram group through a bot.
 * The bot token is write-only (the API only returns a mask) and lives in Postgres. Everything here is best effort:
 * a failed send is logged and shown on the page, it never affects trading.
 */
export interface TelegramOptions {
  /** Every new briefing of the day. */
  briefing: boolean;
  /** A reminder 30 minutes before a high-impact USD event. */
  events: boolean;
  /** An hourly digest of the newest gold headlines. */
  headlines: boolean;
}

interface Config {
  token: string | null;
  chatId: string;
  enabled: boolean;
  options: TelegramOptions;
}

const K = {
  token: 'tg.token',
  chatId: 'tg.chatId',
  enabled: 'tg.enabled',
  options: 'tg.options',
  lastBriefing: 'tg.lastBriefing',
  lastDigest: 'tg.lastDigest',
  reminded: 'tg.reminded',
} as const;

const TICK_MS = 60_000;
const EVENT_REMINDER_MIN = 30;
const DIGEST_EVERY_MS = 60 * 60_000;
const DIGEST_MAX = 6;
const STRONG = /\b(gold|xau|bullion|fed|fomc|powell|nfp|payroll|cpi|pce|inflation|dollar|dxy|yield|tariff|war|iran|israel)\b/i;

let cfg: Config = { token: null, chatId: '', enabled: false, options: { briefing: true, events: true, headlines: false } };
let lastError: string | null = null;
let lastSentAt: number | null = null;
let lastBriefingSent = 0;
let lastDigestAt = 0;
let reminded: string[] = [];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function loadTelegram(): Promise<void> {
  try {
    const [token, chatId, enabled, options, lb, ld, rem] = await Promise.all(Object.values(K).map(readSetting));
    let opts = cfg.options;
    try {
      if (options) opts = { ...opts, ...(JSON.parse(options) as Partial<TelegramOptions>) };
    } catch {
      // keep defaults
    }
    cfg = { token: token || null, chatId: chatId || '', enabled: enabled === 'true', options: opts };
    lastBriefingSent = Number(lb) || 0;
    lastDigestAt = Number(ld) || 0;
    try {
      reminded = rem ? (JSON.parse(rem) as string[]) : [];
    } catch {
      reminded = [];
    }
  } catch (err) {
    console.error('[telegram] Failed to load settings:', err);
  }
}

export function maskToken(token: string | null): string | null {
  if (!token) return null;
  const id = token.split(':')[0];
  return `${id}:••••${token.slice(-3)}`;
}

export function describeTelegram() {
  return {
    configured: Boolean(cfg.token && cfg.chatId),
    tokenMask: maskToken(cfg.token),
    chatId: cfg.chatId,
    enabled: cfg.enabled,
    options: cfg.options,
    lastError,
    lastSentAt,
  };
}

export interface TelegramPatch {
  /** Omitted or empty → keep the stored token. */
  token?: string;
  chatId?: string;
  enabled?: boolean;
  options?: Partial<TelegramOptions>;
}

export async function saveTelegram(patch: TelegramPatch): Promise<void> {
  if (patch.token && patch.token.trim()) await writeSetting(K.token, patch.token.trim());
  if (patch.chatId !== undefined) await writeSetting(K.chatId, patch.chatId.trim());
  if (patch.enabled !== undefined) await writeSetting(K.enabled, String(patch.enabled));
  if (patch.options) await writeSetting(K.options, JSON.stringify({ ...cfg.options, ...patch.options }));
  await loadTelegram();
}

export async function clearTelegramToken(): Promise<void> {
  await writeSetting(K.token, '');
  await writeSetting(K.enabled, 'false');
  await loadTelegram();
}

/** One Bot API call. The error text comes from Telegram's own description and never contains the token. */
async function call<T>(method: string, body: Record<string, unknown>, token = cfg.token): Promise<T> {
  if (!token) throw new Error('Токен бота не задан');
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('Не удалось связаться с Telegram');
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!res.ok || !data?.ok) throw new Error(`Telegram: ${data?.description ?? `ошибка ${res.status}`}`);
  return data.result as T;
}

/** Sends to the saved chat. Records the outcome for the page. */
export async function sendText(text: string): Promise<void> {
  if (!cfg.token || !cfg.chatId) throw new Error('Не заданы токен бота и чат');
  try {
    await call('sendMessage', { chat_id: cfg.chatId, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true });
    lastSentAt = Date.now();
    lastError = null;
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    throw err;
  }
}

export const sendTest = () => sendText('✅ <b>Проверка связи</b>\nБот подключён: сюда будут приходить новости по золоту.');

const BIAS: Record<Briefing['bias'], string> = { bullish: '🟢 бычий', bearish: '🔴 медвежий', neutral: '⚪ нейтральный' };
const ADVICE: Record<Briefing['advice'], string> = { normal: 'торговать можно', cautious: '⚠️ осторожно', 'no-trade': '⛔ не торговать' };

export function formatBriefingMessage(b: Briefing): string {
  const time = new Date(b.createdAt).toISOString().slice(11, 16);
  return [
    `📰 <b>Брифинг по золоту</b> · ${time} UTC`,
    `Фон: ${BIAS[b.bias]} (${b.score >= 0 ? '+' : ''}${b.score}) · Совет: ${ADVICE[b.advice]}`,
    b.adviceReason ? `<i>${esc(b.adviceReason)}</i>` : '',
    '',
    esc(b.summary),
    b.drivers.length ? `\n${b.drivers.map((d) => `• ${esc(d)}`).join('\n')}` : '',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n')
    .trim();
}

export async function sendBriefingNow(): Promise<void> {
  const b = getBriefing();
  if (!b) throw new Error('Брифинга ещё нет — обновите его на странице');
  await sendText(formatBriefingMessage(b));
  lastBriefingSent = b.createdAt;
  await writeSetting(K.lastBriefing, String(lastBriefingSent)).catch(() => undefined);
}

function digestItems(since: number) {
  return getHeadlines(Date.now(), 24, 60)
    .filter((h) => h.time > since && STRONG.test(h.title))
    .slice(0, DIGEST_MAX);
}

export async function sendHeadlinesNow(): Promise<number> {
  const items = getHeadlines(Date.now(), 12, 60).filter((h) => STRONG.test(h.title)).slice(0, DIGEST_MAX);
  if (items.length === 0) throw new Error('Свежих заголовков по золоту нет');
  await sendText(`🗞 <b>Новости по золоту</b>\n${items.map((h) => `• [${esc(h.source)}] ${esc(h.title)}`).join('\n')}`);
  return items.length;
}

const eventKey = (e: CalendarEvent) => `${e.time}|${e.title}`;

function formatReminder(e: CalendarEvent, minutes: number): string {
  const time = new Date(e.time).toISOString().slice(11, 16);
  return [
    `⏰ <b>Через ${minutes} мин — ${esc(e.title)}</b> (США, ${e.impact})`,
    `${time} UTC${e.forecast ? ` · прогноз ${esc(e.forecast)}` : ''}${e.previous ? ` · пред. ${esc(e.previous)}` : ''}`,
    'Возможна сильная волатильность по золоту.',
  ].join('\n');
}

export interface TelegramChat {
  id: string;
  title: string;
  type: string;
}

/** Chats that wrote to the bot (or where it was added) — lets the admin pick the group without knowing its id. */
export async function listChats(token?: string): Promise<TelegramChat[]> {
  const updates = await call<Array<Record<string, { chat?: { id: number; title?: string; username?: string; first_name?: string; type: string } } | number>>>(
    'getUpdates',
    { limit: 100, timeout: 0, allowed_updates: ['message', 'channel_post', 'my_chat_member'] },
    token ?? cfg.token,
  );
  const chats = new Map<string, TelegramChat>();
  for (const u of updates) {
    for (const part of Object.values(u)) {
      const chat = typeof part === 'object' && part ? (part as { chat?: { id: number; title?: string; username?: string; first_name?: string; type: string } }).chat : undefined;
      if (chat) chats.set(String(chat.id), { id: String(chat.id), title: chat.title ?? chat.username ?? chat.first_name ?? String(chat.id), type: chat.type });
    }
  }
  return [...chats.values()];
}

async function tick() {
  if (!cfg.enabled || !cfg.token || !cfg.chatId) return;
  const now = Date.now();
  try {
    const b = getBriefing();
    if (cfg.options.briefing && b && b.createdAt > lastBriefingSent) await sendBriefingNow();

    if (cfg.options.events) {
      for (const e of eventsAround(now, 0, 1)) {
        const minutes = Math.ceil((e.time - now) / 60_000);
        if (e.impact !== 'High' || e.country !== 'USD' || minutes <= 0 || minutes > EVENT_REMINDER_MIN || reminded.includes(eventKey(e))) continue;
        await sendText(formatReminder(e, minutes));
        reminded = [...reminded, eventKey(e)].slice(-60);
        await writeSetting(K.reminded, JSON.stringify(reminded)).catch(() => undefined);
      }
    }

    if (cfg.options.headlines) {
      if (lastDigestAt === 0) {
        lastDigestAt = now; // do not flood the group with the backlog on first enable
        await writeSetting(K.lastDigest, String(now)).catch(() => undefined);
      } else if (now - lastDigestAt >= DIGEST_EVERY_MS) {
        const items = digestItems(lastDigestAt);
        if (items.length > 0) await sendText(`🗞 <b>Новости по золоту</b>\n${items.map((h) => `• [${esc(h.source)}] ${esc(h.title)}`).join('\n')}`);
        lastDigestAt = now;
        await writeSetting(K.lastDigest, String(now)).catch(() => undefined);
      }
    }
  } catch (err) {
    console.error('[telegram] Auto-send failed:', err instanceof Error ? err.message : err);
  }
}

export function startTelegramNotifier(): void {
  setInterval(() => void tick(), TICK_MS).unref();
}
