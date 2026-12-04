import { prisma } from './prisma';

export type PlanStatus = 'PENDING' | 'OPEN' | 'CLOSED' | 'CANCELLED' | 'EXPIRED';

export interface PlanEvent {
  /** ms epoch UTC. */
  time: number;
  kind: 'PLACED' | 'FILLED' | 'TP' | 'STOP_MOVED' | 'REVIEW' | 'EXIT' | 'CANCELLED' | 'NOTE';
  text: string;
}

export interface AiLongPlanDTO {
  id: string;
  createdAt: number;
  symbol: string;
  direction: 'BUY' | 'SELL';
  status: PlanStatus;
  setup: string | null;
  confidence: number | null;
  holding: string | null;
  thesis: string;
  risks: string | null;
  entry: number;
  stopLoss: number;
  currentStop: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  invalidation: number | null;
  expiresAt: number;
  stage: number;
  targetsHit: number;
  filledAt: number | null;
  filledPrice: number | null;
  closedAt: number | null;
  exitPrice: number | null;
  pnlPoints: number | null;
  outcome: string | null;
  signalId: string | null;
  postmortem: string | null;
  events: PlanEvent[];
}

type Row = Awaited<ReturnType<typeof prisma.aiLongPlan.findFirstOrThrow>>;
const n = (v: { toString(): string } | null) => (v === null ? null : Number(v));
const t = (d: Date | null) => (d === null ? null : d.getTime());

function toDTO(r: Row): AiLongPlanDTO {
  return {
    id: r.id,
    createdAt: r.createdAt.getTime(),
    symbol: r.symbol,
    direction: r.direction === 'SELL' ? 'SELL' : 'BUY',
    status: r.status as PlanStatus,
    setup: r.setup,
    confidence: r.confidence,
    holding: r.holding,
    thesis: r.thesis,
    risks: r.risks,
    entry: Number(r.entry),
    stopLoss: Number(r.stopLoss),
    currentStop: Number(r.currentStop),
    takeProfit1: Number(r.takeProfit1),
    takeProfit2: Number(r.takeProfit2),
    takeProfit3: Number(r.takeProfit3),
    invalidation: n(r.invalidation),
    expiresAt: r.expiresAt.getTime(),
    stage: r.stage,
    targetsHit: r.targetsHit,
    filledAt: t(r.filledAt),
    filledPrice: n(r.filledPrice),
    closedAt: t(r.closedAt),
    exitPrice: n(r.exitPrice),
    pnlPoints: n(r.pnlPoints),
    outcome: r.outcome,
    signalId: r.signalId,
    postmortem: r.postmortem,
    events: Array.isArray(r.events) ? (r.events as unknown as PlanEvent[]) : [],
  };
}

export interface NewPlan {
  symbol: string;
  direction: 'BUY' | 'SELL';
  setup: string | null;
  confidence: number | null;
  holding: string | null;
  thesis: string;
  risks: string | null;
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  invalidation: number | null;
  expiresAt: number;
  events: PlanEvent[];
}

export async function createPlan(p: NewPlan): Promise<AiLongPlanDTO> {
  const row = await prisma.aiLongPlan.create({
    data: {
      ...p,
      status: 'PENDING',
      currentStop: p.stopLoss,
      expiresAt: new Date(p.expiresAt),
      events: p.events as unknown as object,
    },
  });
  return toDTO(row);
}

export interface PlanPatch {
  status?: PlanStatus;
  currentStop?: number;
  stage?: number;
  targetsHit?: number;
  filledAt?: number;
  filledPrice?: number;
  closedAt?: number;
  exitPrice?: number;
  pnlPoints?: number;
  outcome?: string;
  signalId?: string;
  postmortem?: string;
  events?: PlanEvent[];
}

export async function updatePlan(id: string, patch: PlanPatch): Promise<AiLongPlanDTO> {
  const { filledAt, closedAt, events, ...rest } = patch;
  const row = await prisma.aiLongPlan.update({
    where: { id },
    data: {
      ...rest,
      ...(filledAt !== undefined ? { filledAt: new Date(filledAt) } : {}),
      ...(closedAt !== undefined ? { closedAt: new Date(closedAt) } : {}),
      ...(events !== undefined ? { events: events as unknown as object } : {}),
    },
  });
  return toDTO(row);
}

/** The one plan that is still alive (waiting for its entry, or open). */
export async function findActivePlan(symbol: string): Promise<AiLongPlanDTO | null> {
  const row = await prisma.aiLongPlan.findFirst({ where: { symbol, status: { in: ['PENDING', 'OPEN'] } }, orderBy: { createdAt: 'desc' } });
  return row ? toDTO(row) : null;
}

export async function listPlansPage(page: number, pageSize: number) {
  const [rows, total] = await Promise.all([
    prisma.aiLongPlan.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.aiLongPlan.count(),
  ]);
  return { items: rows.map(toDTO), total };
}

/** Plans that ended after being filled, oldest first (loss-streak guard, model memory). */
export async function listRecentFinishedPlans(limit: number): Promise<AiLongPlanDTO[]> {
  const rows = await prisma.aiLongPlan.findMany({ where: { status: 'CLOSED' }, orderBy: { closedAt: 'desc' }, take: limit });
  return rows.map(toDTO).reverse();
}
