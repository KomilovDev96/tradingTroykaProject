import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from '../../../shared/api/httpClient';
import type { AiAnalysis } from '../../ai/api/ai';

export type PlanStatus = 'PENDING' | 'OPEN' | 'CLOSED' | 'CANCELLED' | 'EXPIRED';

export interface PlanEvent {
  time: number;
  kind: 'PLACED' | 'FILLED' | 'TP' | 'STOP_MOVED' | 'REVIEW' | 'EXIT' | 'CANCELLED' | 'NOTE';
  text: string;
}

export interface AiLongPlan {
  id: string;
  createdAt: number;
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
  postmortem: string | null;
  events: PlanEvent[];
}

export interface AiLongStatus {
  configured: boolean;
  enabled: boolean;
  analyzing: boolean;
  model: string;
  price: number | null;
  nextReviewAt: number | null;
  plan: (AiLongPlan & { pnlPoints: number | null }) | null;
  last: AiAnalysis | null;
  lastError: string | null;
  market: { open: boolean; reason: string | null; reopensAt: number | null };
  guard: { reason: string; until: number | null } | null;
  usage: { requests: number; inputTokens: number; outputTokens: number; since: number; costUsd: number; priceKnown: boolean };
}

const KEY = ['ai-long-status'] as const;

export function useAiLongStatus() {
  return useQuery({ queryKey: KEY, queryFn: () => getJson<AiLongStatus>('/api/ai-long/status'), refetchInterval: 3000 });
}

function useStatusMutation(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<AiLongStatus>(path),
    onSuccess: (status) => {
      queryClient.setQueryData(KEY, status);
      void queryClient.invalidateQueries({ predicate: (q) => ['ai-long-plans', 'ai-long-analyses'].includes(q.queryKey[0] as string) });
    },
  });
}

export function useAiLongToggle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => postJson<AiLongStatus>(enabled ? '/api/ai-long/enable' : '/api/ai-long/disable'),
    onSuccess: (status) => queryClient.setQueryData(KEY, status),
  });
}

export const useAiLongAnalyzeNow = () => useStatusMutation('/api/ai-long/analyze-now');
export const useAiLongCancelPlan = () => useStatusMutation('/api/ai-long/cancel-plan');

export function useAiLongPlans(page: number, pageSize: number) {
  return useQuery({
    queryKey: ['ai-long-plans', page, pageSize],
    queryFn: () => getJson<{ items: AiLongPlan[]; total: number }>('/api/ai-long/plans', { page, pageSize }),
    placeholderData: keepPreviousData,
    refetchInterval: 15000,
  });
}

export function useAiLongAnalyses(page: number, pageSize: number) {
  return useQuery({
    queryKey: ['ai-long-analyses', page, pageSize],
    queryFn: () => getJson<{ items: AiAnalysis[]; total: number }>('/api/ai-long/analyses', { page, pageSize }),
    placeholderData: keepPreviousData,
    refetchInterval: 15000,
  });
}
