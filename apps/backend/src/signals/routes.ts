import { Router, type Request, type Response, type NextFunction } from 'express';
import { listEnabledInstrumentIds } from '../db/instrumentRepository';
import { prisma } from '../db/prisma';
import { STRATEGY_IDS } from '../db/strategyActivationRepository';
import { INSTRUMENTS } from '../instruments/catalog';
import { callBot, listSeenChats, saveSignalToken, sendPhoto, signalToken } from './bot';
import { syncChannelSwitches } from './channelAccount';
import { chatRef } from './chatRef';
import { parsePost } from './postInput';
import { buildReport, sendReportFile } from './publisher';
import { signalChart } from './signalChart';
import { sendPost } from './slideshow';
import { MESSAGE_FIELDS, type Language } from './messages';
import { sampleSignal } from './sample';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (handler: Handler) => (req: Request, res: Response, next: NextFunction) => {
  handler(req, res).catch(next);
};

const EVENTS = ['stop', 'target', 'close', 'daily', 'weekly', 'monthly', 'dailyXlsx', 'weeklyXlsx', 'monthlyXlsx'];
const only = (value: unknown, allowed: readonly string[]) => (Array.isArray(value) ? [...new Set(value.filter((x): x is string => allowed.includes(x as string)))] : null);

/** The fields present in the body, cleaned; null = something is not acceptable. */
function parseChannel(body: Record<string, unknown>) {
  const out: { enabled?: boolean; language?: string; strategies?: string[]; symbols?: string[]; events?: string[]; fields?: string[]; reportHour?: number } = {};
  if (typeof body.enabled === 'boolean') out.enabled = body.enabled;
  if (body.language !== undefined) {
    if (body.language !== 'uz' && body.language !== 'ru') return null;
    out.language = body.language;
  }
  for (const [key, allowed] of [['strategies', STRATEGY_IDS], ['symbols', INSTRUMENTS.map((x) => x.id)], ['events', EVENTS], ['fields', MESSAGE_FIELDS]] as const) {
    if (body[key] === undefined) continue;
    const list = only(body[key], allowed);
    if (!list || ((key === 'strategies' || key === 'symbols') && list.length === 0)) return null;
    out[key] = list;
  }
  if (body.reportHour !== undefined) {
    const hour = body.reportHour;
    if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
    out.reportHour = hour;
  }
  return out;
}

const fail = (res: Response, err: unknown) => res.status(400).json({ error: 'TELEGRAM_FAILED', detail: err instanceof Error ? err.message : String(err) });

