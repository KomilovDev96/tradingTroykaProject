/** What the admin's "new post" form sends, checked. Telegram's limits: 4096 letters, 1024 under a picture. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface PostInput {
  channelId: string;
  text: string;
  image: Buffer | null;
  sendAt: Date;
}

/** An error code when something is not acceptable. No `sendAt` = now. */
export function parsePost(body: Record<string, unknown>, now = Date.now()): PostInput | 'INVALID_REQUEST' | 'TEXT_TOO_LONG' | 'IMAGE_INVALID' {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (typeof body.channelId !== 'string' || !body.channelId) return 'INVALID_REQUEST';
  let image: Buffer | null = null;
  if (body.image) {
    const data = typeof body.image === 'string' ? /^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.image) : null;
    if (!data) return 'IMAGE_INVALID';
    image = Buffer.from(data[1]!, 'base64');
    if (image.length === 0 || image.length > MAX_IMAGE_BYTES) return 'IMAGE_INVALID';
  }
  if (!text && !image) return 'INVALID_REQUEST';
  if (text.length > (image ? 1024 : 4096)) return 'TEXT_TOO_LONG';
  const sendAt = body.sendAt ? new Date(String(body.sendAt)) : new Date(now);
  if (Number.isNaN(sendAt.getTime())) return 'INVALID_REQUEST';
  return { channelId: body.channelId, text, image, sendAt };
}
