import { prisma } from './prisma';
import { selectRecipients } from './strategyActivation';
import { AI_LONG_STRATEGY, AI_STRATEGY, FIBO_QM_STRATEGY } from '../strategies';

export const STRATEGY_IDS = ['TROYKA', 'TROYKA_H1', AI_STRATEGY, AI_LONG_STRATEGY, FIBO_QM_STRATEGY] as const;
const SUPERADMIN_ONLY = new Set<string>([AI_STRATEGY, AI_LONG_STRATEGY]);

/** strategy → enabled for one account; every known strategy is present and false unless switched on. */
export async function getActivationMap(accountId: string): Promise<Record<string, boolean>> {
  const rows = await prisma.strategyActivation.findMany({ where: { accountId } });
  const map: Record<string, boolean> = Object.fromEntries(STRATEGY_IDS.map((id) => [id, false]));
  for (const r of rows) if (r.strategy in map) map[r.strategy] = r.enabled;
  return map;
}

export async function setActivation(accountId: string, strategy: string, enabled: boolean): Promise<void> {
  await prisma.strategyActivation.upsert({
    where: { accountId_strategy: { accountId, strategy } },
    create: { accountId, strategy, enabled },
    update: { enabled },
  });
}

/** Accounts that get a NEW position of this strategy right now. Open positions are never filtered by this. */
export async function listRecipientIds(strategy: string): Promise<string[]> {
  const rows = await prisma.strategyActivation.findMany({ where: { strategy, enabled: true }, select: { accountId: true } });
  if (rows.length === 0) return [];
  const accounts = await prisma.account.findMany({
    where: { id: { in: rows.map((r) => r.accountId) } },
    select: { id: true, role: true, analysisPaused: true },
  });
  return selectRecipients(accounts, new Set(rows.map((r) => r.accountId)), SUPERADMIN_ONLY.has(strategy));
}
