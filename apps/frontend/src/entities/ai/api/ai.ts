import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson, sendJson } from '../../../shared/api/httpClient';

export interface AiAnalysis {
  id: string;
  signalId: string | null;
  time: number;
  /** NOTE = a written post-mortem of a closed trade, not a trading answer. */
  decision: 'BUY' | 'SELL' | 'SKIP' | 'NOTE';
  analysis: string;
  entry: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  rejected: string | null;
  setup: string | null;
  confidence: number | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface AiPosition {
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  initialStopLoss: number;
  stopLoss: number;
  takeProfit: number;
  stage: number;
  pnlPoints: number;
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
  position: AiPosition | null;
  last: AiAnalysis | null;
  history: AiAnalysis[];
  lastError: string | null;
  /** Whether the market trades now; while it is shut the AI is paused. */
  market: { open: boolean; reason: string | null; reopensAt: number | null };
  /** Why new entries are blocked right now (news, loss streak, daily loss limit). */
  guard: { reason: string; until: number | null } | null;
  usage: { requests: number; inputTokens: number; outputTokens: number; since: number; costUsd: number; priceKnown: boolean; inputPerMTok: number | null; outputPerMTok: number | null };
  rateLimit: {
    requestsRemaining: number | null;
    requestsLimit: number | null;
    inputTokensRemaining: number | null;
    inputTokensLimit: number | null;
    outputTokensRemaining: number | null;
    outputTokensLimit: number | null;
  } | null;
}

const KEY = ['ai-status'] as const;

export function useAiStatus() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<AiStatus>('/api/ai/status'), refetchInterval: 3000 });
}

export function useAiToggle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => postJson<AiStatus>(enabled ? '/api/ai/enable' : '/api/ai/disable'),
    onSuccess: (status) => queryClient.setQueryData(KEY, status),
  });
}

export function useAiClosePosition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson('/api/ai/close-position'),
    onSettled: () =>
      queryClient.invalidateQueries({ predicate: (q) => ['ai-status', 'ai-analyses', 'open-trades', 'trades', 'stats'].includes(q.queryKey[0] as string) }),
  });
}

export type AiDecisionFilter = 'ALL' | 'BUY' | 'SELL' | 'SKIP';

/** One server-side page of the stored analyses; refreshes by itself so new answers show up. */
export function useAiAnalyses(page: number, pageSize: number, decision: AiDecisionFilter) {
  return useQuery({
    queryKey: ['ai-analyses', page, pageSize, decision],
    queryFn: () =>
      getJson<{ items: AiAnalysis[]; total: number }>('/api/ai/analyses', { page, pageSize, decision: decision === 'ALL' ? undefined : decision }),
    placeholderData: keepPreviousData,
    refetchInterval: 15000,
  });
}

export interface AiPeriodStats {
  requests: number;
  buy: number;
  sell: number;
  skip: number;
  opened: number;
  rejected: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export function useAiStats(from: number, to: number, enabled: boolean) {
  return useQuery({
    queryKey: ['ai-stats', from, to],
    queryFn: () => getJson<AiPeriodStats>('/api/ai/stats', { from, to }),
    enabled,
  });
}

export interface AiConfigView {
  configured: boolean;
  /** Masked key like «dtk_…bXbL»; the full key never comes back from the server. */
  apiKeyMask: string | null;
  baseUrl: string;
  model: string;
  authStyle: 'x-api-key' | 'bearer';
  protocol: 'anthropic' | 'openai';
}

export interface AiConfigInput {
  /** Empty or omitted keeps the stored key. */
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  authStyle?: 'x-api-key' | 'bearer';
  protocol?: 'anthropic' | 'openai';
}

export interface AiTestResult {
  ok: boolean;
  ms: number;
  reply?: string;
  error?: string;
  inputTokens?: number;
  outputTokens?: number;
}

const CONFIG_KEY = ['ai-config'] as const;

export function useAiConfig() {
  return useQuery({ queryKey: CONFIG_KEY, queryFn: () => getJson<AiConfigView>('/api/ai/config') });
}

export function useSaveAiConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AiConfigInput) => sendJson<AiConfigView>('PUT', '/api/ai/config', input),
    onSuccess: (view) => {
      queryClient.setQueryData(CONFIG_KEY, view);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useDeleteAiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sendJson<AiConfigView>('DELETE', '/api/ai/config/key'),
    onSuccess: (view) => {
      queryClient.setQueryData(CONFIG_KEY, view);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useTestAi() {
  return useMutation({ mutationFn: () => postJson<AiTestResult>('/api/ai/test') });
}

export interface AiBriefing {
  createdAt: number;
  bias: 'bullish' | 'bearish' | 'neutral';
  score: number;
  advice: 'normal' | 'cautious' | 'no-trade';
  adviceReason: string;
  summary: string;
  drivers: string[];
  headlines: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface AiBriefingState {
  briefing: AiBriefing | null;
  refreshing: boolean;
  lastError: string | null;
  news: { headlines: number; lastOk: number | null; lastError: string | null };
  headlines: Array<{ title: string; source: string; time: number }>;
  events: Array<{ title: string; country: string; time: number; impact: 'High' | 'Medium' | 'Low' | 'Holiday'; forecast: string; previous: string }>;
}

const BRIEFING_KEY = ['ai-briefing'] as const;

export function useAiBriefing() {
  return useQuery({ queryKey: BRIEFING_KEY, queryFn: () => getJson<AiBriefingState>('/api/ai/briefing'), refetchInterval: 20000 });
}

export function useRefreshAiBriefing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<AiBriefingState>('/api/ai/briefing/refresh'),
    onSuccess: (state) => queryClient.setQueryData(BRIEFING_KEY, state),
  });
}
