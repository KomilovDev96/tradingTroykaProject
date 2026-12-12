import type { Candle } from '@troyka/strategy-engine';
import { getAiConfig } from '../ai/aiConfig';
import { askClaude, costUsd, modelPrice, type ClaudeUsage } from '../ai/claudeClient';
import { atr, ema, round, rsi } from '../ai/indicators';
import { computeContext, formatContext } from '../ai/marketContext';
import { formatBriefing } from '../ai/briefing';
import { marketState, MAX_PRICE_AGE_MS, type MarketState } from '../ai/marketHours';
import { DIRECTION_RULES, SWING_PLAYBOOKS } from '../ai/strategyLibrary';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { aiUsageTotals, listAiAnalyses, readSetting, saveAiAnalysis, writeSetting, type AiAnalysisRecord } from '../db/aiRepository';
import {
  createPlan,
  findActivePlan,
  listRecentFinishedPlans,
  updatePlan,
  type AiLongPlanDTO,
  type PlanEvent,
  type PlanPatch,
} from '../db/aiLongRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByAi,
  closeTradeByStopLoss,
  closeTradeByTakeProfit,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  markTargetsHit,
  moveStopLoss,
} from '../db/tradeRepository';
import { env } from '../env';
import { fetchCandles } from '../marketdata/derivClient';
import { formatEvents, newsBlackout } from '../marketdata/calendar';
import { AI_LONG_STRATEGY } from '../strategies';
import type { EngineRunnerConfig } from './runner';

/** Long-term AI module: a plan is a pending limit entry → position with three targets, reviewed on every H4 close. */

const H4_MS = 4 * 3_600_000;
const H4_SECONDS = 14_400;
const DAY_SECONDS = 86_400;
const H4_COUNT = 300;
const DAILY_COUNT = 200;
const DATA_REFRESH_MS = 20 * 60_000;
const CHECK_INTERVAL_MS = 15_000;
const RETRY_AFTER_ERROR_MS = 10 * 60_000;
const HISTORY_LIMIT = 20;
/** A plan is a long answer; the gateway can need a couple of minutes for it. */
const LONG_REQUEST_TIMEOUT_MS = 150_000;

/** Guard rails around whatever the model answers (gold: 1 point = $1). */
const MIN_STOP_POINTS = 15;
const MIN_TP1_RR = 0.8;
const MIN_TP3_RR = 2;
/** An entry this close to the live price is treated as «enter now». */
const MARKET_ENTRY_TOLERANCE = 1.5;
const MIN_VALID_HOURS = 4;
const MAX_VALID_HOURS = 72;
const DEFAULT_VALID_HOURS = 24;
/** After this many losing plans in a row no new plan is made for LOSS_PAUSE_MS. */
const MAX_CONSECUTIVE_LOSSES = 2;
const LOSS_PAUSE_MS = 12 * 3_600_000;

const KEY_ENABLED = 'ailong.enabled';
const KEY_LAST_REVIEW = 'ailong.lastReviewKey';

const SYSTEM_PROMPT = `You are a disciplined swing/position trading analyst for spot gold (XAUUSD). 1 point = $1.
You plan trades that last from several hours to several days; an open plan is reviewed every 4 hours.
You get daily, H4 and H1 candles, indicators, key levels computed from real data (previous day/week, Asian range, swings, round numbers), the session, the economic calendar for the next 72 hours and your own previous plans with how they ended.
Think in this order: (1) higher-timeframe trend and where price sits inside the daily range; (2) key levels and who is trapped; (3) macro and news — gold falls when the US dollar and US real yields rise and rises when they fall, in risk-off phases and on geopolitical stress; scheduled events (CPI, NFP, FOMC, Fed speeches) bring volatility: do not plan an entry just before one unless the plan is built around it, and judge the reaction of price rather than the number; (4) trade only when there is a clear level to enter from, the stop is behind structure and the last target is at least ${MIN_TP3_RR}R away. WAIT is a valid and often correct answer.
${DIRECTION_RULES}
${SWING_PLAYBOOKS}
The entry is a LIMIT price at a level (a pullback), normally better than the current price; use the current price only if price is already at the level.
Reply with ONE JSON object and nothing else: no text, analysis or markdown before or after it — put all reasoning into the "thesis" field (keep it concise).
A) No active plan: {"action":"PLAN","decision":"BUY"|"SELL"|"WAIT","bias":"bullish|bearish|neutral","setup":"one of the method names above","confidence":1-5,"buyScore":1-5,"sellScore":1-5,"thesis":"4-6 sentences in Russian: what the market is doing, why gold specifically, which levels and news matter, why this entry, stop and targets","risks":"1-2 sentences in Russian","entry":number,"stopLoss":number,"takeProfit1":number,"takeProfit2":number,"takeProfit3":number,"invalidation":number,"validHours":${MIN_VALID_HOURS}-${MAX_VALID_HOURS},"holding":"expected holding time, e.g. 1-3 days"}. For WAIT give only action, decision, bias and thesis (why not now and what you are waiting for).
B) Pending plan (entry not filled yet): {"action":"KEEP"|"CANCEL"|"REPLACE","thesis":"why, in Russian"} — REPLACE also carries the full plan fields of A.
C) Open position: {"action":"HOLD"|"TIGHTEN"|"EXIT","thesis":"why, in Russian","stopLoss":number} — stopLoss only for TIGHTEN. Be patient: do not exit on noise; EXIT only when the reason for the trade is gone (structure broken, the news changed the picture). TIGHTEN only moves the stop in the trade's favour, behind new structure.
Rules: BUY: stopLoss < entry < takeProfit1 < takeProfit2 < takeProfit3. SELL: the reverse. Stop distance at least ${MIN_STOP_POINTS} points. Take profit 1 at least ${MIN_TP1_RR}R, take profit 3 at least ${MIN_TP3_RR}R. invalidation is the price that kills the idea (between entry and stop).
After TP1 the stop moves to breakeven, after TP2 to TP1, TP3 closes the trade.`;

