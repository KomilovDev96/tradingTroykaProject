/** Pure rules for strategy robot files. No DB here so they can be tested directly. */
export const ROBOT_MAX_BYTES = 5 * 1024 * 1024;
/** MetaTrader expert advisors (source or compiled) and an archive for a robot with settings or instructions. */
export const ROBOT_EXTENSIONS = ['.mq4', '.mq5', '.ex4', '.ex5', '.zip'];

/** The name the file is downloaded under: no folders or control characters, a known extension; null if it can't be used. */
export function cleanRobotName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = (value.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '').trim();
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || name.length > 120) return null;
  return ROBOT_EXTENSIONS.includes(name.slice(dot).toLowerCase()) ? name : null;
}
