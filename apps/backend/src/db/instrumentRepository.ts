import { env } from '../env';
import { INSTRUMENTS, findInstrument } from '../instruments/catalog';
import { readSetting, writeSetting } from './aiRepository';

/** Which instruments are switched on. Everything but the main one (`env.instrument`, gold) is off until the super admin turns it on. */
const KEY = 'instruments.enabled';

export async function listEnabledInstrumentIds(): Promise<string[]> {
  let stored: unknown = [];
  try {
    stored = JSON.parse((await readSetting(KEY)) || '[]');
  } catch {
    stored = [];
  }
  const ids = new Set(Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string' && !!findInstrument(x)) : []);
  ids.add(env.instrument); // the main instrument can never be switched off
  return INSTRUMENTS.map((x) => x.id).filter((id) => ids.has(id));
}

export async function setInstrumentEnabled(id: string, enabled: boolean): Promise<string[]> {
  const current = new Set(await listEnabledInstrumentIds());
  if (enabled) current.add(id);
  else current.delete(id);
  current.add(env.instrument);
  await writeSetting(KEY, JSON.stringify([...current]));
  return listEnabledInstrumentIds();
}
