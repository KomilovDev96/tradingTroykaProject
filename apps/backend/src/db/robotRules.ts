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

/**
 * What to do with a bundled robot file, by hashes: `current` is the file the strategy has now (null = none),
 * `seeded` the bundled file uploaded last time (null = never), `next` the bundled file of this build.
 * 'remember' only notes that the stored file already is this build's.
 */
export function seedAction(current: string | null, seeded: string | null, next: string): 'upload' | 'remember' | 'skip' {
  if (current === next) return seeded === next ? 'skip' : 'remember';
  if (current === null) return seeded === null ? 'upload' : 'skip'; // removed by the super admin: stays removed
  return current === seeded ? 'upload' : 'skip'; // the super admin's own file stays
}
