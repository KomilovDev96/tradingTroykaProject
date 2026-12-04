import { readSetting, saveAiAnalysis, writeSetting } from '../db/aiRepository';
import { eventsAround, formatEvents } from '../marketdata/calendar';
import { formatHeadlines, getHeadlines } from '../marketdata/news';
import { getAiConfig } from './aiConfig';
import { askClaude, costUsd } from './claudeClient';

/**
 * «Брифинг дня»: the model reads the latest headlines and the economic calendar and says in a few lines what the
 * news mean for gold and whether it is a day to trade. Both AI strategies read it; the scalper also obeys «no-trade».
 */
export const BRIEFING_STRATEGY = 'AI_NEWS';
const KEY = 'ai.briefing';
const REQUEST_TIMEOUT_MS = 150_000;
/** Refresh while an AI module is on: every few hours, and right after a high-impact USD release. */
export const BRIEFING_MAX_AGE_MS = 3 * 3_600_000;
/** A no-trade verdict stops being binding after this long (it would be stale). */
const NO_TRADE_BINDING_MS = 4 * 3_600_000;

export type Advice = 'normal' | 'cautious' | 'no-trade';

export interface Briefing {
  createdAt: number;
  bias: 'bullish' | 'bearish' | 'neutral';
  /** -2 strongly bearish … +2 strongly bullish for gold. */
  score: number;
  advice: Advice;
  adviceReason: string;
  summary: string;
  drivers: string[];
  headlines: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

let current: Briefing | null = null;
let refreshing = false;
let lastError: string | null = null;

const SYSTEM_PROMPT = `You are a macro analyst for spot gold (XAUUSD). From the latest headlines, the economic calendar and the market snapshot, say what the news mean for gold right now.
Gold falls when the US dollar and US real yields rise (hawkish Fed, strong data) and rises when they fall, in risk-off phases, on geopolitical stress and central-bank buying. Judge what is actually new, not what is old news; ignore irrelevant headlines.
Reply with ONE JSON object and nothing else (no text before or after):
{"bias":"bullish"|"bearish"|"neutral","score":-2..2,"advice":"normal"|"cautious"|"no-trade","adviceReason":"one short sentence in Russian","summary":"3-4 sentences in Russian: the main story for gold, what to watch next","drivers":["up to 4 short phrases in Russian"]}
advice: "no-trade" only for extreme event risk (a rate decision or a very high-impact release within the next hour or two, a fast unscheduled crisis) or a clearly broken/illiquid market; "cautious" when a high-impact event is within the next 3-4 hours or the signals conflict; otherwise "normal".`;

function parse(text: string): Record<string, unknown> | null {
  const end = text.lastIndexOf('}');
  for (let start = text.indexOf('{'); start >= 0 && start < end; start = text.indexOf('{', start + 1)) {
    try {
      const v = JSON.parse(text.slice(start, end + 1)) as unknown;
      if (v && typeof v === 'object' && 'bias' in v) return v as Record<string, unknown>;
    } catch {
      // try the next brace
    }
  }
  return null;
}

export async function loadBriefing(): Promise<void> {
  try {
    const raw = await readSetting(KEY);
    if (raw) current = JSON.parse(raw) as Briefing;
  } catch (err) {
    console.error('[briefing] Failed to load:', err);
  }
}

export const getBriefing = () => current;
export const briefingState = () => ({ briefing: current, refreshing, lastError });

export const briefingAgeMs = (now: number) => (current ? now - current.createdAt : Infinity);

/** A high-impact USD release happened after the briefing was written: it is out of date. */
export function releasedSince(now: number): boolean {
  if (!current) return false;
  return eventsAround(now, 0.5, 0).some((e) => e.impact === 'High' && e.country === 'USD' && e.time > current!.createdAt && now - e.time >= 3 * 60_000);
}

/** The reason new entries must wait, or null (only a fresh «no-trade» verdict blocks anything). */
export function noTradeReason(now: number): string | null {
  if (!current || current.advice !== 'no-trade' || now - current.createdAt > NO_TRADE_BINDING_MS) return null;
  return `Брифинг дня: не торговать — ${current.adviceReason}`;
}

/** Text for the strategy prompts. */
export function formatBriefing(now: number): string {
  if (!current) return 'News briefing: not available.';
  const ageH = ((now - current.createdAt) / 3_600_000).toFixed(1);
  return [
    `News briefing (written ${ageH}h ago): gold bias ${current.bias} (${current.score >= 0 ? '+' : ''}${current.score}), trading advice: ${current.advice}${current.adviceReason ? ` — ${current.adviceReason}` : ''}`,
    current.summary,
    current.drivers.length ? `Drivers: ${current.drivers.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** `snapshot`: a short market description (price, levels, session) from the caller. */
export async function refreshBriefing(snapshot: string, symbol: string, price: number | null): Promise<Briefing> {
  if (refreshing) throw new Error('Briefing is already being written');
  if (!getAiConfig().apiKey) throw new Error('AI API key is not set');
  refreshing = true;
  try {
    const now = Date.now();
    const user = [`Now (UTC): ${new Date(now).toISOString()}`, snapshot, formatEvents(now, 48), formatHeadlines(now, 24, 40)].join('\n\n');
    const reply = await askClaude(SYSTEM_PROMPT, user, 1200, undefined, REQUEST_TIMEOUT_MS);
    const p = parse(reply.text);
    if (!p) throw new Error(`Ответ брифинга не удалось разобрать: «${reply.text.replace(/\s+/g, ' ').slice(0, 160)}»`);
    const bias = p.bias === 'bullish' || p.bias === 'bearish' ? p.bias : 'neutral';
    const score = typeof p.score === 'number' && Number.isFinite(p.score) ? Math.max(-2, Math.min(2, Math.round(p.score))) : 0;
    const advice: Advice = p.advice === 'cautious' || p.advice === 'no-trade' ? p.advice : 'normal';
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const briefing: Briefing = {
      createdAt: now,
      bias,
      score,
      advice,
      adviceReason: text(p.adviceReason, 300),
      summary: text(p.summary, 1500),
      drivers: Array.isArray(p.drivers) ? p.drivers.filter((d): d is string => typeof d === 'string').slice(0, 4).map((d) => d.slice(0, 160)) : [],
      headlines: getHeadlines(now, 24, 40).length,
      inputTokens: reply.usage.inputTokens,
      outputTokens: reply.usage.outputTokens,
      costUsd: costUsd(reply.usage),
    };
    current = briefing;
    lastError = null;
    await writeSetting(KEY, JSON.stringify(briefing)).catch((err) => console.error('[briefing] Failed to save:', err));
    // Keeps the token/cost accounting honest (strategy AI_NEWS is not shown in the analysis lists).
    await saveAiAnalysis({
      strategy: BRIEFING_STRATEGY,
      symbol,
      model: getAiConfig().model,
      price,
      decision: 'SKIP',
      analysis: briefing.summary,
      entry: null,
      stopLoss: null,
      takeProfit: null,
      rejected: null,
      setup: 'briefing',
      confidence: null,
      signalId: null,
      inputTokens: briefing.inputTokens,
      outputTokens: briefing.outputTokens,
      costUsd: briefing.costUsd,
    }).catch((err) => console.error('[briefing] Failed to record usage:', err));
    return briefing;
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    refreshing = false;
  }
}
