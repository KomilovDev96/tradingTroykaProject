import type { SignalChannel } from '@prisma/client';
import { prisma } from '../db/prisma';
import { progressMessage, ProgressTracker, rankOf, readingsOf, STAGES, type ProgressEvent, type Reading, type Stage } from './progress';
import { sendPost } from './slideshow';
import type { Language } from './messages';

/**
 * Tells the channels how a setup is building, before the entry. The runners' broadcast messages are the source
 * (they already carry each strategy's own checklist); this keeps the latest reading of each, and the 5-second
 * publisher tick turns them into notices. Every notice is claimed in the database first (one per channel, setup
 * and stage), so nothing repeats, also after a restart.
 */
const latest = new Map<string, Reading>();
const tracker = new ProgressTracker();
/** Per channel: at most this many progress notices an hour, however busy the market is. */
const RATE_PER_HOUR = 20;
const GAP_MS = 1100;
const HOUR_MS = 3_600_000;
const RESUME_WINDOW_MS = 12 * HOUR_MS;

/** Called with every runner message (cheap: no network, no database). */
export function observeProgress(message: unknown): void {
  for (const reading of readingsOf(message, Date.now())) latest.set(reading.id, reading);
}

const strategyOf = (id: string) => id.split('|')[0]!;
const startOf = (episode: string) => Number(episode.split('-').pop());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isDuplicate = (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002';

/** A setup that was building before a restart goes on under its old episode, so its notices are not sent again. */
async function resume(reading: Reading, now: number): Promise<void> {
  const last = await prisma.signalProgress.findFirst({
    where: { episode: { startsWith: `${reading.id}#` }, createdAt: { gte: new Date(now - RESUME_WINDOW_MS) } },
    orderBy: { createdAt: 'desc' },
  });
  if (!last || last.stage === 'cancel' || (last.direction && reading.direction && last.direction !== reading.direction)) return;
  // An entry since then: that setup is over.
  if ((await prisma.trade.count({ where: { strategy: reading.strategy, symbol: reading.symbol, createdAt: { gte: new Date(startOf(last.episode)) } } })) > 0) return;
  const rows = await prisma.signalProgress.findMany({ where: { episode: last.episode }, select: { stage: true } });
  const best = Math.max(0, ...rows.map((r) => rankOf(STAGES.find((s) => s === r.stage) ?? null)));
  tracker.seed(reading.id, { id: last.episode, direction: reading.direction, best, missingSince: null });
}

/** Sends one notice to one channel, unless it was sent before or the channel is over its hourly limit. */
async function notify(channel: SignalChannel, token: string, event: { strategy: string; symbol: string; episode: string; stage: Stage | 'cancel'; reading: Reading }, now: number): Promise<void> {
  const { strategy, symbol, episode, stage, reading } = event;
  if ((await prisma.signalProgress.count({ where: { channelId: channel.id, createdAt: { gte: new Date(now - HOUR_MS) } } })) >= RATE_PER_HOUR) return;
  let id: string;
  try {
    id = (await prisma.signalProgress.create({ data: { channelId: channel.id, strategy, symbol, episode, direction: reading.direction, stage, step: reading.step, total: reading.total } })).id;
  } catch (err) {
    if (isDuplicate(err)) return;
    throw err;
  }
  const first = await prisma.signalProgress.findFirst({ where: { channelId: channel.id, episode, messageId: { not: null } }, orderBy: { createdAt: 'asc' }, select: { messageId: true } });
  try {
    const messageId = await sendPost(token, { chat_id: channel.chatId, text: progressMessage(stage, reading, channel.language as Language, now), pictures: [], replyTo: first?.messageId ?? undefined });
    await prisma.signalProgress.update({ where: { id }, data: { messageId } });
  } catch (err) {
    await prisma.signalProgress.delete({ where: { id } }).catch(() => undefined);
    throw err;
  }
  await sleep(GAP_MS);
}

/** A setup is gone: if an entry followed, the normal signal said it all; if not, say once that it was cancelled. */
async function cancelled(event: Extract<ProgressEvent, { type: 'gone' }>, channels: SignalChannel[], token: string, now: number): Promise<void> {
  const strategy = strategyOf(event.id);
  const symbol = event.id.split('|')[1]!;
  const entered = (await prisma.trade.count({ where: { strategy, symbol, createdAt: { gte: new Date(startOf(event.episode)) } } })) > 0;
  if (entered) return;
  for (const channel of channels) {
    const rows = await prisma.signalProgress.findMany({ where: { channelId: channel.id, episode: event.episode, stage: { not: 'cancel' } }, orderBy: { createdAt: 'desc' }, take: 1 });
    const last = rows[0];
    if (!last) continue; // this channel never heard about the setup
    const reading: Reading = { id: event.id, strategy, symbol, direction: event.direction, step: last.step, total: last.total, stage: null };
    await notify(channel, token, { strategy, symbol, episode: event.episode, stage: 'cancel', reading }, now).catch((err) => console.error('[signals] progress cancel:', err instanceof Error ? err.message : err));
  }
}

/** Whether the channel wants levels of this strategy: one of those it follows, narrowed by its own list if it has one. */
export const wantsProgress = (c: SignalChannel, strategy: string) =>
  c.progressOn && c.progressStages.length > 0 && c.strategies.includes(strategy) && (c.progressStrategies.length === 0 || c.progressStrategies.includes(strategy));

/** The first notice of the setup an entry completed, so the signal answers it; undefined if none was sent. */
export async function preparationMessage(channelId: string, trade: { strategy: string; symbol: string; direction: string }, now = Date.now()): Promise<number | undefined> {
  const last = await prisma.signalProgress.findFirst({
    where: { channelId, strategy: trade.strategy, symbol: trade.symbol, createdAt: { gte: new Date(now - RESUME_WINDOW_MS) } },
    orderBy: { createdAt: 'desc' },
  });
  if (!last || last.stage === 'cancel' || (last.direction && last.direction !== trade.direction)) return undefined;
  const first = await prisma.signalProgress.findFirst({ where: { channelId, episode: last.episode, messageId: { not: null } }, orderBy: { createdAt: 'asc' }, select: { messageId: true } });
  return first?.messageId ?? undefined;
}

/** One tick: the channels that want progress notices, the readings they follow, what changed. */
export async function publishProgress(channels: readonly SignalChannel[], token: string): Promise<void> {
  const active = channels.filter((c) => c.progressOn && c.progressStages.length > 0);
  if (active.length === 0) return;
  const now = Date.now();
  const follows = (c: SignalChannel, r: { strategy: string; symbol: string }) => wantsProgress(c, r.strategy) && c.symbols.includes(r.symbol);
  for (const reading of [...latest.values()]) {
    const audience = active.filter((c) => follows(c, reading));
    if (audience.length === 0) continue;
    if (!tracker.has(reading.id) && reading.stage) await resume(reading, now);
    for (const event of tracker.observe(reading.id, reading, now)) {
      if (event.type === 'gone') {
        await cancelled(event, audience, token, now);
        continue;
      }
      for (const channel of audience) {
        if (!channel.progressStages.includes(event.stage)) continue;
        await notify(channel, token, { strategy: reading.strategy, symbol: reading.symbol, episode: event.episode, stage: event.stage, reading: event.reading }, now).catch((err) =>
          console.error(`[signals] progress ${channel.title}:`, err instanceof Error ? err.message : err),
        );
      }
    }
  }
}
