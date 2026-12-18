import { prisma } from '../db/prisma';
import { callBot, sendPhoto } from './bot';

/** Sends the hand-written posts whose time has come. Plain text: what the admin typed is what arrives. */
export async function publishManualPosts(token: string, now = new Date()): Promise<void> {
  const due = await prisma.channelPost.findMany({
    where: { sentAt: null, error: null, sendAt: { lte: now } },
    orderBy: { sendAt: 'asc' },
    include: { channel: { select: { chatId: true } } },
    take: 5,
  });
  for (const post of due) {
    // Marked first: a post must never go out twice, even if the server stops while sending.
    const { count } = await prisma.channelPost.updateMany({ where: { id: post.id, sentAt: null }, data: { sentAt: new Date() } });
    if (count === 0) continue;
    try {
      const chat_id = post.channel.chatId;
      if (post.image) await sendPhoto(token, { chat_id, ...(post.text ? { caption: post.text } : {}) }, Buffer.from(post.image));
      else await callBot(token, 'sendMessage', { chat_id, text: post.text });
    } catch (err) {
      await prisma.channelPost.update({ where: { id: post.id }, data: { sentAt: null, error: err instanceof Error ? err.message : String(err) } });
    }
  }
}
