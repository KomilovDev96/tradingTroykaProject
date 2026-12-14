import { prisma } from '../db/prisma';
import { activationKey } from '../db/strategyActivationRepository';
import { env } from '../env';
import { CHANNEL_LOGIN } from './constants';

/**
 * Signals for Telegram must not depend on whether some user happens to have a strategy on, so a system account
 * holds the channels' positions: the engines treat it like any account and the positions survive restarts.
 */
const AI_STRATEGIES = new Set(['AI', 'AI_LONG']);

export async function ensureChannelAccount(): Promise<string> {
  const account = await prisma.account.upsert({
    where: { login: CHANNEL_LOGIN },
    update: {},
    create: { name: 'Signals channel', login: CHANNEL_LOGIN, passwordHash: 'channel$disabled', role: 'USER' },
    select: { id: true },
  });
  return account.id;
}

/** Turns the system account's switches into exactly what the enabled channels ask for. */
export async function syncChannelSwitches(): Promise<void> {
  const accountId = await ensureChannelAccount();
  const channels = await prisma.signalChannel.findMany({ where: { enabled: true } });
  const wanted = new Set<string>();
  for (const channel of channels) {
    for (const strategy of channel.strategies) {
      // The AI modules trade the main instrument only.
      for (const symbol of AI_STRATEGIES.has(strategy) ? [env.instrument] : channel.symbols) wanted.add(activationKey(strategy, symbol));
    }
  }
  const rows = await prisma.strategyActivation.findMany({ where: { accountId } });
  // Only changes are written: `updatedAt` says since when a switch has been on.
  for (const row of rows) {
    if (row.enabled !== wanted.has(row.strategy)) {
      await prisma.strategyActivation.update({ where: { accountId_strategy: { accountId, strategy: row.strategy } }, data: { enabled: wanted.has(row.strategy) } });
    }
  }
  const known = new Set(rows.map((r) => r.strategy));
  for (const strategy of wanted) {
    if (!known.has(strategy)) await prisma.strategyActivation.create({ data: { accountId, strategy, enabled: true } });
  }
}
