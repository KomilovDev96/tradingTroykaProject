import { readSetting, writeSetting } from '../db/aiRepository';

/** The super admin's switch of the Mini App. Stored as "off", so a fresh database has it on. */
const KEY = 'miniapp.off';

export const miniAppActive = async (): Promise<boolean> => (await readSetting(KEY)) !== '1';
export const setMiniAppActive = (active: boolean): Promise<void> => writeSetting(KEY, active ? '' : '1');
