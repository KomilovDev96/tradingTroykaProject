/**
 * Uploads the robots that ship with the site (apps/backend/robots, built by mt5/package.mjs) on start. They arrive
 * switched off: the super admin allows the download per strategy. A file the super admin uploaded or deleted is
 * never touched again; a newer bundled version replaces only the bundled one it was uploaded before.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from './prisma';
import { findRobot, isRobotStrategy, saveRobot } from './robotRepository';
import { seedAction } from './robotRules';

const BUNDLE = fileURLToPath(new URL('../../robots/', import.meta.url));
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

export async function seedRobots(dir = BUNDLE): Promise<void> {
  if (!existsSync(join(dir, 'manifest.json'))) return;
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Record<string, string>;
  let uploaded = 0;
  for (const [strategy, fileName] of Object.entries(manifest)) {
    if (!isRobotStrategy(strategy)) continue;
    const data = readFileSync(join(dir, fileName));
    const next = sha256(data);
    const stored = await findRobot(strategy);
    const seeded = (await prisma.strategyRobotSeed.findUnique({ where: { strategy } }))?.hash ?? null;
    const action = seedAction(stored ? sha256(stored.data) : null, seeded, next);
    if (action === 'skip') continue;
    if (action === 'upload') {
      await saveRobot(strategy, fileName, data);
      uploaded++;
    }
    await prisma.strategyRobotSeed.upsert({ where: { strategy }, create: { strategy, hash: next }, update: { hash: next } });
  }
  if (uploaded > 0) console.log(`[robots] Uploaded ${uploaded} bundled robot(s)`);
}
