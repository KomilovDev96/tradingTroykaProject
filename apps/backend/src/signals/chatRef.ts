/** What the admin typed for a channel or group, as the Bot API wants it: a numeric id or @username. */
export function chatRef(input: string): string {
  const value = input.trim();
  if (/^-?\d+$/.test(value)) return value;
  const name = value.replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
  if (name.startsWith('+') || name === 'joinchat') {
    throw new Error('По пригласительной ссылке подключить нельзя. Укажите числовой ID (-100…) или добавьте бота в канал заново и выберите его под полем');
  }
  return `@${name}`;
}