/** Super admin only (mounted inside the admin router). The token is write-only: never sent back. */
export function createSignalRouter(): Router {
  const router = Router();

  router.get('/', route(async (_req, res) => {
    const { token, own } = await signalToken();
    const username = token ? await callBot<{ username: string }>(token, 'getMe').then((m) => m.username, () => null) : null;
    const enabled = new Set(await listEnabledInstrumentIds());
    res.json({
      bot: { configured: token !== null, own, username, tokenMask: token ? `${token.split(':')[0]}:••••${token.slice(-3)}` : null },
      channels: await prisma.signalChannel.findMany({ orderBy: { createdAt: 'asc' } }),
      strategies: STRATEGY_IDS,
      instruments: INSTRUMENTS.filter((x) => enabled.has(x.id)).map((x) => ({ id: x.id, name: x.name })),
      seenChats: own ? [] : await listSeenChats(),
    });
  }));

  router.put('/token', route(async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    // Empty = go back to the server's bot.
    if (token) {
      try {
        await callBot(token, 'getMe');
      } catch (err) {
        return void fail(res, err);
      }
    }
    await saveSignalToken(token);
    res.json({ ok: true });
  }));

  /** What the bot sent, newest first; `chatId` narrows it to one channel. */
  router.get('/history', route(async (req, res) => {
    const size = 20;
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const where = typeof req.query.chatId === 'string' && req.query.chatId ? { chatId: req.query.chatId } : {};
    const [items, total, channels] = await Promise.all([
      prisma.botMessage.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * size, take: size }),
      prisma.botMessage.count({ where }),
      prisma.signalChannel.findMany({ select: { chatId: true, title: true } }),
    ]);
    res.json({ items, total, size, channels });
  }));

  router.get('/posts', route(async (_req, res) => {
    const posts = await prisma.channelPost.findMany({
      orderBy: { sendAt: 'desc' },
      take: 50,
      select: { id: true, channelId: true, text: true, sendAt: true, sentAt: true, error: true },
    });
    const pictured = new Set((await prisma.channelPost.findMany({ where: { id: { in: posts.map((p) => p.id) }, image: { not: null } }, select: { id: true } })).map((p) => p.id));
    res.json({ posts: posts.map((p) => ({ ...p, hasImage: pictured.has(p.id) })) });
  }));

  router.post('/posts', route(async (req, res) => {
    const input = parsePost(req.body ?? {});
    if (typeof input === 'string') return void res.status(400).json({ error: input });
    if (!(await prisma.signalChannel.findUnique({ where: { id: input.channelId } }))) return void res.status(404).json({ error: 'NOT_FOUND' });
    const { id } = await prisma.channelPost.create({ data: input, select: { id: true } });
    res.status(201).json({ id });
  }));

  router.delete('/posts/:id', route(async (req, res) => {
    const { count } = await prisma.channelPost.deleteMany({ where: { id: String(req.params.id) } });
    if (count === 0) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  }));

  router.post('/channels', route(async (req, res) => {
    const input = parseChannel(req.body ?? {});
    const chat = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
    if (!chat || !input?.strategies || !input.symbols) return void res.status(400).json({ error: 'INVALID_REQUEST' });
    const { token } = await signalToken();
    if (!token) return void fail(res, new Error('Токен бота не задан'));
    let found: { id: number; title?: string; type: string };
    try {
      found = await callBot(token, 'getChat', { chat_id: chatRef(chat) });
      if (found.type === 'private') throw new Error('Это личный чат, нужен канал или группа');
      const me = await callBot<{ id: number }>(token, 'getMe');
      const member = await callBot<{ status: string }>(token, 'getChatMember', { chat_id: found.id, user_id: me.id });
      if (found.type === 'channel' && member.status !== 'administrator') throw new Error('Добавьте бота в канал администратором');
      if (member.status === 'left' || member.status === 'kicked') throw new Error('Бот не состоит в этой группе');
    } catch (err) {
      if (err instanceof Error && err.message.includes('chat not found')) {
        return void fail(res, new Error('Канал не найден. Сначала добавьте этого бота в канал администратором, затем укажите @имя открытого канала или числовой ID (-100…)'));
      }
      return void fail(res, err);
    }
    const chatId = String(found.id);
    if (await prisma.signalChannel.findUnique({ where: { chatId } })) return void res.status(409).json({ error: 'CHANNEL_EXISTS' });
    const channel = await prisma.signalChannel.create({
      data: { chatId, title: found.title ?? chat, language: input.language ?? 'uz', strategies: input.strategies, symbols: input.symbols, events: input.events ?? ['target', 'close', 'daily', 'weekly', 'monthly'], reportHour: input.reportHour, fields: input.fields ?? [...MESSAGE_FIELDS] },
    });
    await syncChannelSwitches();
    res.status(201).json(channel);
  }));

  router.patch('/channels/:id', route(async (req, res) => {
    const input = parseChannel(req.body ?? {});
    if (!input) return void res.status(400).json({ error: 'INVALID_REQUEST' });
    const { count } = await prisma.signalChannel.updateMany({ where: { id: String(req.params.id) }, data: input });
    if (count === 0) return void res.status(404).json({ error: 'NOT_FOUND' });
    await syncChannelSwitches();
    res.json({ ok: true });
  }));

  router.delete('/channels/:id', route(async (req, res) => {
    const { count } = await prisma.signalChannel.deleteMany({ where: { id: String(req.params.id) } });
    if (count === 0) return void res.status(404).json({ error: 'NOT_FOUND' });
    await syncChannelSwitches();
    res.json({ ok: true });
  }));

  /**
   * The link to join: the public @name, else the chat's own invite link, else a new one the bot makes (it needs the
   * right to invite). Kept on the channel, so asking again does not pile up links in Telegram.
   */
  router.post('/channels/:id/link', route(async (req, res) => {
    const channel = await prisma.signalChannel.findUnique({ where: { id: String(req.params.id) } });
    if (!channel) return void res.status(404).json({ error: 'NOT_FOUND' });
    const { token } = await signalToken();
    if (!token) return void fail(res, new Error('Токен бота не задан'));
    let link: string;
    try {
      const chat = await callBot<{ username?: string; invite_link?: string }>(token, 'getChat', { chat_id: channel.chatId });
      link = chat.username
        ? `https://t.me/${chat.username}`
        : chat.invite_link ?? (await callBot<{ invite_link: string }>(token, 'createChatInviteLink', { chat_id: channel.chatId, name: 'VantoraFX' })).invite_link;
    } catch (err) {
      if (err instanceof Error && /not enough rights/i.test(err.message)) {
        return void fail(res, new Error('Дайте боту в канале право «Добавление участников» (пригласительные ссылки)'));
      }
      return void fail(res, err);
    }
    await prisma.signalChannel.update({ where: { id: channel.id }, data: { inviteLink: link } });
    res.json({ link });
  }));

  /** What the entry post would look like with these settings. Nothing is sent. */
  router.post('/preview', route(async (req, res) => {
    const input = parseChannel(req.body ?? {});
    if (!input?.strategies || !input.symbols) return void res.status(400).json({ error: 'INVALID_REQUEST' });
    try {
      const { text, picture, why, scheme } = await sampleSignal({
        symbol: input.symbols[0]!, strategy: input.strategies[0]!, language: (input.language ?? 'uz') as Language, fields: input.fields ?? MESSAGE_FIELDS,
      });
      res.json({ text, images: [picture, why, scheme].flatMap((png) => (png ? [`data:image/png;base64,${png.toString('base64')}`] : [])) });
    } catch (err) {
      res.status(502).json({ error: 'PREVIEW_FAILED', detail: err instanceof Error ? err.message : String(err) });
    }
  }));

  /** `kind` = 'sample' (an example signal), 'test' (a hello), 'week' or 'month' (the report of the last finished period, sent now). */
  router.post('/channels/:id/send', route(async (req, res) => {
    const channel = await prisma.signalChannel.findUnique({ where: { id: String(req.params.id) } });
    if (!channel) return void res.status(404).json({ error: 'NOT_FOUND' });
    const kind = req.body?.kind;
    if (kind !== 'sample' && kind !== 'test' && kind !== 'day' && kind !== 'week' && kind !== 'month' && kind !== 'dayXlsx' && kind !== 'weekXlsx' && kind !== 'monthXlsx') return void res.status(400).json({ error: 'INVALID_REQUEST' });
    const { token } = await signalToken();
    if (!token) return void fail(res, new Error('Токен бота не задан'));
    if (kind === 'sample') {
      try {
        const { text, picture, why, scheme } = await sampleSignal({ symbol: channel.symbols[0]!, strategy: channel.strategies[0]!, language: channel.language as Language, fields: channel.fields });
        await sendPost(token, { chat_id: channel.chatId, text, pictures: [picture, why, scheme] });
      } catch (err) {
        return void fail(res, err);
      }
      return void res.json({ ok: true });
    }
    if (kind === 'dayXlsx' || kind === 'weekXlsx' || kind === 'monthXlsx') {
      try {
        if (!(await sendReportFile(channel, token, kind.slice(0, -4) as 'day' | 'week' | 'month'))) return void res.status(409).json({ error: 'NOTHING_TO_REPORT' });
      } catch (err) {
        return void fail(res, err);
      }
      return void res.json({ ok: true });
    }
    const text =
      kind === 'test'
        ? channel.language === 'ru' ? '✅ Проверка связи: сюда будут приходить сигналы VantoraFX.' : '✅ Aloqa tekşiruvi: bu yerga VantoraFX signallari keladi.'
        : (await buildReport(channel, kind as 'day' | 'week' | 'month')).text;
    if (!text) return void res.status(409).json({ error: 'NOTHING_TO_REPORT' });
    try {
      // The test also shows that pictures get through: the market right now, without any signal on it.
      const picture = kind === 'test' ? await signalChart(channel.symbols[0]!, '5m', null, channel.language as Language) : null;
      if (picture) await sendPhoto(token, { chat_id: channel.chatId, caption: text, parse_mode: 'HTML' }, picture);
      else await callBot(token, 'sendMessage', { chat_id: channel.chatId, text, parse_mode: 'HTML' });
    } catch (err) {
      return void fail(res, err);
    }
    res.json({ ok: true });
  }));

  return router;
}
