import type { SignalChannel } from '@prisma/client';
import { prisma } from '../db/prisma';
import { sendDocument, signalToken } from './bot';
import { CHANNEL_LOGIN } from './constants';
import { publishManualPosts } from './manualPosts';
import { entryMessage, followUps, type Language, type SignalTrade } from './messages';
import { findInstrument } from '../instruments/catalog';
import { lastPeriod, reportMessage, type ReportKind } from './report';
import { reportXlsx } from './reportXlsx';
import { explainPng } from './explainChart';
import { schemePng } from './entryScheme';
import { signalChart } from './signalChart';
import { sendPost } from './slideshow';
import { entryLine } from './progress';
import { preparationMessage, publishProgress, wantsProgress } from './progressPublisher';

/**
 * Says in the channels what happens to the system account's positions. It reads the database instead of hooking
 * into the engines, so it works the same for every strategy and picks up where it stopped after a restart.
 */
const TICK_MS = 5000;
/** A signal recorded longer ago than this is stale: it is not announced late. */
const FRESH_MS = 30 * 60_000;
const SEND_GAP_MS = 1100;

type TradeRow = Awaited<ReturnType<typeof prisma.trade.findMany>>[number];
const num = (v: { toNumber(): number } | null) => (v === null ? null : v.toNumber());

function toSignal(row: TradeRow): SignalTrade {
  return {
    symbol: row.symbol,
    strategy: row.strategy,
    direction: row.direction,
    status: row.status,
    result: row.result,
    entryPrice: row.entryPrice.toNumber(),
    stopLoss: row.stopLoss.toNumber(),
    takeProfit1: num(row.takeProfit1),
    takeProfit2: num(row.takeProfit2),
    takeProfit3: num(row.takeProfit3),
    targetsHit: row.targetsHit,
    exitPrice: num(row.exitPrice),
    pnlPoints: num(row.pnlPoints),
    confirmationTime: row.confirmationTime.getTime(),
  };
}

async function send(token: string, chatId: string, text: string, replyTo?: number, ...pictures: (Buffer | null)[]): Promise<number> {
  const messageId = await sendPost(token, { chat_id: chatId, text, pictures, replyTo });
  await new Promise((r) => setTimeout(r, SEND_GAP_MS));
  return messageId;
}

/** Whether the channel follows a market that trades on weekends too. */
const aroundClock = (channel: SignalChannel) => channel.symbols.some((symbol) => findInstrument(symbol)?.alwaysOpen);

/** The closed signals of the last finished period for what the channel receives. */
async function periodRows(channel: SignalChannel, kind: ReportKind, now: number) {
  const account = await prisma.account.findUnique({ where: { login: CHANNEL_LOGIN }, select: { id: true } });
  const period = lastPeriod(kind, now, channel.reportHour, aroundClock(channel));
  if (!account) return { period, rows: [] as TradeRow[] };
  const rows = await prisma.trade.findMany({
    where: { accountId: account.id, strategy: { in: channel.strategies }, symbol: { in: channel.symbols }, status: { not: 'OPEN' }, exitTime: { gte: new Date(period.from), lt: new Date(period.to) } },
    orderBy: { exitTime: 'asc' },
  });
  return { period, rows };
}
const withRisk = (row: TradeRow) => ({ ...toSignal(row), risk: row.initialStopLoss ? Math.abs(row.entryPrice.toNumber() - row.initialStopLoss.toNumber()) : null });

/** The report of the last finished day, week or month, or null when the channel had no closed signal in it. */
export async function buildReport(channel: SignalChannel, kind: ReportKind, now = Date.now()) {
  const { period, rows } = await periodRows(channel, kind, now);
  return { period, text: reportMessage(kind, period.label, rows.map(withRisk), channel.language as Language) };
}

const FILE_PREFIX = { uz: { day: 'kunlik', week: 'haftalik', month: 'oylik' }, ru: { day: 'den', week: 'nedelya', month: 'mesyac' } } as const;

/** The same report as an Excel file, or null when there was nothing to report. */
export async function buildReportFile(channel: SignalChannel, kind: ReportKind, now = Date.now()) {
  const { period, rows } = await periodRows(channel, kind, now);
  if (rows.length === 0) return null;
  const lang = channel.language as Language;
  const data = await reportXlsx(
    kind,
    period.label,
    rows.map((row) => ({
      ...withRisk(row),
      direction: row.direction,
      entryPrice: row.entryPrice.toNumber(),
      stopLoss: row.initialStopLoss?.toNumber() ?? row.stopLoss.toNumber(),
      takeProfit1: num(row.takeProfit1),
      exitPrice: num(row.exitPrice),
      result: row.result,
      targetsHit: row.targetsHit,
      openedAt: row.confirmationTime.getTime(),
      closedAt: row.exitTime ? row.exitTime.getTime() : null,
    })),
    lang,
  );
  return { data, filename: `vantorafx-${FILE_PREFIX[lang][kind]}-${period.key}.xlsx`, label: period.label };
}

/** Sends the Excel report to a channel. Returns false when there was nothing to report. */
export async function sendReportFile(channel: SignalChannel, token: string, kind: ReportKind): Promise<boolean> {
  const file = await buildReportFile(channel, kind);
  if (!file) return false;
  const title = { uz: { day: 'Kunlik hisobot', week: 'Haftalik hisobot', month: 'Oylik hisobot' }, ru: { day: 'Итоги дня', week: 'Итоги недели', month: 'Итоги месяца' } }[channel.language as Language][kind];
  await sendDocument(token, { chat_id: channel.chatId, caption: `📎 ${title} (Excel) · ${file.label}` }, file.data, file.filename);
  await new Promise((r) => setTimeout(r, SEND_GAP_MS));
  return true;
}

