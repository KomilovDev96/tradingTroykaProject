import { env } from '../env';
import { readSetting, writeSetting } from '../db/aiRepository';

/** How the key is sent: Anthropic's own `x-api-key`, or `Authorization: Bearer` (most gateways/proxies). */
export type AuthStyle = 'x-api-key' | 'bearer';

/** Wire format: Anthropic Messages (`/v1/messages`) or OpenAI-style chat (`<base>/chat`, e.g. doppitech.uz). */
export type AiProtocol = 'anthropic' | 'openai';

export interface AiConfig {
  apiKey: string | null;
  /** Without a trailing slash, e.g. https://api.anthropic.com — the Messages path is appended. */
  baseUrl: string;
  model: string;
  authStyle: AuthStyle;
  protocol: AiProtocol;
}

export const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const K = { apiKey: 'ai.apiKey', baseUrl: 'ai.baseUrl', model: 'ai.model', authStyle: 'ai.authStyle', protocol: 'ai.protocol' } as const;

let current: AiConfig = fromEnv();

function fromEnv(): AiConfig {
  return { apiKey: env.anthropicApiKey, baseUrl: DEFAULT_BASE_URL, model: env.aiModel, authStyle: 'x-api-key', protocol: 'anthropic' };
}

/** Values saved by the super admin win over the .env defaults. Call once at startup. */
export async function loadAiConfig(): Promise<void> {
  const [apiKey, baseUrl, model, authStyle, protocol] = await Promise.all([K.apiKey, K.baseUrl, K.model, K.authStyle, K.protocol].map(readSetting));
  const base = fromEnv();
  current = {
    apiKey: apiKey || base.apiKey,
    baseUrl: baseUrl || base.baseUrl,
    model: model || base.model,
    authStyle: authStyle === 'bearer' ? 'bearer' : 'x-api-key',
    protocol: protocol === 'openai' ? 'openai' : 'anthropic',
  };
}

export const getAiConfig = (): AiConfig => current;

export interface AiConfigPatch {
  /** Omitted or empty → keep the stored key. */
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  authStyle?: AuthStyle;
  protocol?: AiProtocol;
}

export function validateBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function saveAiConfig(patch: AiConfigPatch): Promise<void> {
  if (patch.apiKey) await writeSetting(K.apiKey, patch.apiKey.trim());
  if (patch.baseUrl !== undefined) await writeSetting(K.baseUrl, patch.baseUrl.trim() === '' ? '' : (validateBaseUrl(patch.baseUrl) ?? ''));
  if (patch.model !== undefined) await writeSetting(K.model, patch.model.trim());
  if (patch.authStyle) await writeSetting(K.authStyle, patch.authStyle);
  if (patch.protocol) await writeSetting(K.protocol, patch.protocol);
  await loadAiConfig();
}

export async function clearAiKey(): Promise<void> {
  await writeSetting(K.apiKey, '');
  await loadAiConfig();
}

/** The key is never sent back to the browser — only a mask like «dtk_…bXbL». */
export function maskKey(key: string | null): string | null {
  if (!key) return null;
  return key.length <= 10 ? '••••' : `${key.slice(0, 4)}…${key.slice(-4)}`;
}

export function describeAiConfig() {
  return {
    configured: Boolean(current.apiKey),
    apiKeyMask: maskKey(current.apiKey),
    baseUrl: current.baseUrl,
    model: current.model,
    authStyle: current.authStyle,
    protocol: current.protocol,
  };
}
