import { inPoints, pairTitle, strategyTitle, type Language } from './messages';

/** Weekly and monthly results of the signals a channel received. Pure: no network, no database. */
export type ReportKind = 'week' | 'month';

export interface ReportTrade {
  symbol: string;
  strategy: string;
  pnlPoints: number | null;
}

/** Tashkent has no daylight saving: local time is always UTC+5. */
const OFFSET = 5 * 3600_000;
const DAY = 86_400_000;
/** Reports go out from 09:00 local time on the first day after the period. */
const SEND_HOUR = 9;

const dayMonth = (localMs: number) => {
  const d = new Date(localMs);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** The last finished calendar week (Monday to Sunday) or month before `now`, in Tashkent time. */
export function lastPeriod(kind: ReportKind, now: number) {
  const local = new Date(now + OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const end = kind === 'week' ? midnight - ((local.getUTCDay() + 6) % 7) * DAY : Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  const start = kind === 'week' ? end - 7 * DAY : Date.UTC(new Date(end - DAY).getUTCFullYear(), new Date(end - DAY).getUTCMonth(), 1);
  return {
    key: new Date(start).toISOString().slice(0, 10),
    from: start - OFFSET,
    to: end - OFFSET,
    label: `${dayMonth(start)} – ${dayMonth(end - DAY)}`,
    /** Not before 09:00 of the day the period ended. */
    due: now + OFFSET >= end + SEND_HOUR * 3600_000,
  };
}

const TEXT = {
  uz: { week: 'Haftalik hisobot', month: 'Oylik hisobot', trades: 'bitim', points: 'punkt', total: 'Jami', win: 'foydali', disclaimer: 'Virtual bitimlar. Ötgan natija kelajakni kafolatlamaydi.' },
  ru: { week: 'Итоги недели', month: 'Итоги месяца', trades: 'сделок', points: 'пт', total: 'Всего', win: 'прибыльных', disclaimer: 'Виртуальные сделки. Прошлый результат не гарантирует будущий.' },
} as const;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;

/**
 * Grouped by strategy, then by pair. Points are never added across pairs (a BTC point is not a gold point);
 * the total counts trades only. null = nothing was closed in the period.
 */
export function reportMessage(kind: ReportKind, label: string, trades: readonly ReportTrade[], lang: Language): string | null {
  if (trades.length === 0) return null;
  const t = TEXT[lang];
  const groups = new Map<string, Map<string, ReportTrade[]>>();
  for (const trade of trades) {
    const pairs = groups.get(trade.strategy) ?? new Map<string, ReportTrade[]>();
    groups.set(trade.strategy, pairs);
    pairs.set(trade.symbol, [...(pairs.get(trade.symbol) ?? []), trade]);
  }
  const wins = (list: readonly ReportTrade[]) => list.filter((x) => (x.pnlPoints ?? 0) > 0).length;
  const losses = (list: readonly ReportTrade[]) => list.filter((x) => (x.pnlPoints ?? 0) < 0).length;
  const lines = [`📊 <b>${t[kind]}</b> · ${label}`];
  for (const [strategy, pairs] of groups) {
    lines.push('', `▫️ <b>${strategyTitle(strategy, lang)}</b>`);
    for (const [symbol, list] of pairs) {
      const net = inPoints(symbol, list.reduce((sum, x) => sum + (x.pnlPoints ?? 0), 0));
      lines.push(`${net > 0 ? '🟢' : net < 0 ? '🔴' : '⚪'} ${pairTitle(symbol)}: ${list.length} ${t.trades} · ✅ ${wins(list)} ❌ ${losses(list)} · <b>${signed(net)} ${t.points}</b>`);
    }
  }
  lines.push('', `<b>${t.total}: ${trades.length} ${t.trades} · ${Math.round((wins(trades) / trades.length) * 100)}% ${t.win}</b>`, '', `<i>${t.disclaimer}</i>`);
  return lines.join('\n');
}
