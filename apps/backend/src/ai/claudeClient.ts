import { getAiConfig, type AiConfig } from './aiConfig';

export interface ClaudeUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Anthropic's own rate-limit headers: the closest thing to «remaining limits» an API key can read. */
export interface RateLimitInfo {
  requestsRemaining: number | null;
  requestsLimit: number | null;
  inputTokensRemaining: number | null;
  inputTokensLimit: number | null;
  outputTokensRemaining: number | null;
  outputTokensLimit: number | null;
}

export interface ClaudeReply {
  text: string;
  usage: ClaudeUsage;
  rateLimit: RateLimitInfo;
}

const num = (value: string | null) => (value === null || value === '' || Number.isNaN(Number(value)) ? null : Number(value));

/** One Messages API call over plain fetch (no SDK dependency). Throws a short, key-free message on failure. */
/** `timeoutMs`: long answers (the long-term plans) need more than the 45 s the short scalping replies get. */
export async function askClaude(system: string, user: string, maxTokens = 700, override?: AiConfig, timeoutMs = 45_000): Promise<ClaudeReply> {
  const cfg = override ?? getAiConfig();
  if (!cfg.apiKey) throw new Error('AI API key is not set');
  if (cfg.protocol === 'openai') return askOpenAiChat(cfg, system, user, maxTokens, timeoutMs);
  const auth: Record<string, string> = cfg.authStyle === 'bearer' ? { authorization: `Bearer ${cfg.apiKey}` } : { 'x-api-key': cfg.apiKey };
  const res = await fetch(`${cfg.baseUrl}/v1/messages`, {
    method: 'POST',
    headers: { ...auth, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`Claude API ${res.status}: ${body.error?.message ?? 'request failed'}`);
  }
  const data = (await res.json()) as { content: Array<{ type: string; text?: string }>; usage?: { input_tokens?: number; output_tokens?: number } };
  const h = res.headers;
  return {
    text: data.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
    usage: { inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 },
    rateLimit: {
      requestsRemaining: num(h.get('anthropic-ratelimit-requests-remaining')),
      requestsLimit: num(h.get('anthropic-ratelimit-requests-limit')),
      inputTokensRemaining: num(h.get('anthropic-ratelimit-input-tokens-remaining')),
      inputTokensLimit: num(h.get('anthropic-ratelimit-input-tokens-limit')),
      outputTokensRemaining: num(h.get('anthropic-ratelimit-output-tokens-remaining')),
      outputTokensLimit: num(h.get('anthropic-ratelimit-output-tokens-limit')),
    },
  };
}

/** OpenAI-style chat: POST `<base>/chat` (what doppitech.uz documents; an OpenAI library with the same base also works). */
async function askOpenAiChat(cfg: AiConfig, system: string, user: string, maxTokens: number, timeoutMs: number): Promise<ClaudeReply> {
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const url = /\/chat(\/completions)?$/.test(base) ? base : `${base}/chat`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string; message?: string };
    const msg = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message);
    throw new Error(`AI API ${res.status}: ${msg ?? 'request failed'}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    usage: { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 },
    rateLimit: { requestsRemaining: null, requestsLimit: null, inputTokensRemaining: null, inputTokensLimit: null, outputTokensRemaining: null, outputTokensLimit: null },
  };
}

/** USD per million tokens (input, output) — Anthropic list prices; override with AI_PRICE_IN / AI_PRICE_OUT. */
const PRICES: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-fable-5-1': [10, 50],
};

export function modelPrice(): { inputPerMTok: number; outputPerMTok: number } | null {
  const override = [Number(process.env.AI_PRICE_IN), Number(process.env.AI_PRICE_OUT)];
  if (override.every((n) => Number.isFinite(n) && n > 0)) return { inputPerMTok: override[0], outputPerMTok: override[1] };
  const known = PRICES[getAiConfig().model];
  return known ? { inputPerMTok: known[0], outputPerMTok: known[1] } : null;
}

export function costUsd(usage: ClaudeUsage): number | null {
  const price = modelPrice();
  return price ? (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) / 1_000_000 : null;
}
