import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { useMeQuery } from '../../../entities/session/api/session';
import { useAuthorBook } from '../../../entities/author/api/authors';
import { useMarketStore } from '../../../entities/market/model/store';
import { CATALOG, type CatalogStrategy } from '../../../entities/strategy/model/catalog';
import { FIBO_QM_VARIANT_IDS, type StrategyId } from '../../../entities/strategy/model/types';
import '../../../shared/lib/time'; // registers dayjs utc/timezone plugins

export type DatePreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';
export const DATE_PRESETS: DatePreset[] = ['today', '7d', '30d', '90d', 'all'];
export const DEFAULT_PRESET: DatePreset = '30d';

const DAY_FORMAT = 'YYYY-MM-DD';
const DAYS_BACK: Partial<Record<DatePreset, number>> = { today: 0, '7d': 6, '30d': 29, '90d': 89 };

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayjs(v, DAY_FORMAT).isValid();

export interface DateRange {
  from: number;
  to: number;
}

/** Day boundaries in the app's display timezone; «all» starts at epoch. */
export function resolveFilterRange(preset: DatePreset, tz: string, custom?: { from: string; to: string }): DateRange {
  const now = dayjs().tz(tz);
  const to = now.endOf('day').valueOf();
  if (preset === 'custom' && custom) {
    return { from: dayjs.tz(custom.from, tz).startOf('day').valueOf(), to: dayjs.tz(custom.to, tz).endOf('day').valueOf() };
  }
  if (preset === 'all') return { from: 0, to };
  const back = DAYS_BACK[preset] ?? DAYS_BACK[DEFAULT_PRESET]!;
  return { from: now.subtract(back, 'day').startOf('day').valueOf(), to };
}

/**
 * Analytics filters live in the URL (`?a=author&s=A,B&p=30d` / `&p=custom&from=…&to=…`), so a link
 * reproduces the view and a reload keeps it. Defaults — all authors, all strategies, 30 days — are
 * left out of the URL.
 */
export function useAnalyticsFilters() {
  const [params, setParams] = useSearchParams();
  const timezone = useMarketStore((s) => s.timezone);
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const { authors, authorOf } = useAuthorBook();

  // Fibo QM is one card, but each timeframe has its own trades — the filter lists them all.
  const visible = useMemo(() => {
    const base = CATALOG.filter((s) => isAdmin || !s.adminOnly);
    return base.flatMap((s) => (s.id === 'FIBO_QM' ? FIBO_QM_VARIANT_IDS.map((id) => ({ ...s, id: id as StrategyId })) : [s]));
  }, [isAdmin]);
  const authorOfId = useCallback((s: CatalogStrategy) => authorOf(s.id)?.id, [authorOf]);

  // Only authors that actually have a strategy this user can see.
  const authorList = useMemo(() => authors.filter((a) => visible.some((s) => authorOfId(s) === a.id)), [authors, visible, authorOfId]);

  const rawAuthor = params.get('a');
  const author = rawAuthor && authorList.some((a) => a.id === rawAuthor) ? rawAuthor : null;

  const strategyChoices = useMemo(() => (author ? visible.filter((s) => authorOfId(s) === author) : visible), [author, visible, authorOfId]);
  const selected = useMemo(() => {
    const ids = (params.get('s') ?? '').split(',').filter(Boolean);
    return strategyChoices.filter((s) => ids.includes(s.id)).map((s) => s.id);
  }, [params, strategyChoices]);

  const rawPreset = params.get('p');
  const customFrom = params.get('from');
  const customTo = params.get('to');
  const hasCustom = rawPreset === 'custom' && isDay(customFrom) && isDay(customTo);
  const preset: DatePreset = hasCustom ? 'custom' : (DATE_PRESETS as string[]).includes(rawPreset ?? '') ? (rawPreset as DatePreset) : DEFAULT_PRESET;
  const custom = hasCustom ? { from: customFrom!, to: customTo! } : undefined;

  const range = useMemo(() => resolveFilterRange(preset, timezone, custom), [preset, timezone, custom?.from, custom?.to]);

  /** What the API gets: the chosen strategies, else the chosen author's, else undefined (= all). */
  const apiStrategies = useMemo(() => (selected.length > 0 ? selected : author ? strategyChoices.map((s) => s.id) : undefined), [selected, author, strategyChoices]);

  const update = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === '') next.delete(k);
            else next.set(k, v);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const setAuthor = useCallback((id: string | null) => update({ a: id, s: null }), [update]);
  const setStrategies = useCallback((ids: string[]) => update({ s: ids.join(',') }), [update]);
  const setPreset = useCallback((p: DatePreset) => update({ p: p === DEFAULT_PRESET ? null : p, from: null, to: null }), [update]);
  const setCustomRange = useCallback((from: string, to: string) => update({ p: 'custom', from, to }), [update]);
  const reset = useCallback(() => update({ a: null, s: null, p: null, from: null, to: null }), [update]);

  const activeCount = (author ? 1 : 0) + (selected.length > 0 ? 1 : 0) + (preset !== DEFAULT_PRESET ? 1 : 0);

  return {
    timezone,
    author,
    authors: authorList,
    strategyChoices,
    selected,
    preset,
    custom,
    range,
    apiStrategies,
    /** More than one strategy picked → the chart draws a line for each. */
    splitStrategies: selected.length > 1 ? selected : undefined,
    activeCount,
    setAuthor,
    setStrategies,
    setPreset,
    setCustomRange,
    reset,
  };
}

export type AnalyticsFilters = ReturnType<typeof useAnalyticsFilters>;
export const DAY_FMT = DAY_FORMAT;
