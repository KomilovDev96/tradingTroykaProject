import { getOpenTrades } from '../db/tradeRepository';
import { prisma } from '../db/prisma';
import { CHANNEL_LOGIN } from './constants';

/**
 * The channels' positions belong to a system account, and a manual close touches only the caller's own. So what the
 * super admin closes by hand is closed for the channels too, and the publisher then says so under the signal.
 */
export async function closingForChannels<T>(
  superAdminId: string,
  close: (accountId: string, signalId?: string) => Promise<T>,
  onlySignalId?: string,
): Promise<T> {
  const open = async () => (await getOpenTrades(undefined, superAdminId)).map((trade) => trade.signalId);
  const before = await open();
  const result = await close(superAdminId, onlySignalId);
  const still = new Set(await open());
  const closed = before.filter((id) => !still.has(id));
  const channel = closed.length > 0 ? await prisma.account.findUnique({ where: { login: CHANNEL_LOGIN }, select: { id: true } }) : null;
  if (channel) {
    const held = new Set((await getOpenTrades(undefined, channel.id)).map((trade) => trade.signalId));
    for (const signalId of closed.filter((id) => held.has(id))) {
      // The admin's own position is closed already: a failure here must not turn their click into an error.
      await close(channel.id, signalId).catch((err) => console.error('[signals] channel position not closed:', err instanceof Error ? err.message : err));
    }
  }
  return result;
}
