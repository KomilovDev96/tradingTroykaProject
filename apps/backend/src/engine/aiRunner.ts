import type { Candle } from '@troyka/strategy-engine';
import { askClaude, costUsd, modelPrice, type ClaudeUsage, type RateLimitInfo } from '../ai/claudeClient';
import { getAiConfig } from '../ai/aiConfig';
import { atr, ema, round, rsi } from '../ai/indicators';
import { listRecipientIds } from '../db/strategyActivationRepository';
import { AI_SCALP, aiSetupStats, aiUsageTotals, listAiAnalyses, listAiLessons, readAiEnabled, saveAiAnalysis, writeAiEnabled, type AiAnalysisRecord } from '../db/aiRepository';
import { createTradingSession } from '../db/sessionRepository';
import {
  buildSignalId,
  closeTradeByStopLoss,
  closeTradeByTakeProfit,
  closeTradeManually,
  countOpenTradesForSignal,
  createTradesForSignal,
  getAllClosedTrades,
  moveStopLoss,
  type TradeDTO,
} from '../db/tradeRepository';
import { env } from '../env';
import { computeContext, formatContext } from '../ai/marketContext';
import { marketState, MAX_PRICE_AGE_MS, REOPEN_AFTER_CLOSED_MS, type MarketState } from '../ai/marketHours';
import { DIRECTION_RULES, SCALP_PLAYBOOKS } from '../ai/strategyLibrary';
import { formatBriefing, noTradeReason } from '../ai/briefing';
import { formatEvents, newsBlackout } from '../marketdata/calendar';
import type { EngineRunnerConfig } from './runner';

/** Guard rails around whatever the model answers (gold: 1 point = $1). */
const MIN_STOP_POINTS = 2;
const MAX_STOP_POINTS = 15;
const MIN_REWARD_RISK = 1;
/** The model answers in seconds: the live price may have moved away from the entry it saw. */
const MAX_ENTRY_DRIFT_POINTS = 2;
/** At +1R the stop goes to breakeven, afterwards it trails 1R behind the best price. */
const BREAKEVEN_AT_R = 1;
const HISTORY_LIMIT = 20;
/** How much of its own past the model sees in every request. */
const MEMORY_ANALYSES = 10;
const MEMORY_TRADES = 8;
/** The model is asked once per closed M5 candle, or when price touches a key level (with a cooldown per level). */
const LEVEL_TOUCH_POINTS = 1;
const LEVEL_COOLDOWN_MS = 15 * 60_000;
const M5_MS = 5 * 60_000;
/** Safety guards: no new entries (and no model request) while one of them is active. */
const MAX_CONSECUTIVE_LOSSES = 3;
const LOSS_STREAK_PAUSE_MS = 90 * 60_000;
/** Net result of the UTC day (points) at which the AI stops until the next day. */
const DAILY_LOSS_LIMIT_POINTS = -30;

const SYSTEM_PROMPT = `You are a disciplined intraday scalping analyst for spot gold (XAUUSD). 1 point = $1.
You get recent 5-minute candles, hourly candles, indicators, the session, key levels computed from real data (previous day/week, Asian range, swings, round numbers) and the economic calendar. First analyse the market (trend, momentum, levels, volatility, news), then decide.
Use the given levels for entries and stops; do not invent levels. Be careful in thin liquidity and when the daily range is already spent (above ~100% of the daily ATR) — prefer SKIP or a smaller target then. Gold falls when the dollar and US real yields rise and rises on risk-off/geopolitics: after a news release judge the reaction of price, not the number itself.
This is scalping: you are expected to look for a trade setup in almost every request.
${DIRECTION_RULES}
${SCALP_PLAYBOOKS}
Answer SKIP only when there is genuinely no usable level, the market is dead, or the move has already run away from every level. Do not skip just because the H1 trend and the M5 move disagree, or because the market is ranging: a range gives two clear trades at its edges.
If you skipped several times in a row with the same reasoning, re-check whether a range-edge or pullback entry now exists before skipping again.
Reply with ONE JSON object and nothing else:
{"decision":"BUY"|"SELL"|"SKIP","setup":"one of the method names above","confidence":1-5,"buyScore":1-5,"sellScore":1-5,"analysis":"2-4 sentences in Russian: the best long idea, the best short idea and why one wins","entry":number,"stopLoss":number,"takeProfit":number}
Rules: for BUY stopLoss < entry < takeProfit; for SELL takeProfit < entry < stopLoss. Stop distance ${MIN_STOP_POINTS}-${MAX_STOP_POINTS} points,
reward/risk at least ${MIN_REWARD_RISK}. Put the stop behind a real level, not an arbitrary number. entry is the current price (or very close). For SKIP omit entry/stopLoss/takeProfit (setup/confidence may be omitted too) but keep buyScore and sellScore.
You also get your own previous answers and the outcomes of your recent trades. Use them: stay consistent unless the market gave a new reason to change your view, and be more selective after a series of stopped-out trades.`;

