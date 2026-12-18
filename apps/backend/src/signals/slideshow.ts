import { randomBytes } from 'node:crypto';
import { env } from '../env';
import { callBot, sendPhoto } from './bot';

/**
 * A post whose pictures are swiped through inside the message (Telegram's rich message slideshow). Telegram takes
 * the pictures by address, so they are served from memory for a short while under an address nobody can guess.
 */
export const PICTURE_PATH = '/api/signal-pictures';
const KEEP_MS = 15 * 60_000;
const pictures = new Map<string, Buffer>();

export const findPicture = (name: string) => pictures.get(name);

function publish(png: Buffer): string {
  const name = `${randomBytes(16).toString('hex')}.png`;
  pictures.set(name, png);
  setTimeout(() => pictures.delete(name), KEEP_MS).unref();
  return `${env.frontendOrigin}${PICTURE_PATH}/${name}`;
}

/** The post text uses only <b> and <i>, which rich messages take too; line breaks have to be tags. */
export const richHtml = (images: readonly string[], text: string) =>
  `<tg-slideshow>${images.map((src) => `<img src="${src}"/>`).join('')}</tg-slideshow>${text
    .split('\n\n')
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('')}`;

export interface Post {
  chat_id: string;
  text: string;
  pictures: readonly (Buffer | null)[];
  replyTo?: number;
}

/**
 * Sends a post with as many pictures as it has: several as a slideshow, one as a photo with the text under it,
 * none as text. A slideshow Telegram does not accept goes out as the single photo: a signal is never lost to it.
 */
export async function sendPost(token: string, { chat_id, text, pictures: all, replyTo }: Post): Promise<number> {
  const images = all.filter((p): p is Buffer => p !== null);
  const reply = replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {};
  // Telegram can only fetch pictures from a public https address (not from a local development server).
  if (images.length > 1 && env.frontendOrigin.startsWith('https://')) {
    try {
      const rich_message = { html: richHtml(images.map(publish), text) };
      return (await callBot<{ message_id: number }>(token, 'sendRichMessage', { chat_id, rich_message, ...reply })).message_id;
    } catch (err) {
      console.error('[signals] slideshow not sent, falling back to one picture:', err instanceof Error ? err.message : err);
    }
  }
  const common = { chat_id, parse_mode: 'HTML', ...reply };
  const sent = images[0]
    ? await sendPhoto<{ message_id: number }>(token, { ...common, caption: text }, images[0])
    : await callBot<{ message_id: number }>(token, 'sendMessage', { ...common, text });
  return sent.message_id;
}
