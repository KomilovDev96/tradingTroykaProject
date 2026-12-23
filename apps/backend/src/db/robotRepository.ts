import { prisma } from './prisma';
import { STRATEGY_IDS } from './strategyActivationRepository';
import { AI_LONG_STRATEGY, AI_STRATEGY, FIBO_QM_VARIANTS } from '../strategies';

/**
 * The strategies a robot can be attached to: one per catalog card. The Fibo QM timeframes share the FIBO_QM robot
 * (the timeframe is its setting), and the AI modules have none: they are not open to users.
 */
const WITHOUT_OWN_ROBOT = new Set<string>([AI_STRATEGY, AI_LONG_STRATEGY, ...FIBO_QM_VARIANTS.map((v) => v.strategy)]);
export const isRobotStrategy = (id: string) => (STRATEGY_IDS as readonly string[]).includes(id) && !WITHOUT_OWN_ROBOT.has(id);

export interface RobotInfo {
  strategy: string;
  fileName: string;
  size: number;
  enabled: boolean;
  updatedAt: number;
}

const info = { strategy: true, fileName: true, size: true, enabled: true, updatedAt: true } as const;
const toInfo = (r: { strategy: string; fileName: string; size: number; enabled: boolean; updatedAt: Date }): RobotInfo => ({ ...r, updatedAt: r.updatedAt.getTime() });

/** Without the file itself. `enabledOnly` is what users get. */
export async function listRobots(enabledOnly = false): Promise<RobotInfo[]> {
  const rows = await prisma.strategyRobot.findMany({ where: enabledOnly ? { enabled: true } : {}, select: info });
  return rows.map(toInfo);
}

export function findRobot(strategy: string) {
  return prisma.strategyRobot.findUnique({ where: { strategy } });
}

/** A first upload stays switched off; replacing the file keeps the switch as it was. */
export async function saveRobot(strategy: string, fileName: string, data: Buffer): Promise<void> {
  const file = { fileName, data, size: data.length };
  await prisma.strategyRobot.upsert({ where: { strategy }, create: { strategy, ...file }, update: file });
}

/** False when the strategy has no file yet: there is nothing to switch on. */
export async function setRobotEnabled(strategy: string, enabled: boolean): Promise<boolean> {
  return (await prisma.strategyRobot.updateMany({ where: { strategy }, data: { enabled } })).count > 0;
}

export async function deleteRobot(strategy: string): Promise<boolean> {
  return (await prisma.strategyRobot.deleteMany({ where: { strategy } })).count > 0;
}