async function publishReports(channel: SignalChannel, token: string) {
  for (const [kind, event, field] of [['day', 'daily', 'dailySent'], ['week', 'weekly', 'weeklySent'], ['month', 'monthly', 'monthlySent']] as const) {
    const text = channel.events.includes(event);
    const excel = channel.events.includes(`${event}Xlsx`);
    if (!text && !excel) continue;
    const period = lastPeriod(kind, Date.now(), channel.reportHour, aroundClock(channel));
    // Keys are dates: a period already covered (or an earlier one) is never reported again.
    if (!period.due || (channel[field] ?? '') >= period.key) continue;
    if (text) {
      const report = await buildReport(channel, kind);
      if (report.text) await send(token, channel.chatId, report.text);
    }
    if (excel) await sendReportFile(channel, token, kind);
    await prisma.signalChannel.update({ where: { id: channel.id }, data: { [field]: period.key } });
  }
}

async function publishChannel(channel: SignalChannel, token: string, accountId: string) {
  // 1. New signals.
  const fresh = await prisma.trade.findMany({
    where: {
      accountId,
      strategy: { in: channel.strategies },
      symbol: { in: channel.symbols },
      createdAt: { gte: new Date(Date.now() - FRESH_MS) },
      confirmationTime: { gte: channel.createdAt },
    },
    orderBy: { createdAt: 'asc' },
  });
  const posted = new Set(
    (await prisma.signalPost.findMany({ where: { channelId: channel.id, signalId: { in: fresh.map((x) => x.signalId) } }, select: { signalId: true } })).map((p) => p.signalId),
  );
  for (const row of fresh.filter((x) => !posted.has(x.signalId))) {
    const trade = toSignal(row);
    // The stop the signal was given with: it may already have moved.
    const given = { ...trade, stopLoss: row.initialStopLoss?.toNumber() ?? trade.stopLoss };
    const lang = channel.language as Language;
    // The entry picture is the moment of the entry, even if the trade has moved on since.
    const picture = channel.fields.includes('chart')
      ? await signalChart(row.symbol, row.timeframe, { ...given, status: 'OPEN', exitPrice: null, exitTime: null, pnlPoints: null }, lang)
      : null;
    // The second slide goes with the first: without the chart there is no picture at all.
    const why = picture && channel.fields.includes('explain') ? explainPng(given, lang) : null;
    const scheme = picture && channel.fields.includes('explain') ? schemePng(given, lang) : null;
    // Where the channel follows the levels, the entry is their 100 % and answers the first preparation notice.
    const levels = wantsProgress(channel, row.strategy);
    const text = entryMessage(given, lang, channel.fields);
    const messageId = await send(token, channel.chatId, levels ? `${entryLine(lang)}\n\n${text}` : text, levels ? await preparationMessage(channel.id, row) : undefined, picture, why, scheme);
    await prisma.signalPost.create({ data: { channelId: channel.id, signalId: row.signalId, messageId, lastStop: given.stopLoss, lastTargets: 0 } });
  }

  // 2. What happened since to the announced ones.
  const open = await prisma.signalPost.findMany({ where: { channelId: channel.id, closed: false } });
  if (open.length === 0) return;
  const rows = await prisma.trade.findMany({ where: { accountId, signalId: { in: open.map((p) => p.signalId) } } });
  const bySignal = new Map(rows.map((r) => [r.signalId, r]));
  for (const post of open) {
    const row = bySignal.get(post.signalId);
    if (!row) continue;
    const before = { lastStop: post.lastStop.toNumber(), lastTargets: post.lastTargets, closed: post.closed };
    const { texts, next } = followUps(toSignal(row), before, channel.events, channel.language as Language);
    for (const [i, text] of texts.entries()) {
      // The last message of a finished trade is its close: it gets the picture of the whole trade.
      const picture =
        next.closed && i === texts.length - 1 && channel.events.includes('close') && channel.fields.includes('chart')
          ? await signalChart(row.symbol, row.timeframe, { ...toSignal(row), exitTime: row.exitTime?.getTime() ?? null }, channel.language as Language)
          : null;
      await send(token, channel.chatId, text, post.messageId, picture);
    }
    if (next.lastStop !== before.lastStop || next.lastTargets !== before.lastTargets || next.closed !== before.closed) {
      await prisma.signalPost.update({ where: { channelId_signalId: { channelId: channel.id, signalId: post.signalId } }, data: next });
    }
  }
}

export async function publishSignals(): Promise<void> {
  const channels = await prisma.signalChannel.findMany({ where: { enabled: true } });
  const { token } = await signalToken();
  // Hand-written posts do not depend on the signals being switched on.
  if (token) await publishManualPosts(token);
  if (channels.length === 0) return;
  if (token) await publishProgress(channels, token).catch((err) => console.error('[signals] progress:', err instanceof Error ? err.message : err));
  const account = await prisma.account.findUnique({ where: { login: CHANNEL_LOGIN }, select: { id: true } });
  if (!token || !account) return;
  for (const channel of channels) {
    try {
      await publishChannel(channel, token, account.id);
      await publishReports(channel, token);
      if (channel.lastError) await prisma.signalChannel.update({ where: { id: channel.id }, data: { lastError: null } });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[signals] ${channel.title}: ${message}`);
      await prisma.signalChannel.update({ where: { id: channel.id }, data: { lastError: message } }).catch(() => undefined);
    }
  }
}

export function startSignalPublisher(): void {
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    publishSignals()
      .catch((err) => console.error('[signals] publish failed:', err))
      .finally(() => (running = false));
  }, TICK_MS);
}
