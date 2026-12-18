/** What a send call says, as the history shows it; null = the call sends nothing. Pure. */
export function sentEntry(method: string, body: Record<string, unknown>): { chatId: string; text: string; hasImage: boolean } | null {
  if (method !== 'sendMessage' && method !== 'sendPhoto' && method !== 'sendRichMessage' && method !== 'sendDocument') return null;
  const rich = (body.rich_message as { html?: string } | undefined)?.html;
  const raw = rich ?? String(body.text ?? body.caption ?? '');
  // Only the bot's own formatting tags are removed: a "<" typed by hand stays.
  const text = raw
    .replace(/<tg-slideshow>.*?<\/tg-slideshow>/gs, '')
    .replace(/<br>|<\/p>/g, '\n')
    .replace(/<\/?(?:p|b|i)>/g, '')
    .trim();
  return { chatId: String(body.chat_id), text, hasImage: method === 'sendPhoto' || rich?.includes('<img ') === true };
}
