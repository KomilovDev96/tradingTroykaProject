import type { SignalChannel } from '@prisma/client';
import { prisma } from '../db/prisma';
import { callBot } from './bot';

/**
 * The link to join: the public @name, else the chat's own invite link, else a new one the bot makes (it needs the
 * right to invite). Kept on the channel, so asking again does not pile up links in Telegram.
 */
export async function channelLink(token: string, channel: SignalChannel): Promise<string> {
  let link: string;
  try {
    const chat = await callBot<{ username?: string; invite_link?: string }>(token, 'getChat', { chat_id: channel.chatId });
    link = chat.username
      ? `https://t.me/${chat.username}`
      : chat.invite_link ?? (await callBot<{ invite_link: string }>(token, 'createChatInviteLink', { chat_id: channel.chatId, name: 'VantoraFX' })).invite_link;
  } catch (err) {
    if (err instanceof Error && /not enough rights/i.test(err.message)) throw new Error('Дайте боту в канале право «Добавление участников» (пригласительные ссылки)');
    throw err;
  }
  await prisma.signalChannel.update({ where: { id: channel.id }, data: { inviteLink: link } });
  return link;
}
