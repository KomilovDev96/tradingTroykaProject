import { createHmac } from 'node:crypto';
import { confirmBotLogin, dropBotLogin, findByCode } from '../access/botLogin';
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
  callback_query?: { id: string; data?: string; from: { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string }; message?: { chat: { id: number }; message_id: number } };
}

const LOGIN = {
  uz: {
    ask: (digits: string) => `<b>VantoraFX saytiga kirish</b>\n\nSaytdagi kod: <b>${digits}</b>\n\nKod bir xil bo‘lsa va kirishni o‘zingiz boshlagan bo‘lsangiz, tasdiqlang. Aks holda bekor qiling: kimdir sizning nomingizdan kirmoqchi.`,
    yes: '✅ Tasdiqlash', no: '✖️ Bekor qilish', done: '✅ Tasdiqlandi. Saytga qayting.', cancelled: 'Bekor qilindi.', expired: 'So‘rov eskirgan. Saytda qaytadan bosing.',
  },
  ru: {
    ask: (digits: string) => `<b>Вход на сайт VantoraFX</b>\n\nКод на сайте: <b>${digits}</b>\n\nПодтверждайте, только если код совпадает и вход начали вы сами. Иначе отмените: кто-то пытается войти под вашим именем.`,
    yes: '✅ Подтвердить', no: '✖️ Отменить', done: '✅ Подтверждено. Вернитесь на сайт.', cancelled: 'Отменено.', expired: 'Запрос устарел. Нажмите кнопку на сайте ещё раз.',
  },
} as const;

const languageOf = (code: string | undefined): 'ru' | 'uz' => (code?.startsWith('ru') ? 'ru' : 'uz');

/** «Confirm» or «cancel» under the sign-in question. */
async function answerLogin(query: NonNullable<Update['callback_query']>): Promise<void> {
  const [action, code = ''] = (query.data ?? '').split(':');
  if (action !== 'ok' && action !== 'no') return;
  const texts = LOGIN[languageOf(query.from.language_code)];
  let text: string = texts.expired;
  if (action === 'no') {
    dropBotLogin(code);
    text = texts.cancelled;
  } else {
    const name = [query.from.first_name, query.from.last_name].filter(Boolean).join(' ').trim().slice(0, 60) || query.from.username || 'Telegram';
    if (confirmBotLogin(code, { telegramId: String(query.from.id), username: query.from.username ?? null, name })) text = texts.done;
  }
  await api('answerCallbackQuery', { callback_query_id: query.id });
  if (query.message) await api('editMessageText', { chat_id: query.message.chat.id, message_id: query.message.message_id, text });
}

/** Any private message → a short greeting and the button that opens the Mini App. */
export async function handleBotUpdate(update: Update): Promise<void> {
  if (update.callback_query) return answerLogin(update.callback_query);
  const membership = update.my_chat_member;
  if (membership && membership.chat.type !== 'private') {
    const present = !['left', 'kicked'].includes(membership.new_chat_member.status);
    await rememberChat({ id: String(membership.chat.id), title: membership.chat.title ?? String(membership.chat.id) }, present);
    return;
  }
  const message = update.message;
  if (!message || message.chat.type !== 'private') return;
  const lang = languageOf(message.from?.language_code);
  const login = /^\/start login_([0-9a-f]+)$/.exec(message.text ?? '');
  if (login) {
    const request = findByCode(login[1]!);
    const texts = LOGIN[lang];
    await api('sendMessage', {
      chat_id: message.chat.id,
      text: request ? texts.ask(request.digits) : texts.expired,
      parse_mode: 'HTML',
      ...(request ? { reply_markup: { inline_keyboard: [[{ text: texts.yes, callback_data: `ok:${request.code}` }, { text: texts.no, callback_data: `no:${request.code}` }]] } } : {}),
    });
    return;
  }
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

let username = env.telegramBotUsername;
/** The bot's @name, for the link that opens it; null without a bot. */
export async function botUsername(): Promise<string | null> {
  if (!env.telegramBotToken) return null;
  username ??= ((await api('getMe', {})) as { result?: { username?: string } }).result?.username ?? null;
  return username;
}

/** Points the bot at this server. Skipped without a token or without a public https address (local development). */
export async function registerBotWebhook(): Promise<void> {
  if (!env.telegramBotToken || !env.frontendOrigin.startsWith('https://')) return;
  try {
    await api('setWebhook', {
      url: `${env.frontendOrigin}${WEBHOOK_PATH}`,
      secret_token: webhookSecret(),
      allowed_updates: ['message', 'my_chat_member', 'callback_query'],
      drop_pending_updates: true,
    });
    console.log('[telegram] Mini App bot webhook registered');
  } catch (err) {
    console.error('[telegram] Webhook registration failed:', err instanceof Error ? err.message : err);
  }
}
