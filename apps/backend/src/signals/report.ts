import { inPoints, pairTitle, strategyTitle, type Language } from './messages';

/** Daily, weekly and monthly results of the signals a channel received. Pure: no network, no database. */
export type ReportKind = 'day' | 'week' | 'month';

export interface ReportTrade {
  symbol: string;
  strategy: string;
  pnlPoints: number | null;
  /** Price distance from the entry to the stop the signal was given with: what one R is worth. */
  risk?: number | null;
}

/** Tashkent has no daylight saving: local time is always UTC+5. */
const OFFSET = 5 * 3600_000;
const DAY = 86_400_000;
/** The local hour reports go out at, unless the channel chose another. */
export const REPORT_HOUR = 6;

const dayMonth = (localMs: number) => {
  const d = new Date(localMs);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** The first Monday-to-Friday day of the month starting at `monthStart`: the market is open. */
function firstWeekday(monthStart: number) {
  const weekday = new Date(monthStart).getUTCDay();
  return monthStart + (weekday === 6 ? 2 : weekday === 0 ? 1 : 0) * DAY;
}

/**
 * The last finished period before `now`, in Tashkent time: yesterday, the seven days before the last Saturday, or
 * the last calendar month. It is due from `hour` on the day after it; for a month, on the first weekday after it.
 *
 * Unless the channel has a market that never closes (`aroundClock`), no daily report goes out on Saturday or Sunday:
 * Friday's goes out on Monday, together with whatever closed over the weekend.
 */
export function lastPeriod(kind: ReportKind, now: number, hour = REPORT_HOUR, aroundClock = false) {
  const local = new Date(now + OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const end =
    kind === 'day' ? midnight : kind === 'week' ? midnight - ((local.getUTCDay() + 1) % 7) * DAY : Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  const last = new Date(end - DAY);
  const start = kind === 'day' ? end - DAY : kind === 'week' ? end - 7 * DAY : Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1);
  // Saturday, Sunday and Monday mornings all look back at Friday when the market sleeps over the weekend.
  const weekday = local.getUTCDay();
  const sinceFriday = kind === 'day' && !aroundClock ? ({ 6: 1, 0: 2, 1: 3 }[weekday] ?? 0) : 0;
  const first = sinceFriday ? midnight - sinceFriday * DAY : start;
  return {
    key: new Date(first).toISOString().slice(0, 10),
    from: first - OFFSET,
    to: end - OFFSET,
    label: kind === 'day' ? dayMonth(first) : `${dayMonth(start)} – ${dayMonth(end - DAY)}`,
    due: !(sinceFriday && weekday !== 1) && now + OFFSET >= (kind === 'month' ? firstWeekday(end) : end) + hour * 3600_000,
  };
}

const TEXT = {
  uz: { day: 'Kunlik hisobot', profit: 'Foydali', loss: 'Zararli (stop)', week: 'Haftalik hisobot', month: 'Oylik hisobot', trades: 'bitim', points: 'punkt', total: 'Jami', win: 'foydali', disclaimer: 'Virtual bitimlar. Ötgan natija kelajakni kafolatlamaydi.' },
  ru: { day: 'Итоги дня', profit: 'С прибылью', loss: 'С убытком (стопы)', week: 'Итоги недели', month: 'Итоги месяца', trades: 'сделок', points: 'пт', total: 'Всего', win: 'прибыльных', disclaimer: 'Виртуальные сделки. Прошлый результат не гарантирует будущий.' },
} as const;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;

/**
 * Strategies are ranked by the result in R (profit measured in the signal's own risk), the only unit that can be
 * added across pairs: a BTC point is not a gold point. Under each one, points per pair. The total counts trades. null = nothing was closed in the period.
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
  const inR = (x: ReportTrade) => (x.risk ? (x.pnlPoints ?? 0) / x.risk : 0);
  const ranked = [...groups]
    .map(([strategy, pairs]) => ({ strategy, pairs, score: [...pairs.values()].flat().reduce((sum, x) => sum + inR(x), 0) }))
    .sort((a, b) => b.score - a.score);
  for (const [place, { strategy, pairs, score }] of ranked.entries()) {
    lines.push('', `${['🥇', '🥈', '🥉'][place] ?? `${place + 1}.`} <b>${strategyTitle(strategy, lang)}</b> · ${signed(score)}R`);
    for (const [symbol, list] of pairs) {
      const net = inPoints(symbol, list.reduce((sum, x) => sum + (x.pnlPoints ?? 0), 0));
      lines.push(`${net > 0 ? '🟢' : net < 0 ? '🔴' : '⚪'} ${pairTitle(symbol)}: ${list.length} ${t.trades} · ✅ ${wins(list)} ❌ ${losses(list)} · <b>${signed(net)} ${t.points}</b>`);
    }
  }
  lines.push('', `✅ ${t.profit}: ${wins(trades)}`, `❌ ${t.loss}: ${losses(trades)}`);
  lines.push(`<b>${t.total}: ${trades.length} ${t.trades} · ${Math.round((wins(trades) / trades.length) * 100)}% ${t.win}</b>`, '', `<i>${t.disclaimer}</i>`);
  return lines.join('\n');
}
