import type { NextFunction, Request, Response } from 'express';
import type { AccountDTO } from '../db/accountRepository';
import { readSetting, writeSetting } from '../db/aiRepository';
import { prisma } from '../db/prisma';
import { callBot, signalToken } from '../signals/bot';
import { channelLink } from '../signals/channelLink';

/**
 * «Access by subscription»: while the super admin has it on, a client uses the app only with a Telegram account
 * connected and subscribed to the chosen channel. The super admin is never asked.
 */

const ON = 'gate.on';
const CHANNEL = 'gate.channel';
const CONFIG_TTL = 10_000;
/** How long an answer of Telegram is trusted: a subscriber is re-checked rarely, the others soon. */
const YES_TTL = 5 * 60_000;
const NO_TTL = 15_000;

export interface GateConfig {
  on: boolean;
  channelId: string | null;
}

let config: { value: GateConfig; at: number } | null = null;
const answers = new Map<string, { member: boolean; at: number }>();

export async function gateConfig(): Promise<GateConfig> {
  if (!config || Date.now() - config.at > CONFIG_TTL) {
    config = { value: { on: (await readSetting(ON)) === '1', channelId: (await readSetting(CHANNEL)) || null }, at: Date.now() };
  }
  return config.value;
}

/** The channel clients must be in, or null when nobody is being asked (switched off, or the channel was removed). */
async function gateChannel() {
  const { on, channelId } = await gateConfig();
  return on && channelId ? prisma.signalChannel.findUnique({ where: { id: channelId } }) : null;
}

/** Forgets what is known about one Telegram account, or about everybody. */
export function forgetMembership(telegramId?: string) {
  if (telegramId) answers.delete(telegramId);
  else answers.clear();
}

async function isMember(chatId: string, telegramId: string): Promise<boolean> {
  const known = answers.get(telegramId);
  if (known && Date.now() - known.at < (known.member ? YES_TTL : NO_TTL)) return known.member;
  const { token } = await signalToken();
  let member: boolean;
  try {
    if (!token) throw new Error('no bot token');
    const found = await callBot<{ status: string; is_member?: boolean }>(token, 'getChatMember', { chat_id: chatId, user_id: Number(telegramId) });
    member = ['creator', 'administrator', 'member'].includes(found.status) || (found.status === 'restricted' && found.is_member === true);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/user not found|participant_id_invalid|member not found/i.test(message)) {
      // Telegram or the bot is at fault, not the client: keep the last answer, and let a new one in.
      console.error('[gate] membership check failed:', message);
      return known?.member ?? true;
    }
    member = false;
  }
  answers.set(telegramId, { member, at: Date.now() });
  return member;
}

export interface GateStatus {
  required: boolean;
  linked: boolean;
  member: boolean;
  channel: { title: string; link: string | null } | null;
}

export async function gateStatus(account: AccountDTO, fresh = false): Promise<GateStatus> {
  const channel = account.role === 'SUPERADMIN' ? null : await gateChannel();
  if (!channel) return { required: false, linked: true, member: true, channel: null };
  const telegramId = (await prisma.account.findUnique({ where: { id: account.id }, select: { telegramId: true } }))?.telegramId ?? null;
  if (telegramId && fresh) forgetMembership(telegramId);
  return {
    required: true,
    linked: telegramId !== null,
    member: telegramId !== null && (await isMember(channel.chatId, telegramId)),
    channel: { title: channel.title, link: channel.inviteLink },
  };
}

export const mayUseApp = async (account: AccountDTO): Promise<boolean> => (await gateStatus(account)).member;

/** Mounted after requireAuth: everything below it is for subscribers only. */
export function requireSubscription(_req: Request, res: Response, next: NextFunction) {
  mayUseApp(res.locals.account as AccountDTO)
    .then((ok) => (ok ? next() : void res.status(403).json({ error: 'SUBSCRIPTION_REQUIRED' })))
    .catch(next);
}

/** Saves the setting. Switching on is refused unless the bot can really check this channel. */
export async function saveGate(next: GateConfig): Promise<void> {
  if (next.on) {
    const channel = next.channelId ? await prisma.signalChannel.findUnique({ where: { id: next.channelId } }) : null;
    if (!channel) throw new Error('Выберите канал');
    const { token } = await signalToken();
    if (!token) throw new Error('Токен бота не задан');
    const me = await callBot<{ id: number }>(token, 'getMe');
    const bot = await callBot<{ status: string }>(token, 'getChatMember', { chat_id: channel.chatId, user_id: me.id });
    if (bot.status !== 'administrator') throw new Error('Сделайте бота администратором этого канала, иначе он не увидит подписчиков');
    if (!channel.inviteLink) await channelLink(token, channel);
  }
  await writeSetting(ON, next.on ? '1' : '');
  await writeSetting(CHANNEL, next.channelId ?? '');
  config = null;
  forgetMembership();
}

/** What the front page may show: the chosen channel (public anyway, it is an invitation) and whether it is required. */
export async function landingChannel() {
  const { on, channelId } = await gateConfig();
  const channel = channelId ? await prisma.signalChannel.findUnique({ where: { id: channelId }, select: { title: true, inviteLink: true } }) : null;
  return { required: on && channel !== null, channel: channel?.inviteLink ? { title: channel.title, link: channel.inviteLink } : null };
}
