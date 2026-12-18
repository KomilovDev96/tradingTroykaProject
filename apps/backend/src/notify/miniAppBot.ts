import { createHmac } from 'node:crypto';
import { env } from '../env';
import { rememberChat } from '../signals/bot';
import { miniAppActive } from './miniAppSwitch';

/**
 * The Mini App bot: answers any message with a button that opens the app. Telegram pushes updates to a webhook
 * (registered at startup), so no polling loop runs and nothing else has to be hosted.
 */

const WEBHOOK_PATH = '/api/telegram/webhook';

/** Telegram echoes this back in a header; only requests carrying it are accepted. Derived from the token, nothing extra to store. */
export const webhookSecret = (): string => createHmac('sha256', env.telegramBotToken ?? '').update('troyka-webhook').digest('hex').slice(0, 48);

async function api(method: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!json?.ok) throw new Error(`Telegram ${method}: ${json?.description ?? res.status}`);
  return json;
}

const TEXTS: Record<'ru' | 'uz', { text: string; button: string }> = {
  uz: {
    text: '<b>VantoraFX</b> ga xush kelibsiz!\n\nSignallar, strategiyalar va virtual savdo — hammasi ilovada. Boşlaş uçun tugmani bosing.',
    button: '🚀 Ilovani oçiş',
  },
  ru: {
    text: '<b>VantoraFX</b>: добро пожаловать!\n\nСигналы, стратегии и виртуальная торговля — всё в приложении. Нажмите кнопку, чтобы начать.',
    button: '🚀 Открыть приложение',
  },
};

interface Update {
  my_chat_member?: { chat: { id: number; type: string; title?: string }; new_chat_member: { status: string } };
  message?: { chat: { id: number; type: string }; from?: { language_code?: string }; text?: string };
}

/** Any private message → a short greeting and the button that opens the Mini App. */
export async function handleBotUpdate(update: Update): Promise<void> {
  const membership = update.my_chat_member;
  if (membership && membership.chat.type !== 'private') {
    const present = !['left', 'kicked'].includes(membership.new_chat_member.status);
    await rememberChat({ id: String(membership.chat.id), title: membership.chat.title ?? String(membership.chat.id) }, present);
    return;
  }
  const message = update.message;
  if (!message || message.chat.type !== 'private') return;
  const lang = message.from?.language_code?.startsWith('ru') ? 'ru' : 'uz';
  const { text, button } = TEXTS[lang];
  if (!(await miniAppActive())) {
    await api('sendMessage', { chat_id: message.chat.id, text: lang === 'ru' ? 'Приложение временно выключено.' : 'Ilova vaqtincha öçirilgan.' });
    return;
  }
  await api('sendMessage', {
    chat_id: message.chat.id,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: button, web_app: { url: env.frontendOrigin } }]] },
  });
}

/** Points the bot at this server. Skipped without a token or without a public https address (local development). */
export async function registerBotWebhook(): Promise<void> {
  if (!env.telegramBotToken || !env.frontendOrigin.startsWith('https://')) return;
  try {
    await api('setWebhook', {
      url: `${env.frontendOrigin}${WEBHOOK_PATH}`,
      secret_token: webhookSecret(),
      allowed_updates: ['message', 'my_chat_member'],
      drop_pending_updates: true,
    });
    console.log('[telegram] Mini App bot webhook registered');
  } catch (err) {
    console.error('[telegram] Webhook registration failed:', err instanceof Error ? err.message : err);
  }
}
