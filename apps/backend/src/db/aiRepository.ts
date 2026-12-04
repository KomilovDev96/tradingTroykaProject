import { prisma } from './prisma';

export interface AiAnalysisRecord {
  id: string;
  time: number;
  /** NOTE = a written review (post-mortem), not a trading answer. */
  decision: 'BUY' | 'SELL' | 'SKIP' | 'NOTE';
  analysis: string;
  entry: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  rejected: string | null;
  setup: string | null;
  confidence: number | null;
  signalId: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));

function toRecord(row: Awaited<ReturnType<typeof prisma.aiAnalysis.findFirstOrThrow>>): AiAnalysisRecord {
  return {
    id: row.id,
    time: row.createdAt.getTime(),
    decision: row.decision === 'BUY' || row.decision === 'SELL' || row.decision === 'NOTE' ? row.decision : 'SKIP',
    analysis: row.analysis,
    entry: num(row.entry),
    stopLoss: num(row.stopLoss),
    takeProfit: num(row.takeProfit),
    rejected: row.rejected,
    setup: row.setup,
    confidence: row.confidence,
    signalId: row.signalId,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    costUsd: num(row.costUsd),
  };
}

export const AI_SCALP = 'AI';

export async function saveAiAnalysis(
  params: Omit<AiAnalysisRecord, 'id' | 'time'> & { symbol: string; model: string; price: number | null; strategy?: string },
): Promise<AiAnalysisRecord> {
  const { symbol, model, price, strategy = AI_SCALP, ...rest } = params;
  const row = await prisma.aiAnalysis.create({
    data: { symbol, model, price, strategy, decision: rest.decision, analysis: rest.analysis, entry: rest.entry, stopLoss: rest.stopLoss, takeProfit: rest.takeProfit, rejected: rest.rejected, setup: rest.setup, confidence: rest.confidence, signalId: rest.signalId, inputTokens: rest.inputTokens, outputTokens: rest.outputTokens, costUsd: rest.costUsd },
  });
  return toRecord(row);
}

export async function listAiAnalyses(limit: number, before?: number, strategy = AI_SCALP): Promise<AiAnalysisRecord[]> {
  const rows = await prisma.aiAnalysis.findMany({
    where: { strategy, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows.map(toRecord);
}

/** All-time totals, so the usage counters survive a restart. */
export async function aiUsageTotals(strategy = AI_SCALP) {
  const sum = await prisma.aiAnalysis.aggregate({ where: { strategy }, _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true, costUsd: true }, _min: { createdAt: true } });
  return {
    requests: sum._count._all,
    inputTokens: sum._sum.inputTokens ?? 0,
    outputTokens: sum._sum.outputTokens ?? 0,
    costUsd: Number(sum._sum.costUsd ?? 0),
    since: sum._min.createdAt?.getTime() ?? Date.now(),
  };
}

const AI_ENABLED_KEY = 'ai.enabled';

/** The super admin's on/off choice survives restarts and deploys; the very first start is off. */
export async function readAiEnabled(): Promise<boolean> {
  const row = await prisma.appSetting.findUnique({ where: { key: AI_ENABLED_KEY } });
  return row?.value === 'true';
}

export async function writeAiEnabled(enabled: boolean): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: AI_ENABLED_KEY },
    update: { value: String(enabled) },
    create: { key: AI_ENABLED_KEY, value: String(enabled) },
  });
}

/** One page of stored answers, newest first, optionally only BUY / SELL / SKIP. */
export async function listAiAnalysesPage(page: number, pageSize: number, decision?: 'BUY' | 'SELL' | 'SKIP', strategy = AI_SCALP) {
  const where = { strategy, ...(decision ? { decision } : {}) };
  const [rows, total] = await Promise.all([
    prisma.aiAnalysis.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.aiAnalysis.count({ where }),
  ]);
  return { items: rows.map(toRecord), total };
}

/** How the AI behaved in a period: answers by decision, how many became trades, what it cost. */
export async function aiStatsInRange(from: number, to: number, strategy = AI_SCALP) {
  const where = { strategy, createdAt: { gte: new Date(from), lte: new Date(to) } };
  const [byDecision, opened, rejected, sum] = await Promise.all([
    prisma.aiAnalysis.groupBy({ by: ['decision'], where, _count: { _all: true } }),
    prisma.aiAnalysis.count({ where: { ...where, signalId: { not: null } } }),
    prisma.aiAnalysis.count({ where: { ...where, signalId: null, decision: { not: 'SKIP' } } }),
    prisma.aiAnalysis.aggregate({ where, _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true, costUsd: true } }),
  ]);
  const count = (d: string) => byDecision.find((r) => r.decision === d)?._count._all ?? 0;
  return {
    requests: sum._count._all,
    buy: count('BUY'),
    sell: count('SELL'),
    skip: count('SKIP'),
    opened,
    rejected,
    inputTokens: sum._sum.inputTokens ?? 0,
    outputTokens: sum._sum.outputTokens ?? 0,
    costUsd: Number(sum._sum.costUsd ?? 0),
  };
}

/** Plain key/value settings (AI key, endpoint, model). Empty string = not set. */
export async function readSetting(key: string): Promise<string> {
  return (await prisma.appSetting.findUnique({ where: { key } }))?.value ?? '';
}

export async function writeSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

/** The model's own written lessons (post-mortems of closed trades), newest first. */
export async function listAiLessons(strategy: string, limit: number): Promise<string[]> {
  const rows = await prisma.aiAnalysis.findMany({ where: { strategy, setup: 'postmortem' }, orderBy: { createdAt: 'desc' }, take: limit, select: { analysis: true } });
  return rows.map((r) => r.analysis);
}

export interface SetupStat {
  setup: string;
  trades: number;
  wins: number;
  /** Average result in points per closed trade. */
  avgPnl: number;
}

/** Closed trades grouped by the setup the model named when it opened them (answer.signalId = trade.signalId). */
export async function aiSetupStats(strategy: string): Promise<SetupStat[]> {
  const answers = await prisma.aiAnalysis.findMany({
    where: { strategy, signalId: { not: null }, setup: { not: null } },
    select: { setup: true, signalId: true },
  });
  const setupBySignal = new Map<string, string>();
  for (const a of answers) if (a.signalId && a.setup && a.setup !== 'postmortem') setupBySignal.set(a.signalId, a.setup);
  if (setupBySignal.size === 0) return [];
  const trades = await prisma.trade.findMany({
    where: { signalId: { in: [...setupBySignal.keys()] }, status: { not: 'OPEN' } },
    select: { signalId: true, pnlPoints: true },
    distinct: ['signalId'],
  });
  const groups = new Map<string, { trades: number; wins: number; sum: number }>();
  for (const t of trades) {
    const setup = setupBySignal.get(t.signalId);
    if (!setup) continue;
    const pnl = Number(t.pnlPoints ?? 0);
    const g = groups.get(setup) ?? { trades: 0, wins: 0, sum: 0 };
    g.trades += 1;
    g.wins += pnl > 0 ? 1 : 0;
    g.sum += pnl;
    groups.set(setup, g);
  }
  return [...groups.entries()].map(([setup, g]) => ({ setup, trades: g.trades, wins: g.wins, avgPnl: g.sum / g.trades })).sort((a, b) => b.trades - a.trades);
}
