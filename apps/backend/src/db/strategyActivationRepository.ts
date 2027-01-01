import { prisma } from './prisma';
import { selectRecipients } from './strategyActivation';
import { env } from '../env';
import { CHANNEL_LOGIN } from '../signals/constants';
import { AI_LONG_STRATEGY, AI_STRATEGY, BANK_SWEEP_STRATEGY, FIBO_QM_STRATEGY, BIAS_SNR_STRATEGY, KUNLIK_BIAS_STRATEGY, MONTH_MID_STRATEGY, SNR_KVAZIMODO_STRATEGY, SR_ZONE_STRATEGY, TREND_FIBO_STRATEGY, TR_FIBO_STRATEGY, ZONA_SHAM_STRATEGY, ZONA_TROYKA_STRATEGY, HOURLY_TROIKA_STRATEGY, BRAT_30_STRATEGY, TROYKA_30_STRATEGY, SNR_COURSE_STRATEGY } from '../strategies';

export const STRATEGY_IDS = ['TROYKA', 'TROYKA_H1', AI_STRATEGY, AI_LONG_STRATEGY, FIBO_QM_STRATEGY, 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5', SR_ZONE_STRATEGY, ZONA_SHAM_STRATEGY, TREND_FIBO_STRATEGY, KUNLIK_BIAS_STRATEGY, SNR_KVAZIMODO_STRATEGY, BIAS_SNR_STRATEGY, MONTH_MID_STRATEGY, BANK_SWEEP_STRATEGY, TR_FIBO_STRATEGY, ZONA_TROYKA_STRATEGY, HOURLY_TROIKA_STRATEGY, BRAT_30_STRATEGY, TROYKA_30_STRATEGY, SNR_COURSE_STRATEGY] as const;
const SUPERADMIN_ONLY = new Set<string>([AI_STRATEGY, AI_LONG_STRATEGY]);

/**
 * The switch a position of `strategy` on `symbol` is gated by. The main pair (gold) keeps the plain strategy key; every other
 * pair has its own switch `STRATEGY@SYMBOL`, off until the account turns it on.
 */
export const activationKey = (strategy: string, symbol?: string) => (symbol && symbol !== env.instrument ? `${strategy}@${symbol}` : strategy);

/** strategy → enabled for one account; every known strategy is present and false unless switched on. Per-pair switches appear as `STRATEGY@SYMBOL` once set. */
export async function getActivationMap(accountId: string): Promise<Record<string, boolean>> {
  const rows = await prisma.strategyActivation.findMany({ where: { accountId } });
  const map: Record<string, boolean> = Object.fromEntries(STRATEGY_IDS.map((id) => [id, false]));
  for (const r of rows) if (r.strategy in map || (r.strategy.includes('@') && r.strategy.split('@')[0] in map)) map[r.strategy] = r.enabled;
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
export async function listRecipientIds(strategy: string, symbol?: string, enabledBefore?: number): Promise<string[]> {
  const since = enabledBefore === undefined ? {} : { updatedAt: { lte: new Date(enabledBefore) } };
  const rows = await prisma.strategyActivation.findMany({ where: { strategy: activationKey(strategy, symbol), enabled: true, ...since }, select: { accountId: true } });
  if (rows.length === 0) return [];
  const accounts = await prisma.account.findMany({
    where: { id: { in: rows.map((r) => r.accountId) } },
    select: { id: true, role: true, analysisPaused: true, login: true },
  });
  // The Telegram channels' account may hold AI positions too: only the super admin can point a channel at them.
  for (const a of accounts) if (a.login === CHANNEL_LOGIN) a.role = 'SUPERADMIN';
  return selectRecipients(accounts, new Set(rows.map((r) => r.accountId)), SUPERADMIN_ONLY.has(strategy));
}