export type AiAnalysis = AiAnalysisRecord;

export interface AiPosition {
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  initialStopLoss: number;
  stopLoss: number;
  takeProfit: number;
  risk: number;
  /** 0 = initial stop, 1 = breakeven reached (stop at or above entry). */
  stage: number;
  /** Best price seen in the trade's favour — the trailing stop hangs off it. */
  bestPrice: number;
  openedAt: number;
}

export interface AiStatus {
  configured: boolean;
  enabled: boolean;
  analyzing: boolean;
  model: string;
  intervalSec: number;
  nextAnalysisAt: number | null;
  price: number | null;
  position: (AiPosition & { pnlPoints: number }) | null;
  last: AiAnalysis | null;
  history: AiAnalysis[];
  lastError: string | null;
  /** Whether the market trades now; while it is shut the AI sends no requests and opens nothing. */
  market: MarketState;
  /** Why new entries are blocked right now (news, loss streak, daily loss), or null. */
  guard: { reason: string; until: number | null } | null;
  usage: { requests: number; inputTokens: number; outputTokens: number; since: number; costUsd: number; priceKnown: boolean; inputPerMTok: number | null; outputPerMTok: number | null };
  rateLimit: RateLimitInfo | null;
}

interface MarketSource {
  m5: () => Candle[];
  h1: () => Candle[];
  daily: () => Candle[];
}

const fmt = (c: Candle) => `${new Date(c.time).toISOString().slice(5, 16)} O${c.open.toFixed(2)} H${c.high.toFixed(2)} L${c.low.toFixed(2)} C${c.close.toFixed(2)}`;

