import { env } from '../env';
import { findInstrument } from '../instruments/catalog';
import { CHANNEL_LOGIN } from '../signals/constants';
import { computePublicResults, type StrategyResult } from '../stats/publicResults';
import { AI_LONG_STRATEGY, AI_STRATEGY } from '../strategies';
import { prisma } from './prisma';

export interface PublicResults {
  symbol: string;
  strategies: StrategyResult[];
  updatedAt: number;
}

/** The page is open to everyone, so the database is asked at most once a minute. */
const TTL = 60_000;
let cached: PublicResults | null = null;

export async function publicResults(): Promise<PublicResults> {
  if (cached && Date.now() - cached.updatedAt < TTL) return cached;
  const instrument = findInstrument(env.instrument)!;
  const rows = await prisma.trade.findMany({
    // Only one pair (points of different pairs do not add up). Super admin accounts are out: their history replays are test data.
    where: { symbol: instrument.id, status: { not: 'OPEN' }, strategy: { notIn: [AI_STRATEGY, AI_LONG_STRATEGY] }, account: { role: 'USER' } },
    select: { signalId: true, strategy: true, result: true, pnlPoints: true, confirmationTime: true, account: { select: { login: true } } },
  });
  cached = {
    symbol: instrument.name,
    updatedAt: Date.now(),
    strategies: computePublicResults(
      rows.map((r) => ({
        signalId: r.signalId,
        strategy: r.strategy,
        result: r.result,
        pnlPoints: r.pnlPoints === null ? null : Number(r.pnlPoints) / instrument.pointSize,
        openedAt: r.confirmationTime.getTime(),
        fromChannel: r.account?.login === CHANNEL_LOGIN,
      })),
    ),
  };
  return cached;
}