type Mode = 'NONE' | 'PENDING' | 'OPEN';

export interface AiLongStatus {
  configured: boolean;
  enabled: boolean;
  analyzing: boolean;
  model: string;
  price: number | null;
  nextReviewAt: number | null;
  plan: (AiLongPlanDTO & { pnlPoints: number | null }) | null;
  last: AiAnalysisRecord | null;
  lastError: string | null;
  /** Whether the market trades now; while it is shut no review is requested. */
  market: MarketState;
  guard: { reason: string; until: number | null } | null;
  usage: { requests: number; inputTokens: number; outputTokens: number; since: number; costUsd: number; priceKnown: boolean };
}

interface MarketSource {
  m5: () => Candle[];
  h1: () => Candle[];
}

const fmt = (c: Candle) => `${new Date(c.time).toISOString().slice(5, 16)} O${c.open.toFixed(2)} H${c.high.toFixed(2)} L${c.low.toFixed(2)} C${c.close.toFixed(2)}`;
const fmtDay = (c: Candle) => `${new Date(c.time).toISOString().slice(0, 10)} O${c.open.toFixed(2)} H${c.high.toFixed(2)} L${c.low.toFixed(2)} C${c.close.toFixed(2)}`;
const asNumber = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const asText = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const h4Key = (time: number) => Math.floor(time / H4_MS);

/** Finds the JSON object in the reply even if the model wrote prose or a ```json fence around it. */
function parseReply(text: string): Record<string, unknown> | null {
  const end = text.lastIndexOf('}');
  if (end < 0) return null;
  for (let start = text.indexOf('{'); start >= 0 && start < end; start = text.indexOf('{', start + 1)) {
    try {
      const value = JSON.parse(text.slice(start, end + 1)) as unknown;
      if (value && typeof value === 'object' && ('action' in value || 'decision' in value)) return value as Record<string, unknown>;
    } catch {
      // not the object we are looking for: try the next opening brace
    }
  }
  return null;
}

const toCandle = (c: { time: number; open: number; high: number; low: number; close: number; volume: number }): Candle => ({
  time: c.time,
  open: c.open,
  high: c.high,
  low: c.low,
  close: c.close,
  volume: c.volume,
});

interface ValidPlan {
  /** The entry is already at the live price: open at once instead of waiting for a pullback. */
  immediate: boolean;
  direction: 'BUY' | 'SELL';
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  invalidation: number | null;
  expiresAt: number;
  setup: string | null;
  confidence: number | null;
  holding: string | null;
  thesis: string;
  risks: string | null;
}