/** Pulls a JSON object out of the model's text, tolerating a ```json fence or stray prose. */
function parseReply(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const asNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * The AI strategy: Claude analyses the market and proposes entry, stop and target; plain code
 * validates the answer, opens the position for super admins and manages it (automatic breakeven,
 * trailing stop, stop/target exits). Off by default and in-memory only: a restart turns it off.
 */
export class AiRunner {
  private enabled = false;
  private analyzing = false;
  private timer: NodeJS.Timeout | null = null;
  private nextAnalysisAt: number | null = null;
  /** Open time of the last closed M5 candle we already analysed: a newer one is the trigger for the next request. */
  private lastAnalyzedCandle = 0;
  private levelCooldown = new Map<string, number>();
  /** What the model said about the position that is open now (for its post-mortem). */
  private openMeta: { setup: string | null; confidence: number | null; analysis: string } | null = null;
  private price: { value: number; time: number } | null = null;
  private position: AiPosition | null = null;
  private openSignalId: string | null = null;
  private history: AiAnalysis[] = [];
  private analysisCounter = 0;
  private lastError: string | null = null;
  private guard: { reason: string; until: number | null } | null = null;
  private usage = { requests: 0, inputTokens: 0, outputTokens: 0, since: Date.now(), costUsd: 0 };
  private rateLimit: RateLimitInfo | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** When we first noticed the market was shut (null while it trades). */
  private closedSince: number | null = null;
  /** Set when the market reopens after a real break: the next check asks the model at once instead of waiting for a candle. */
  private forceAnalysis = false;
  private reopenedAt: number | null = null;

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

  hydrateFromOpenTrade(trade: TradeDTO) {
    const initial = trade.initialStopLoss ?? trade.stopLoss;
    const sign = trade.direction === 'BUY' ? 1 : -1;
    const risk = Math.abs(trade.entryPrice - initial);
    if (trade.takeProfit1 === null || risk === 0) {
      console.error(`[ai] Open trade ${trade.id} has no target — not restored`);
      return;
    }
    this.openSignalId = trade.signalId;
    this.position = {
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      initialStopLoss: initial,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit1,
      risk,
      stage: trade.stage,
      // The trailing stop sits `risk` behind the best price once breakeven is reached.
      bestPrice: trade.stage >= 1 ? trade.stopLoss + sign * risk : trade.entryPrice,
      openedAt: trade.confirmationTime,
    };
  }

  /** Restores the history and usage counters from Postgres, so a restart doesn't reset them. */
  async loadFromDb() {
    this.history = await listAiAnalyses(HISTORY_LIMIT);
    this.usage = await aiUsageTotals();
    // Back on after a restart/deploy if the super admin had left it on (needs the API key and a price feed).
    if (getAiConfig().apiKey && (await readAiEnabled())) {
      this.setEnabled(true, false);
      console.log('[ai] Strategy restored as ON after restart');
    }
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled: boolean, persist = true) {
    if (enabled === this.enabled) return;
    if (enabled && !getAiConfig().apiKey) throw new Error('AI API key is not set');
    this.enabled = enabled;
    if (persist) void writeAiEnabled(enabled).catch((err) => console.error('[ai] Failed to save the on/off switch:', err));
    if (enabled) {
      this.lastError = null;
      this.timer = setInterval(() => void this.analyzeIfDue(), 5_000);
      this.nextAnalysisAt = Date.now();
      void this.analyzeIfDue();
    } else {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.nextAnalysisAt = null;
    }
    this.onChange();
  }

  getStatus(): AiStatus {
    const price = this.price?.value ?? null;
    const position = this.position;
    return {
      configured: Boolean(getAiConfig().apiKey),
      enabled: this.enabled,
      analyzing: this.analyzing,
      model: getAiConfig().model,
      // Effective cadence: one request per closed 5-minute candle (plus occasional level touches).
      intervalSec: M5_MS / 1000,
      nextAnalysisAt: this.enabled && !position ? Math.max(this.nextAnalysisAt ?? 0, (Math.floor(Date.now() / M5_MS) + 1) * M5_MS) : this.nextAnalysisAt,
      price,
      position: position && price !== null ? { ...position, pnlPoints: (position.direction === 'BUY' ? 1 : -1) * (price - position.entryPrice) } : null,
      last: this.history.find((h) => h.decision !== 'NOTE') ?? null,
      history: this.history,
      lastError: this.lastError,
      market: marketState(Date.now(), this.price?.time ?? null),
      guard: this.guard,
      usage: { ...this.usage, priceKnown: modelPrice() !== null, inputPerMTok: modelPrice()?.inputPerMTok ?? null, outputPerMTok: modelPrice()?.outputPerMTok ?? null },
      rateLimit: this.rateLimit,
    };
  }

  /** Called for every price tick (also while off — an open position must stay protected). */
  tick(price: number, time: number): Promise<void> {
    this.price = { value: price, time };
    if (!this.position) return Promise.resolve();
    return this.enqueue(() => this.managePosition(price, time)).catch((err) => console.error('[ai] Tick processing failed:', err));
  }

  private async managePosition(price: number, time: number) {
    const pos = this.position;
    const signalId = this.openSignalId;
    if (!pos || !signalId) return;
    const sign = pos.direction === 'BUY' ? 1 : -1;
    // Booked P&L is net of the spread; the stop/target tests above use the raw price.
    const pnl = sign * (price - pos.entryPrice) - env.aiSpreadPoints;

    if (sign * (price - pos.takeProfit) >= 0) {
      await closeTradeByTakeProfit(signalId, price, time, pnl);
      this.afterClose(pos, signalId, price, pnl, 'target');
      this.releasePosition();
      return;
    }
    if (sign * (price - pos.stopLoss) <= 0) {
      await closeTradeByStopLoss(signalId, price, time, pnl);
      this.afterClose(pos, signalId, price, pnl, pos.stage >= 1 ? 'trailing stop' : 'stop loss');
      this.releasePosition();
      return;
    }

    if (sign * (price - pos.bestPrice) > 0) pos.bestPrice = price;
    const bestProfit = sign * (pos.bestPrice - pos.entryPrice);
    if (bestProfit >= BREAKEVEN_AT_R * pos.risk) {
      const nextStop = pos.bestPrice - sign * pos.risk;
      if (sign * (nextStop - pos.stopLoss) > 0.005) {
        pos.stopLoss = nextStop;
        pos.stage = 1;
        await moveStopLoss(signalId, nextStop, 1);
        this.onChange();
      }
    }
  }

  /** After a close the model reviews the trade in a few lines; the lesson goes into its memory. Never blocks trading. */
  private afterClose(pos: AiPosition, signalId: string, exitPrice: number, pnl: number, reason: string) {
    const meta = this.openMeta;
    this.openMeta = null;
    void this.writePostmortem(pos, signalId, exitPrice, pnl, reason, meta).catch((err) => console.error('[ai] Post-mortem failed:', err instanceof Error ? err.message : err));
  }

  private async writePostmortem(pos: AiPosition, signalId: string, exitPrice: number, pnl: number, reason: string, meta: { setup: string | null; confidence: number | null; analysis: string } | null) {
    if (!getAiConfig().apiKey) return;
    const sign = pos.direction === 'BUY' ? 1 : -1;
    const held = Math.round((Date.now() - pos.openedAt) / 60_000);
    const summary = [
      `${pos.direction} entry ${pos.entryPrice.toFixed(2)}, initial stop ${pos.initialStopLoss.toFixed(2)}, target ${pos.takeProfit.toFixed(2)}${meta?.setup ? `, setup ${meta.setup}` : ''}${meta?.confidence ? `, confidence ${meta.confidence}/5` : ''}.`,
      meta?.analysis ? `Your reasoning at entry: ${meta.analysis}` : '',
      `Result: exit ${exitPrice.toFixed(2)} (${reason}), ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} pts net of spread, held ${held} min. The best price in the trade's favour was ${(sign * (pos.bestPrice - pos.entryPrice)).toFixed(1)} pts from entry.`,
    ]
      .filter(Boolean)
      .join('\n');
    const reply = await askClaude(
      'You review a finished scalping trade on gold. In 2-3 sentences in Russian say what worked or did not (entry location, stop placement, timing, ignoring a level or news) and end with one concrete lesson for the next trade. Plain text, no JSON.',
      summary,
      400,
      undefined,
      90_000,
    );
    this.addUsage(reply.usage, reply.rateLimit);
    const text = reply.text.trim().slice(0, 900);
    if (!text) return;
    await this.record({ decision: 'NOTE', analysis: text, setup: 'postmortem', confidence: null, entry: null, stopLoss: null, takeProfit: null, rejected: null, signalId, inputTokens: reply.usage.inputTokens, outputTokens: reply.usage.outputTokens, costUsd: costUsd(reply.usage) });
    this.onChange();
  }

  private releasePosition() {
    this.position = null;
    this.openSignalId = null;
    this.nextAnalysisAt = this.enabled ? Date.now() + env.aiIntervalSec * 1000 : null;
    this.onChange();
  }

  /** «Закрыть позицию» for one account; the strategy is freed once nobody holds the position. */
  closePositionFor(accountId: string, currentPrice: number, currentTime: number) {
    return this.enqueue(async () => {
      const pos = this.position;
      const signalId = this.openSignalId;
      if (!pos || !signalId) return null;
      const pnlPoints = (pos.direction === 'BUY' ? 1 : -1) * (currentPrice - pos.entryPrice) - env.aiSpreadPoints;
      if (!(await closeTradeManually(signalId, accountId, currentPrice, currentTime, pnlPoints))) return null;
      if ((await countOpenTradesForSignal(signalId)) === 0) {
        this.afterClose(pos, signalId, currentPrice, pnlPoints, 'closed manually');
        this.releasePosition();
      }
      return { exitPrice: currentPrice, exitTime: currentTime, pnlPoints };
    });
  }

  /** Reasons not to trade right now. Checked before asking the model, so a blocked period costs no tokens. */
  private async checkGuard(now: number): Promise<{ reason: string; until: number | null } | null> {
    const news = newsBlackout(now);
    if (news) {
      const m = news.minutesFromEvent;
      return { reason: `Новости: ${news.event.title} (${m < 0 ? `через ${-m} мин` : `${m} мин назад`}) — вход запрещён`, until: news.event.time + 15 * 60_000 };
    }
    const verdict = noTradeReason(now);
    if (verdict) return { reason: verdict, until: null };
    try {
      const rows = await getAllClosedTrades(this.config.symbol, undefined, this.config.strategy);
      const seen = new Set<string>();
      const trades = rows.filter((t) => !seen.has(t.signalId) && seen.add(t.signalId) && t.exitTime !== null).sort((a, b) => (a.exitTime ?? 0) - (b.exitTime ?? 0));
      const dayStart = Math.floor(now / 86_400_000) * 86_400_000;
      const dayPnl = trades.filter((t) => (t.exitTime ?? 0) >= dayStart).reduce((sum, t) => sum + (t.pnlPoints ?? 0), 0);
      if (dayPnl <= DAILY_LOSS_LIMIT_POINTS) return { reason: `Дневной лимит убытка: ${dayPnl.toFixed(1)} п. — пауза до завтра (UTC)`, until: dayStart + 86_400_000 };
      let streak = 0;
      for (let i = trades.length - 1; i >= 0 && (trades[i].pnlPoints ?? 0) < 0; i--) streak++;
      const last = trades[trades.length - 1];
      if (streak >= MAX_CONSECUTIVE_LOSSES && last && now < (last.exitTime ?? 0) + LOSS_STREAK_PAUSE_MS) {
        return { reason: `${streak} убытка подряд — пауза после серии`, until: (last.exitTime ?? 0) + LOSS_STREAK_PAUSE_MS };
      }
    } catch (err) {
      console.error('[ai] Guard check failed:', err);
    }
    return null;
  }

  /** Why to ask the model now: a 5-minute candle just closed, or price is at a key level. Null = nothing new, stay quiet. */
  private analysisTrigger(now: number): { kind: 'candle' | 'level'; closedCandle: number } | null {
    const m5 = this.market.m5();
    if (m5.length < 3) return null;
    const closedCandle = m5[m5.length - 2].time; // the last candle is still forming
    if (closedCandle > this.lastAnalyzedCandle) return { kind: 'candle', closedCandle };
    const price = this.price?.value;
    if (price === undefined) return null;
    const context = computeContext({ price, now, m5, h1: this.market.h1(), daily: this.market.daily() });
    const keyLevels = [...context.levels, ...context.roundLevels.filter((l) => l.name === 'Round $50')];
    for (const level of keyLevels) {
      const key = level.price.toFixed(1);
      if (Math.abs(price - level.price) <= LEVEL_TOUCH_POINTS && now - (this.levelCooldown.get(key) ?? 0) > LEVEL_COOLDOWN_MS) {
        this.levelCooldown.set(key, now);
        return { kind: 'level', closedCandle };
      }
    }
    return null;
  }

  private async analyzeIfDue() {
    if (!this.enabled || this.analyzing || this.position) return;
    // Market shut (weekend, break): no requests, no entries. When it reopens the AI looks at it again by itself.
    const market = marketState(Date.now(), this.price?.time ?? null);
    if (!market.open) {
      if (this.closedSince === null) {
        this.closedSince = Date.now();
        console.log(`[ai] Market closed (${market.reason}) — paused`);
        this.onChange();
      }
      return;
    }
    if (this.closedSince !== null) {
      const closedFor = Date.now() - this.closedSince;
      this.closedSince = null;
      this.lastError = null;
      if (closedFor >= REOPEN_AFTER_CLOSED_MS) {
        this.forceAnalysis = true;
        this.reopenedAt = Date.now();
        this.nextAnalysisAt = Date.now();
      }
      console.log(`[ai] Market open again after ${Math.round(closedFor / 60_000)} min${this.forceAnalysis ? ' — analysing now' : ''}`);
      this.onChange();
    }
    if (this.nextAnalysisAt !== null && Date.now() < this.nextAnalysisAt) return;
    const m5 = this.market.m5();
    const trigger = this.forceAnalysis && m5.length >= 3 ? { kind: 'candle' as const, closedCandle: Math.max(this.lastAnalyzedCandle, m5[m5.length - 2].time) } : this.analysisTrigger(Date.now());
    if (!trigger) return;
    this.forceAnalysis = false;
    const blocked = await this.checkGuard(Date.now());
    if (blocked) {
      this.guard = blocked;
      this.nextAnalysisAt = Date.now() + env.aiIntervalSec * 1000;
      this.onChange();
      return;
    }
    this.guard = null;
    this.lastAnalyzedCandle = trigger.closedCandle;
    this.analyzing = true;
    this.onChange();
    try {
      await this.analyze();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error('[ai] Analysis failed:', this.lastError);
    } finally {
      this.analyzing = false;
      this.nextAnalysisAt = this.enabled ? Date.now() + env.aiIntervalSec * 1000 : null;
      this.onChange();
    }
  }

  /** The model's own recent answers and closed trades (from Postgres), so it can stay consistent and learn from outcomes. */
  private async buildMemory(): Promise<string> {
    const sections: string[] = [];
    // Read from Postgres (the source of truth); fall back to what is in memory if the read fails.
    const answers = (await listAiAnalyses(MEMORY_ANALYSES + 6).catch(() => this.history.slice(0, MEMORY_ANALYSES + 6))).filter((a) => a.decision !== 'NOTE').slice(0, MEMORY_ANALYSES);
    if (answers.length > 0) {
      sections.push(
        `Your previous answers (newest first):\n${answers
          .map((a) => `${new Date(a.time).toISOString().slice(5, 16)} ${a.decision}${a.rejected ? ` (not traded: ${a.rejected})` : ''} — ${a.analysis.replace(/\s+/g, ' ').slice(0, 180)}`)
          .join('\n')}`,
      );
    }
    const answered = this.history.filter((a) => a.decision !== 'NOTE');
    if (answered.length >= 5) {
      const buys = answered.filter((a) => a.decision === 'BUY').length;
      const sells = answered.filter((a) => a.decision === 'SELL').length;
      sections.push(
        `Direction of your last ${answered.length} answers: ${buys} BUY, ${sells} SELL, ${answered.length - buys - sells} SKIP.${
          sells === 0 && buys >= 5 ? ' You have not taken a single SELL. That is a habit, not a market view: give the short side an honest look (resistance, lower highs, rejection at the top of the range, exhaustion) before choosing BUY again.' : ''
        }`,
      );
    }
    const lessons = await listAiLessons(AI_SCALP, 3).catch(() => []);
    if (lessons.length > 0) sections.push(`Lessons you wrote after your closed trades (newest first):\n${lessons.map((l) => `- ${l.replace(/\s+/g, ' ').slice(0, 260)}`).join('\n')}`);
    const stats = (await aiSetupStats(AI_SCALP).catch(() => [])).filter((x) => x.trades >= 2);
    if (stats.length > 0) {
      sections.push(
        `Your results by setup (closed trades, net of spread) — lean on what works, avoid what loses:\n${stats
          .map((x) => `${x.setup}: ${x.trades} trades, ${Math.round((x.wins / x.trades) * 100)}% wins, average ${x.avgPnl >= 0 ? '+' : ''}${x.avgPnl.toFixed(2)} pts`)
          .join('\n')}`,
      );
    }
    try {
      const rows = await getAllClosedTrades(this.config.symbol, undefined, this.config.strategy);
      const seen = new Set<string>();
      const trades = rows.filter((t) => !seen.has(t.signalId) && seen.add(t.signalId)).slice(-MEMORY_TRADES).reverse();
      if (trades.length > 0) {
        sections.push(
          `Your recent closed trades (newest first):\n${trades
            .map((t) => `${new Date(t.confirmationTime).toISOString().slice(5, 16)} ${t.direction} entry ${t.entryPrice.toFixed(2)} exit ${t.exitPrice?.toFixed(2) ?? '?'} → ${(t.pnlPoints ?? 0) >= 0 ? '+' : ''}${(t.pnlPoints ?? 0).toFixed(2)} pts (${t.result ?? t.status})`)
            .join('\n')}`,
        );
      }
    } catch (err) {
      console.error('[ai] Failed to load trade memory:', err);
    }
    return sections.join('\n\n');
  }

  private async buildPrompt(price: number): Promise<string> {
    const memory = await this.buildMemory();
    const m5 = this.market.m5();
    const h1 = this.market.h1();
    const closes5 = m5.map((c) => c.close);
    const closes1 = h1.map((c) => c.close);
    const recent = m5.slice(-48);
    const day = m5.slice(-288);
    const indicators = {
      price: round(price),
      m5: { ema20: round(ema(closes5, 20)), ema50: round(ema(closes5, 50)), rsi14: round(rsi(closes5), 1), atr14: round(atr(m5)) },
      h1: { ema20: round(ema(closes1, 20)), ema50: round(ema(closes1, 50)), rsi14: round(rsi(closes1), 1), atr14: round(atr(h1)) },
      last24hHigh: day.length ? round(Math.max(...day.map((c) => c.high))) : null,
      last24hLow: day.length ? round(Math.min(...day.map((c) => c.low))) : null,
      /** Where price sits inside the last 24h range: near 100 = top (shorts get interesting), near 0 = bottom (longs). */
      positionIn24hRangePct: day.length && Math.max(...day.map((c) => c.high)) > Math.min(...day.map((c) => c.low)) ? Math.round(((price - Math.min(...day.map((c) => c.low))) / (Math.max(...day.map((c) => c.high)) - Math.min(...day.map((c) => c.low)))) * 100) : null,
    };
    const now = Date.now();
    const context = computeContext({ price, now, m5, h1, daily: this.market.daily() });
    return [
      ...(memory ? [memory] : []),
      `Now (UTC): ${new Date(now).toISOString()}`,
      formatContext(context),
      formatEvents(now),
      formatBriefing(now),
      ...this.reopenNote(m5, now),
      `Indicators: ${JSON.stringify(indicators)}`,
      `Last 24 hourly candles:\n${h1.slice(-24).map(fmt).join('\n')}`,
      `Last ${recent.length} five-minute candles (the last one is still forming):\n${recent.map(fmt).join('\n')}`,
    ].join('\n\n');
  }

  /** After a weekend or break the model is told about the gap, since the first candles are thin and the spread is wide. */
  private reopenNote(m5: Candle[], now: number): string[] {
    if (this.reopenedAt === null || now - this.reopenedAt > 60 * 60_000) return [];
    for (let i = m5.length - 1; i > 0; i--) {
      if (m5[i].time - m5[i - 1].time > 30 * 60_000) {
        const before = m5[i - 1].close;
        return [`The market has just reopened after a break (${new Date(m5[i - 1].time).toISOString().slice(0, 16)} → ${new Date(m5[i].time).toISOString().slice(0, 16)} UTC). The last price before it was ${before.toFixed(2)}, now ${m5[i].open.toFixed(2)} (gap ${(m5[i].open - before).toFixed(2)} points). The first candles after a gap are thin and the spread is wide: judge whether the gap is being filled or extended before you trade, and use the new levels.`];
      }
    }
    return [`The market has just reopened after a break. The first candles are thin and the spread is wide: look at the whole picture again before you trade.`];
  }

  /** Keeps the answer in memory right away and in Postgres (a failed write is logged, never blocks trading). */
  private async record(entry: Omit<AiAnalysis, 'id' | 'time'>) {
    let saved: AiAnalysis;
    try {
      saved = await saveAiAnalysis({ ...entry, symbol: this.config.symbol, model: getAiConfig().model, price: this.price?.value ?? null });
    } catch (err) {
      console.error('[ai] Failed to save the analysis:', err);
      saved = { ...entry, id: `mem-${Date.now()}`, time: Date.now() };
    }
    this.history = [saved, ...this.history].slice(0, HISTORY_LIMIT);
  }

  private async analyze() {
    const snapshot = this.price;
    if (!snapshot || Date.now() - snapshot.time > MAX_PRICE_AGE_MS) {
      this.lastError = 'Нет свежей цены (рынок закрыт?) — анализ пропущен';
      return;
    }
    if (this.market.m5().length < 60) {
      this.lastError = 'Недостаточно свечей для анализа';
      return;
    }

    const reply = await askClaude(SYSTEM_PROMPT, await this.buildPrompt(snapshot.value));
    this.lastError = null;
    this.addUsage(reply.usage, reply.rateLimit);

    const parsed = parseReply(reply.text);
    const decision = parsed?.decision === 'BUY' || parsed?.decision === 'SELL' ? parsed.decision : 'SKIP';
    const buyScore = asNumber(parsed?.buyScore);
    const sellScore = asNumber(parsed?.sellScore);
    const clampScore = (v: number) => Math.min(5, Math.max(1, Math.round(v)));
    const scores = buyScore !== null && sellScore !== null ? `\n[BUY ${clampScore(buyScore)}/5 · SELL ${clampScore(sellScore)}/5]` : '';
    const analysis = typeof parsed?.analysis === 'string' ? (parsed.analysis.slice(0, 1200) + scores).trim() : parsed ? scores.trim() : 'Ответ модели не удалось разобрать';
    const setup = typeof parsed?.setup === 'string' && parsed.setup.trim() ? parsed.setup.trim().toLowerCase().slice(0, 40) : null;
    const rawConfidence = asNumber(parsed?.confidence);
    const confidence = rawConfidence === null ? null : Math.min(5, Math.max(1, Math.round(rawConfidence)));
    const base = { signalId: null as string | null, setup, confidence, analysis, inputTokens: reply.usage.inputTokens, outputTokens: reply.usage.outputTokens, costUsd: costUsd(reply.usage) };
    if (!parsed || decision === 'SKIP') {
      await this.record({ ...base, decision: 'SKIP', entry: null, stopLoss: null, takeProfit: null, rejected: parsed ? null : 'Ответ модели не удалось разобрать' });
      return;
    }

    const entry = asNumber(parsed.entry);
    const stopLoss = asNumber(parsed.stopLoss);
    const takeProfit = asNumber(parsed.takeProfit);
    const fields = { entry, stopLoss, takeProfit };
    const reject = (reason: string) => this.record({ ...base, decision, ...fields, rejected: reason });
    if (entry === null || stopLoss === null || takeProfit === null) return await reject('В ответе нет входа, стопа или цели');

    // The position is opened at the live price, so every check is against it, not against the model's `entry`.
    const live = this.price?.value ?? snapshot.value;
    const sign = decision === 'BUY' ? 1 : -1;
    const risk = sign * (live - stopLoss);
    const reward = sign * (takeProfit - live);
    if (Math.abs(entry - live) > MAX_ENTRY_DRIFT_POINTS) return await reject(`Цена ушла от входа (${entry} → ${live.toFixed(2)})`);
    if (risk <= 0 || reward <= 0) return await reject('Стоп или цель с неверной стороны от цены');
    if (risk < MIN_STOP_POINTS || risk > MAX_STOP_POINTS) return await reject(`Стоп ${risk.toFixed(2)} п. вне допустимых ${MIN_STOP_POINTS}–${MAX_STOP_POINTS}`);
    if (reward / risk < MIN_REWARD_RISK) return await reject(`Прибыль/риск ${(reward / risk).toFixed(2)} ниже ${MIN_REWARD_RISK}`);

    const opened = await this.enqueue(() => this.openPosition(decision, live, stopLoss, takeProfit));
    if (opened) this.openMeta = { setup: base.setup, confidence: base.confidence, analysis };
    await this.record({ ...base, signalId: opened, decision, ...fields, rejected: opened ? null : 'Позиция не открыта (нет супер-админов с включённой стратегией)' });
  }

  private addUsage(usage: ClaudeUsage, rateLimit: RateLimitInfo) {
    this.usage.requests += 1;
    this.usage.inputTokens += usage.inputTokens;
    this.usage.outputTokens += usage.outputTokens;
    this.usage.costUsd += costUsd(usage) ?? 0;
    this.rateLimit = rateLimit;
  }

  private async openPosition(direction: 'BUY' | 'SELL', entry: number, stopLoss: number, takeProfit: number): Promise<string | null> {
    if (this.position) return null;
    const accountIds = await listRecipientIds(this.config.strategy);
    if (accountIds.length === 0) return null;

    const now = Date.now();
    const risk = Math.abs(entry - stopLoss);
    const m5 = this.market.m5().slice(-36);
    const high = Math.max(...m5.map((c) => c.high));
    const low = Math.min(...m5.map((c) => c.low));
    // TradingSession/Trade carry the scalping range columns; for AI they hold the last 3h as context.
    const range = { rangeStart: now - 3 * 3600_000, rangeEnd: now, highDemand: high, lowDemand: low, rangePoints: high - low, upperLevel: takeProfit, lowerLevel: stopLoss };
    const session = await createTradingSession(this.config.symbol, this.config.strategy, range);
    const created = await createTradesForSignal(
      {
        userId: this.config.userId,
        symbol: this.config.symbol,
        strategy: this.config.strategy,
        timeframe: this.config.timeframe,
        sessionId: session.id,
        direction,
        ...range,
        movementStartTime: now,
        movementStartPrice: entry,
        confirmationTime: now,
        entryPrice: entry,
        stopLoss,
        // dailySpeed/breakevenStep hold the risk (1R); the target is stored as TP1.
        longTerm: { dailySpeed: risk, breakevenStep: risk, takeProfit1: takeProfit, takeProfit2: takeProfit, takeProfit3: takeProfit, stage: 0, targetsHit: 0 },
      },
      accountIds,
    );
    if (created === 0) return null;

    this.openSignalId = buildSignalId(this.config.strategy, this.config.symbol, now, direction);
    this.position = { direction, entryPrice: entry, initialStopLoss: stopLoss, stopLoss, takeProfit, risk, stage: 0, bestPrice: entry, openedAt: now };
    return this.openSignalId;
  }
}