export class AiLongRunner {
  private enabled = false;
  private analyzing = false;
  private timer: NodeJS.Timeout | null = null;
  private dataTimer: NodeJS.Timeout | null = null;
  private price: { value: number; time: number } | null = null;
  private plan: AiLongPlanDTO | null = null;
  private h4: Candle[] = [];
  private daily: Candle[] = [];
  private history: AiAnalysisRecord[] = [];
  private lastError: string | null = null;
  private guard: { reason: string; until: number | null } | null = null;
  private lastReviewKey = 0;
  private retryAt = 0;
  private usage = { requests: 0, inputTokens: 0, outputTokens: 0, since: Date.now(), costUsd: 0 };
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly config: EngineRunnerConfig,
    private readonly market: MarketSource,
    private readonly onChange: () => void,
  ) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Who gets the position. Super admins only for now; opening the module to users later means changing just this. */
  private recipients(): Promise<string[]> {
    return listRecipientIds(this.config.strategy);
  }

  // --- startup ---------------------------------------------------------------------------------

  async loadData() {
    const [h4, daily] = await Promise.all([
      fetchCandles(this.config.symbol, H4_SECONDS, H4_COUNT),
      fetchCandles(this.config.symbol, DAY_SECONDS, DAILY_COUNT),
    ]);
    this.h4 = h4.map(toCandle);
    this.daily = daily.map(toCandle);
  }

  async loadFromDb() {
    this.history = await listAiAnalyses(HISTORY_LIMIT, undefined, AI_LONG_STRATEGY);
    this.usage = await aiUsageTotals(AI_LONG_STRATEGY);
    this.lastReviewKey = Number(await readSetting(KEY_LAST_REVIEW)) || 0;
    this.plan = await findActivePlan(this.config.symbol);
    if (this.plan?.status === 'OPEN') {
      const held = this.plan.signalId ? await countOpenTradesForSignal(this.plan.signalId) : 0;
      if (held === 0) await this.finish('MANUAL', this.plan.entry, Date.now(), 0, 'Позиция закрыта вне стратегии');
    }
    if (getAiConfig().apiKey && (await readSetting(KEY_ENABLED)) === 'true') {
      this.setEnabled(true, false);
      console.log('[ai-long] Module restored as ON after restart');
    }
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled: boolean, persist = true) {
    if (enabled === this.enabled) return;
    if (enabled && !getAiConfig().apiKey) throw new Error('AI API key is not set');
    this.enabled = enabled;
    if (persist) void writeSetting(KEY_ENABLED, String(enabled)).catch((err) => console.error('[ai-long] Failed to save the on/off switch:', err));
    if (enabled) {
      this.lastError = null;
      this.timer = setInterval(() => void this.reviewIfDue(false), CHECK_INTERVAL_MS);
      this.dataTimer = setInterval(() => void this.loadData().catch((err) => console.error('[ai-long] Data refresh failed:', err)), DATA_REFRESH_MS);
      void this.reviewIfDue(false);
    } else {
      if (this.timer) clearInterval(this.timer);
      if (this.dataTimer) clearInterval(this.dataTimer);
      this.timer = null;
      this.dataTimer = null;
    }
    this.onChange();
  }

  // --- status ----------------------------------------------------------------------------------

  getStatus(): AiLongStatus {
    const price = this.price?.value ?? null;
    const plan = this.plan;
    const pnl = plan && plan.status === 'OPEN' && price !== null && plan.filledPrice !== null ? (plan.direction === 'BUY' ? 1 : -1) * (price - plan.filledPrice) : null;
    const nextKey = Math.max(this.lastReviewKey, h4Key(Date.now() - H4_MS)) + 1;
    const nextReviewAt = this.enabled ? Math.max(nextKey * H4_MS, this.retryAt) : null;
    return {
      configured: Boolean(getAiConfig().apiKey),
      enabled: this.enabled,
      analyzing: this.analyzing,
      model: getAiConfig().model,
      price,
      nextReviewAt,
      plan: plan ? { ...plan, pnlPoints: pnl } : null,
      last: this.history[0] ?? null,
      lastError: this.lastError,
      market: marketState(Date.now(), this.price?.time ?? null),
      guard: this.guard,
      usage: { ...this.usage, priceKnown: modelPrice() !== null },
    };
  }

  // --- ticks: fill / manage ---------------------------------------------------------------------

  tick(price: number, time: number): Promise<void> {
    this.price = { value: price, time };
    if (!this.plan) return Promise.resolve();
    return this.enqueue(() => this.manage(price, time)).catch((err) => console.error('[ai-long] Tick processing failed:', err));
  }

  private async manage(price: number, time: number) {
    const plan = this.plan;
    if (!plan) return;
    if (plan.status === 'PENDING') return this.managePending(plan, price, time);
    if (plan.status === 'OPEN') return this.manageOpen(plan, price, time);
  }

  private async managePending(plan: AiLongPlanDTO, price: number, time: number) {
    const sign = plan.direction === 'BUY' ? 1 : -1;
    if (time >= plan.expiresAt) return this.cancel(plan, 'EXPIRED', 'EXPIRED', 'Срок плана истёк, вход не случился');
    if (plan.invalidation !== null && sign * (price - plan.invalidation) <= 0) {
      return this.cancel(plan, 'CANCELLED', 'INVALIDATED', `Цена дошла до ${plan.invalidation.toFixed(2)} — идея отменена до входа`);
    }
    if (sign * (price - plan.entry) <= 0) await this.fill(plan, time);
  }

  private async fill(plan: AiLongPlanDTO, time: number) {
    const accountIds = await this.recipients();
    if (accountIds.length === 0) return this.cancel(plan, 'CANCELLED', 'CANCELLED', 'Нет супер-админов с включённой стратегией');
    const risk = Math.abs(plan.entry - plan.stopLoss);
    const m5 = this.market.m5().slice(-36);
    const high = m5.length ? Math.max(...m5.map((c) => c.high)) : plan.entry;
    const low = m5.length ? Math.min(...m5.map((c) => c.low)) : plan.entry;
    // TradingSession/Trade carry the scalping range columns; here they hold the last 3h as context.
    const range = { rangeStart: time - 3 * 3_600_000, rangeEnd: time, highDemand: high, lowDemand: low, rangePoints: high - low, upperLevel: plan.takeProfit3, lowerLevel: plan.stopLoss };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const signalId = buildSignalId(this.config.strategy, this.config.symbol, time, plan.direction);
    const created = await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: this.config.timeframe,
        sessionId: session.id,
        direction: plan.direction,
        ...range,
        movementStartTime: time,
        movementStartPrice: plan.entry,
        confirmationTime: time,
        entryPrice: plan.entry,
        stopLoss: plan.stopLoss,
        signalId,
        longTerm: { dailySpeed: risk, breakevenStep: risk, takeProfit1: plan.takeProfit1, takeProfit2: plan.takeProfit2, takeProfit3: plan.takeProfit3, stage: 0, targetsHit: 0 },
      },
      accountIds,
    );
    if (created === 0) return this.cancel(plan, 'CANCELLED', 'CANCELLED', 'Позиция не открыта');
    this.plan = await updatePlan(plan.id, {
      status: 'OPEN',
      filledAt: time,
      filledPrice: plan.entry,
      signalId,
      events: [...plan.events, { time, kind: 'FILLED', text: `Вход исполнен по ${plan.entry.toFixed(2)}` }],
    });
    this.onChange();
  }

  private async manageOpen(plan: AiLongPlanDTO, price: number, time: number) {
    const signalId = plan.signalId;
    const entry = plan.filledPrice ?? plan.entry;
    if (!signalId) return;
    const sign = plan.direction === 'BUY' ? 1 : -1;
    // Booked P&L is net of the spread; the stop/target tests use the raw price.
    const pnl = sign * (price - entry) - env.aiSpreadPoints;

    if (sign * (price - plan.takeProfit3) >= 0) {
      await closeTradeByTakeProfit(signalId, price, time, pnl);
      return this.finish('TP3', price, time, pnl, `Цель 3 достигнута (${plan.takeProfit3.toFixed(2)})`);
    }
    if (sign * (price - plan.currentStop) <= 0) {
      await closeTradeByStopLoss(signalId, price, time, pnl);
      const outcome = pnl > 0.5 ? 'TRAILED_STOP' : pnl < -0.5 ? 'STOP' : 'BREAKEVEN';
      return this.finish(outcome, price, time, pnl, `Выход по стопу ${plan.currentStop.toFixed(2)}`);
    }

    const events: PlanEvent[] = [];
    const patch: PlanPatch = {};
    if (plan.targetsHit < 2 && sign * (price - plan.takeProfit2) >= 0) {
      patch.targetsHit = 2;
      patch.stage = 2;
      patch.currentStop = plan.takeProfit1;
      events.push({ time, kind: 'TP', text: `Цель 2 (${plan.takeProfit2.toFixed(2)}): стоп перенесён на цель 1 (${plan.takeProfit1.toFixed(2)})` });
    } else if (plan.targetsHit < 1 && sign * (price - plan.takeProfit1) >= 0) {
      patch.targetsHit = 1;
      patch.stage = 1;
      patch.currentStop = entry;
      events.push({ time, kind: 'TP', text: `Цель 1 (${plan.takeProfit1.toFixed(2)}): стоп в безубыток (${entry.toFixed(2)})` });
    }
    if (events.length === 0) return;
    await markTargetsHit(signalId, patch.targetsHit as number);
    await moveStopLoss(signalId, patch.currentStop as number, patch.stage);
    this.plan = await updatePlan(plan.id, { ...patch, events: [...plan.events, ...events] });
    this.onChange();
  }

  /** The plan is over: record the result, free the module for the next plan and ask the model for a post-mortem. */
  private async finish(outcome: string, exitPrice: number, time: number, pnl: number, note: string) {
    const plan = this.plan;
    if (!plan) return;
    const events = [...plan.events, { time, kind: 'EXIT' as const, text: `${note} · ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} п.` }];
    const closed = await updatePlan(plan.id, { status: 'CLOSED', closedAt: time, exitPrice, pnlPoints: pnl, outcome, events });
    this.plan = null;
    this.onChange();
    void this.writePostmortem(closed).catch((err) => console.error('[ai-long] Post-mortem failed:', err));
  }

  private async cancel(plan: AiLongPlanDTO, status: 'CANCELLED' | 'EXPIRED', outcome: string, note: string) {
    await updatePlan(plan.id, { status, closedAt: Date.now(), outcome, events: [...plan.events, { time: Date.now(), kind: 'CANCELLED', text: note }] });
    this.plan = null;
    this.onChange();
  }

  /** Manual: cancel a plan that is still waiting for its entry. */
  cancelPending() {
    return this.enqueue(async () => {
      const plan = this.plan;
      if (!plan || plan.status !== 'PENDING') return false;
      await this.cancel(plan, 'CANCELLED', 'CANCELLED', 'Отменён вручную');
      return true;
    });
  }

  /** «Закрыть позицию» for one account; the plan ends once nobody holds the position. */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number) {
    return this.enqueue(async () => {
      const plan = this.plan;
      if (!plan || plan.status !== 'OPEN' || !plan.signalId) return null;
      const entry = plan.filledPrice ?? plan.entry;
      const pnlPoints = (plan.direction === 'BUY' ? 1 : -1) * (currentPrice - entry) - env.aiSpreadPoints;
      if (!(await closeTradeManually(plan.signalId, accountId, currentPrice, currentTime, pnlPoints))) return null;
      if ((await countOpenTradesForSignal(plan.signalId)) === 0) await this.finish('MANUAL', currentPrice, currentTime, pnlPoints, 'Закрыто вручную');
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  // --- reviews ---------------------------------------------------------------------------------

  /** Asks the model right now (button), without waiting for the next H4 close. */
  analyzeNow() {
    return this.reviewIfDue(true);
  }

  private async reviewIfDue(force: boolean) {
    if (!this.enabled || this.analyzing) return;
    const now = Date.now();
    if (!force && (now < this.retryAt || h4Key(now) <= this.lastReviewKey)) return;
    this.analyzing = true;
    this.onChange();
    try {
      const done = await this.review(now);
      if (done) {
        this.lastReviewKey = h4Key(now);
        void writeSetting(KEY_LAST_REVIEW, String(this.lastReviewKey)).catch(() => undefined);
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.retryAt = Date.now() + RETRY_AFTER_ERROR_MS;
      console.error('[ai-long] Review failed:', this.lastError);
    } finally {
      this.analyzing = false;
      this.onChange();
    }
  }

  private mode(): Mode {
    return this.plan?.status === 'OPEN' ? 'OPEN' : this.plan?.status === 'PENDING' ? 'PENDING' : 'NONE';
  }

  /** Returns false when the review was postponed (stale price, news) so it is tried again soon. */
  private async review(now: number): Promise<boolean> {
    const snapshot = this.price;
    if (!snapshot || now - snapshot.time > MAX_PRICE_AGE_MS) {
      this.lastError = 'Нет свежей цены (рынок закрыт?) — пересмотр отложен';
      this.retryAt = now + 5 * 60_000;
      return false;
    }
    if (this.daily.length < 20 || this.h4.length < 30) {
      await this.loadData();
      if (this.daily.length < 20) throw new Error('Недостаточно дневных свечей для анализа');
    }
    const mode = this.mode();
    this.guard = null;
    if (mode === 'NONE') {
      const news = newsBlackout(now);
      if (news) {
        this.guard = { reason: `Новости: ${news.event.title} — новый план не строим`, until: news.event.time + 15 * 60_000 };
        this.retryAt = now + 5 * 60_000;
        return false;
      }
      const lossGuard = await this.lossGuard(now);
      if (lossGuard) {
        this.guard = lossGuard;
        return true;
      }
    }

    const reply = await askClaude(SYSTEM_PROMPT, await this.buildPrompt(snapshot.value, now), 1500, undefined, LONG_REQUEST_TIMEOUT_MS);
    this.lastError = null;
    this.retryAt = 0;
    this.addUsage(reply.usage);
    const parsed = parseReply(reply.text);
    const base = { reply, snapshotPrice: snapshot.value };
    if (!parsed) console.error('[ai-long] Unparsable reply:', reply.text.slice(0, 400).replace(/\s+/g, ' '));
    await this.apply(mode, parsed, { ...base, raw: reply.text });
    return true;
  }

  private async lossGuard(now: number): Promise<{ reason: string; until: number } | null> {
    const finished = await listRecentFinishedPlans(MAX_CONSECUTIVE_LOSSES).catch(() => []);
    if (finished.length < MAX_CONSECUTIVE_LOSSES || !finished.every((p) => (p.pnlPoints ?? 0) < 0)) return null;
    const until = (finished[finished.length - 1].closedAt ?? 0) + LOSS_PAUSE_MS;
    return now < until ? { reason: `${MAX_CONSECUTIVE_LOSSES} убыточных плана подряд — пауза после серии`, until } : null;
  }

  private async buildPrompt(price: number, now: number): Promise<string> {
    const m5 = this.market.m5();
    const h1 = this.market.h1();
    const daily = this.daily;
    const dCloses = daily.map((c) => c.close);
    const h4Closes = this.h4.map((c) => c.close);
    const last20 = daily.slice(-21, -1);
    const indicators = {
      price: round(price),
      d1: { ema20: round(ema(dCloses, 20)), ema50: round(ema(dCloses, 50)), rsi14: round(rsi(dCloses), 1), atr14: round(atr(daily)), high20d: last20.length ? round(Math.max(...last20.map((c) => c.high))) : null, low20d: last20.length ? round(Math.min(...last20.map((c) => c.low))) : null },
      h4: { ema20: round(ema(h4Closes, 20)), ema50: round(ema(h4Closes, 50)), rsi14: round(rsi(h4Closes), 1), atr14: round(atr(this.h4)) },
    };
    const context = computeContext({ price, now, m5, h1, daily });

    const memory: string[] = [];
    const finished = await listRecentFinishedPlans(4).catch(() => []);
    if (finished.length > 0) {
      memory.push(
        `Your recent finished plans (oldest first):\n${finished
          .map((p) => `${new Date(p.createdAt).toISOString().slice(5, 16)} ${p.direction} entry ${p.entry.toFixed(2)} → ${p.outcome} ${(p.pnlPoints ?? 0) >= 0 ? '+' : ''}${(p.pnlPoints ?? 0).toFixed(1)} pts${p.postmortem ? ` | lesson: ${p.postmortem.replace(/\s+/g, ' ').slice(0, 220)}` : ''}`)
          .join('\n')}`,
      );
    }
    const answers = this.history.slice(0, 3);
    if (answers.length > 0) {
      memory.push(`Your last answers (newest first):\n${answers.map((a) => `${new Date(a.time).toISOString().slice(5, 16)} ${a.decision} — ${a.analysis.replace(/\s+/g, ' ').slice(0, 200)}`).join('\n')}`);
    }

    const plan = this.plan;
    const planText = !plan
      ? 'Current state: NO ACTIVE PLAN (use format A).'
      : plan.status === 'PENDING'
        ? `Current state: PENDING plan (use format B): ${plan.direction} limit ${plan.entry.toFixed(2)}, stop ${plan.stopLoss.toFixed(2)}, TP ${plan.takeProfit1.toFixed(2)}/${plan.takeProfit2.toFixed(2)}/${plan.takeProfit3.toFixed(2)}, invalidation ${plan.invalidation?.toFixed(2) ?? 'none'}, expires ${new Date(plan.expiresAt).toISOString().slice(5, 16)} UTC. Thesis: ${plan.thesis}`
        : `Current state: OPEN position (use format C): ${plan.direction} from ${(plan.filledPrice ?? plan.entry).toFixed(2)}, current stop ${plan.currentStop.toFixed(2)}, targets ${plan.takeProfit1.toFixed(2)}/${plan.takeProfit2.toFixed(2)}/${plan.takeProfit3.toFixed(2)}, targets hit ${plan.targetsHit}, floating ${((plan.direction === 'BUY' ? 1 : -1) * (price - (plan.filledPrice ?? plan.entry))).toFixed(1)} pts. Original thesis: ${plan.thesis}`;

    return [
      ...memory,
      planText,
      `Now (UTC): ${new Date(now).toISOString()}`,
      `Indicators: ${JSON.stringify(indicators)}`,
      formatContext(context),
      formatEvents(now, 72),
      formatBriefing(now),
      `Last 30 daily candles:\n${daily.slice(-30).map(fmtDay).join('\n')}`,
      `Last 30 four-hour candles (the last one is still forming):\n${this.h4.slice(-30).map(fmt).join('\n')}`,
      `Last 12 hourly candles:\n${h1.slice(-12).map(fmt).join('\n')}`,
    ].join('\n\n');
  }

  private addUsage(usage: ClaudeUsage) {
    this.usage.requests += 1;
    this.usage.inputTokens += usage.inputTokens;
    this.usage.outputTokens += usage.outputTokens;
    this.usage.costUsd += costUsd(usage) ?? 0;
  }

  /** Saves one answer (also kept in memory for the page) — a failed write is logged, never blocks the plan. */
  private async record(entry: Omit<AiAnalysisRecord, 'id' | 'time' | 'inputTokens' | 'outputTokens' | 'costUsd'>, usage: ClaudeUsage, price: number | null) {
    const full = { ...entry, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUsd: costUsd(usage) };
    let saved: AiAnalysisRecord;
    try {
      saved = await saveAiAnalysis({ ...full, symbol: this.config.symbol, model: getAiConfig().model, price, strategy: AI_LONG_STRATEGY });
    } catch (err) {
      console.error('[ai-long] Failed to save the analysis:', err);
      saved = { ...full, id: `mem-${Date.now()}`, time: Date.now() };
    }
    this.history = [saved, ...this.history].slice(0, HISTORY_LIMIT);
  }

  private validate(parsed: Record<string, unknown>, live: number, now: number): { ok: true; plan: ValidPlan } | { ok: false; reason: string } {
    const direction = parsed.decision === 'BUY' || parsed.decision === 'SELL' ? parsed.decision : null;
    if (!direction) return { ok: false, reason: 'Не указано направление' };
    const entry = asNumber(parsed.entry);
    const stopLoss = asNumber(parsed.stopLoss);
    const tp1 = asNumber(parsed.takeProfit1);
    const tp2 = asNumber(parsed.takeProfit2);
    const tp3 = asNumber(parsed.takeProfit3);
    if (entry === null || stopLoss === null || tp1 === null || tp2 === null || tp3 === null) return { ok: false, reason: 'В ответе нет входа, стопа или трёх целей' };
    const sign = direction === 'BUY' ? 1 : -1;
    if (!(sign * (entry - stopLoss) > 0 && sign * (tp1 - entry) > 0 && sign * (tp2 - tp1) > 0 && sign * (tp3 - tp2) > 0)) {
      return { ok: false, reason: 'Стоп, вход и цели расположены в неверном порядке' };
    }
    const atrD = atr(this.daily);
    const maxPullback = Math.max(25, atrD ?? 0);
    const maxStop = atrD ? Math.max(40, 2.5 * atrD) : 120;
    const toEntry = sign * (live - entry); // > 0: entry is a pullback (better than the price)
    if (toEntry < -MARKET_ENTRY_TOLERANCE) return { ok: false, reason: `Вход ${entry} хуже текущей цены ${live.toFixed(2)} (стоп-входы не поддерживаются)` };
    if (toEntry > maxPullback) return { ok: false, reason: `Вход ${entry} слишком далеко от цены (${toEntry.toFixed(0)} п., максимум ${maxPullback.toFixed(0)})` };
    const risk = sign * (entry - stopLoss);
    if (risk < MIN_STOP_POINTS || risk > maxStop) return { ok: false, reason: `Стоп ${risk.toFixed(1)} п. вне допустимых ${MIN_STOP_POINTS}–${maxStop.toFixed(0)}` };
    if (sign * (tp1 - entry) / risk < MIN_TP1_RR) return { ok: false, reason: `Цель 1 меньше ${MIN_TP1_RR}R` };
    if (sign * (tp3 - entry) / risk < MIN_TP3_RR) return { ok: false, reason: `Цель 3 меньше ${MIN_TP3_RR}R` };
    const rawInvalidation = asNumber(parsed.invalidation);
    const invalidation = rawInvalidation !== null && sign * (entry - rawInvalidation) > 0 && sign * (rawInvalidation - stopLoss) >= 0 ? rawInvalidation : null;
    const hours = Math.min(MAX_VALID_HOURS, Math.max(MIN_VALID_HOURS, asNumber(parsed.validHours) ?? DEFAULT_VALID_HOURS));
    const confidence = asNumber(parsed.confidence);
    return {
      ok: true,
      plan: {
        immediate: Math.abs(toEntry) <= MARKET_ENTRY_TOLERANCE,
        direction,
        // Already at the level: enter at the live price.
        entry: Math.abs(toEntry) <= MARKET_ENTRY_TOLERANCE ? live : entry,
        stopLoss,
        takeProfit1: tp1,
        takeProfit2: tp2,
        takeProfit3: tp3,
        invalidation,
        expiresAt: now + hours * 3_600_000,
        setup: asText(parsed.setup, 40)?.toLowerCase() ?? null,
        confidence: confidence === null ? null : Math.min(5, Math.max(1, Math.round(confidence))),
        holding: asText(parsed.holding, 60),
        thesis: asText(parsed.thesis, 1800) ?? '',
        risks: asText(parsed.risks, 600),
      },
    };
  }

  private async apply(mode: Mode, parsed: Record<string, unknown> | null, ctx: { reply: Awaited<ReturnType<typeof askClaude>>; snapshotPrice: number; raw: string }) {
    const { reply, snapshotPrice } = ctx;
    const usage = reply.usage;
    const now = Date.now();
    const live = this.price?.value ?? snapshotPrice;
    const thesis = asText(parsed?.thesis, 1800) ?? (parsed ? '' : 'Ответ модели не удалось разобрать');
    const setup = asText(parsed?.setup, 40)?.toLowerCase() ?? null;
    const rawConfidence = asNumber(parsed?.confidence);
    const confidence = rawConfidence === null ? null : Math.min(5, Math.max(1, Math.round(rawConfidence)));
    const common = { analysis: thesis, setup, confidence, signalId: null as string | null, entry: null, stopLoss: null, takeProfit: null };
    const skip = (rejected: string | null = null) => this.record({ ...common, decision: 'SKIP', rejected }, usage, live);
    const action = typeof parsed?.action === 'string' ? parsed.action.toUpperCase() : '';

    if (!parsed) return skip(`Ответ модели не удалось разобрать: «${ctx.raw.replace(/\s+/g, ' ').slice(0, 200)}${ctx.raw.length > 200 ? '…' : ''}»`);

    // New plan (no plan yet, or REPLACE of a pending one).
    if (mode === 'NONE' || (mode === 'PENDING' && action === 'REPLACE')) {
      const decision = parsed.decision === 'BUY' || parsed.decision === 'SELL' ? parsed.decision : 'SKIP';
      if (decision === 'SKIP') return skip();
      const checked = this.validate(parsed, live, now);
      const fields = { entry: asNumber(parsed.entry), stopLoss: asNumber(parsed.stopLoss), takeProfit: asNumber(parsed.takeProfit3) };
      if (!checked.ok) {
        await this.record({ ...common, ...fields, decision, rejected: checked.reason }, usage, live);
        return;
      }
      await this.enqueue(async () => {
        if (this.plan?.status === 'PENDING') await this.cancel(this.plan, 'CANCELLED', 'CANCELLED', 'Заменён новым планом');
        else if (this.plan) return; // opened meanwhile: the old one wins
        const { immediate, ...p } = checked.plan;
        this.plan = await createPlan({
          symbol: this.config.symbol,
          ...p,
          events: [{ time: now, kind: 'PLACED', text: `План: ${p.direction} лимит ${p.entry.toFixed(2)}, стоп ${p.stopLoss.toFixed(2)}, цели ${p.takeProfit1.toFixed(2)} / ${p.takeProfit2.toFixed(2)} / ${p.takeProfit3.toFixed(2)}` }],
        });
        if (immediate && this.plan) await this.fill(this.plan, Date.now());
        this.onChange();
      });
      await this.record({ ...common, ...fields, analysis: checked.plan.thesis, decision, rejected: null }, usage, live);
      return;
    }

    if (mode === 'PENDING') {
      if (action === 'CANCEL') {
        await this.enqueue(async () => {
          if (this.plan?.status === 'PENDING') await this.cancel(this.plan, 'CANCELLED', 'CANCELLED', `Отменён по пересмотру: ${thesis.slice(0, 200)}`);
        });
        return skip();
      }
      await this.note(`Пересмотр: оставлен. ${thesis.slice(0, 240)}`);
      return skip();
    }

    // OPEN
    if (action === 'EXIT') {
      await this.enqueue(async () => {
        const plan = this.plan;
        if (!plan || plan.status !== 'OPEN' || !plan.signalId) return;
        const price = this.price?.value ?? live;
        const pnl = (plan.direction === 'BUY' ? 1 : -1) * (price - (plan.filledPrice ?? plan.entry)) - env.aiSpreadPoints;
        await closeTradeByAi(plan.signalId, price, Date.now(), pnl);
        await this.finish('AI_EXIT', price, Date.now(), pnl, `ИИ вышел досрочно: ${thesis.slice(0, 200)}`);
      });
      return skip();
    }
    if (action === 'TIGHTEN') {
      const newStop = asNumber(parsed.stopLoss);
      await this.enqueue(async () => {
        const plan = this.plan;
        if (!plan || plan.status !== 'OPEN' || !plan.signalId || newStop === null) return;
        const sign = plan.direction === 'BUY' ? 1 : -1;
        const price = this.price?.value ?? live;
        // Only in the trade's favour and not so close that the next tick stops it out.
        if (sign * (newStop - plan.currentStop) <= 0.5 || sign * (price - newStop) < 3) return;
        await moveStopLoss(plan.signalId, newStop, plan.stage);
        this.plan = await updatePlan(plan.id, { currentStop: newStop, events: [...plan.events, { time: Date.now(), kind: 'STOP_MOVED', text: `Стоп подтянут до ${newStop.toFixed(2)}: ${thesis.slice(0, 200)}` }] });
        this.onChange();
      });
      return skip();
    }
    await this.note(`Пересмотр: держим. ${thesis.slice(0, 240)}`);
    return skip();
  }

  private note(text: string) {
    return this.enqueue(async () => {
      if (!this.plan) return;
      this.plan = await updatePlan(this.plan.id, { events: [...this.plan.events, { time: Date.now(), kind: 'REVIEW', text }] });
      this.onChange();
    });
  }

  /** After a plan closed the model compares what it planned with what actually happened and names the lesson. */
  private async writePostmortem(plan: AiLongPlanDTO) {
    if (!getAiConfig().apiKey) return;
    const summary = [
      `Plan: ${plan.direction} limit ${plan.entry.toFixed(2)}, stop ${plan.stopLoss.toFixed(2)}, targets ${plan.takeProfit1.toFixed(2)} / ${plan.takeProfit2.toFixed(2)} / ${plan.takeProfit3.toFixed(2)}.`,
      `Original thesis: ${plan.thesis}`,
      `Risks you named: ${plan.risks ?? 'none'}`,
      `Timeline:\n${plan.events.map((e) => `${new Date(e.time).toISOString().slice(5, 16)} ${e.kind} ${e.text}`).join('\n')}`,
      `Result: ${plan.outcome}, ${(plan.pnlPoints ?? 0) >= 0 ? '+' : ''}${(plan.pnlPoints ?? 0).toFixed(1)} points.`,
    ].join('\n');
    const reply = await askClaude(
      'You review a finished gold trade plan. In 3-5 sentences in Russian explain what was planned, what actually happened, what in the analysis was right or wrong, and end with one concrete lesson for the next plan. Plain text, no JSON.',
      summary,
      700,
      undefined,
      LONG_REQUEST_TIMEOUT_MS,
    );
    this.addUsage(reply.usage);
    const text = reply.text.trim().slice(0, 1500);
    if (!text) return;
    await updatePlan(plan.id, { postmortem: text });
    await this.record({ decision: 'NOTE', analysis: text, setup: 'postmortem', confidence: null, entry: null, stopLoss: null, takeProfit: null, rejected: null, signalId: plan.signalId }, reply.usage, null);
    this.onChange();
  }
}
