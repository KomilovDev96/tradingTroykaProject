import { findInstrument } from '../instruments/catalog';
import { pairTitle, strategyTitle, type Language } from './messages';

/**
 * How far a building setup has got, read from what the strategy engines already compute (their "watch" checklists,
 * the candle runs of the troikas), and the notices that follow from it. Pure: no network, no database, no clock.
 *
 * Nothing is invented: the progress is "k of N steps" of the strategy's own rules. The levels (from 20, 30 and 50 %,
 * and "one step left") are reached by steps, and the text says the real percentage. 100 % is the entry itself.
 */
export type Stage = 'early' | 'start' | 'prepare' | 'soon';
export const STAGES: readonly Stage[] = ['early', 'start', 'prepare', 'soon'];
const RANK: Record<Stage, number> = { early: 1, start: 2, prepare: 3, soon: 4 };
export const rankOf = (stage: Stage | null) => (stage ? RANK[stage] : 0);

export interface Reading {
  /** One thing being watched: strategy, pair and, where a strategy has two, the variant (M5 / H1). */
  id: string;
  strategy: string;
  symbol: string;
  direction: 'BUY' | 'SELL' | null;
  step: number;
  total: number;
  /** The notice this step earns, null for a step that is only background (a zone merely exists, a candle just opened). */
  stage: Stage | null;
  /** A candle series (troikas): when the next candle closes, in ms. The text says how long is left. */
  nextCloseMs?: number;
  /** The price level the setup forms at, where the strategy has one: the trader can get ready there. */
  level?: number;
  /** Tells one level from another: a different key is a different setup with its own notices. */
  key?: string;
}

/** soon = one step left; prepare = 50 % or more; start = 30 %; early = 20 %. Steps before `from` are background. */
export function stageOf(step: number, total: number, from: number): Stage | null {
  if (step < from || step >= total) return null;
  if (step === total - 1) return 'soon';
  if (step / total >= 0.5) return 'prepare';
  if (step / total >= 0.3) return 'start';
  return step / total >= 0.2 ? 'early' : null;
}

/** How many steps of an ordered checklist are done from the start (a later flag does not count without the earlier ones). */
export const leading = (done: readonly boolean[]) => {
  let n = 0;
  while (n < done.length && done[n]) n++;
  return n;
};

type Json = Record<string, unknown> | undefined;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const dirOf = (v: unknown): 'BUY' | 'SELL' | null => (v === 'BUY' || v === 'SELL' ? v : null);

/** Where each checklist lives and how it is read: strategy → (total steps, first step that means anything). */
const CHECKLISTS: Record<string, { total: number; from: number }> = {
  FIBO_QM: { total: 6, from: 2 },
  FIBO_QM_H1: { total: 6, from: 2 },
  FIBO_QM_H4: { total: 6, from: 2 },
  FIBO_QM_M5: { total: 6, from: 2 },
  SNR_KVAZIMODO: { total: 6, from: 2 },
  BIAS_SNR: { total: 6, from: 2 },
  KUNLIK_BIAS: { total: 5, from: 2 },
  SR_ZONE: { total: 4, from: 2 },
  ZONA_SHAM: { total: 5, from: 2 },
  TREND_FIBO: { total: 5, from: 3 },
  BANK_SWEEP: { total: 3, from: 2 },
};
const MESSAGE_STRATEGY: Record<string, string> = {
  'update-snr': 'SNR_KVAZIMODO',
  'update-bias-snr': 'BIAS_SNR',
  'update-kunlik-bias': 'KUNLIK_BIAS',
  'update-sr-zone': 'SR_ZONE',
  'update-zona-sham': 'ZONA_SHAM',
  'update-trend-fibo': 'TREND_FIBO',
  'update-bank-sweep': 'BANK_SWEEP',
};
/** The troika families notice only the second candle: "get ready, the third decides". */
const TROIKA_TF: Record<string, number> = { M5: 5 * 60_000, H1: 60 * 60_000 };

function checklist(strategy: string, symbol: string, direction: 'BUY' | 'SELL' | null, step: number): Reading {
  const rule = CHECKLISTS[strategy]!;
  return { id: `${strategy}|${symbol}`, strategy, symbol, direction, step, total: rule.total, stage: stageOf(step, rule.total, rule.from) };
}

function troika(strategy: string, symbol: string, variant: string, direction: 'BUY' | 'SELL' | null, count: number, tfMs: number, now: number): Reading {
  return {
    id: `${strategy}|${symbol}|${variant}`, strategy, symbol, direction, step: count, total: 3,
    stage: count === 2 ? 'prepare' : null,
    nextCloseMs: (Math.floor(now / tfMs) + 1) * tfMs,
  };
}

const atr = (candles: unknown, n = 14): number | null => {
  if (!Array.isArray(candles) || candles.length < n + 1) return null;
  const tail = candles.slice(-(n + 1)) as { high: number; low: number; close: number }[];
  let sum = 0;
  for (let i = 1; i < tail.length; i++) sum += Math.max(tail[i]!.high - tail[i]!.low, Math.abs(tail[i]!.high - tail[i - 1]!.close), Math.abs(tail[i]!.low - tail[i - 1]!.close));
  return sum / n;
};

const H1_MS = 3_600_000;

/**
 * SnR Strategy: how close the price is to the fresh level both storylines point at, in 1-hour ATR. Within 4 ATR 20 %,
 * within 2 ATR 40 %, within 0.7 ATR 60 %, touched by the forming candle 80 %; its close back is the entry.
 */
function snrCourse(symbol: string, out: Record<string, unknown>, candles: unknown, now: number): Reading {
  const a = obj(out.analysis);
  const direction = dirOf(a?.direction);
  const price = num(out.currentPrice);
  const none: Reading = { id: `SNR_STRATEGY|${symbol}`, strategy: 'SNR_STRATEGY', symbol, direction, step: 0, total: 5, stage: null };
  // One position at a time, and no entry before important news: there is nothing to get ready for.
  if (!direction || price === null || !Array.isArray(candles) || candles.length === 0 || out.position || out.newsBlocked) return none;
  const hours = candles as { time: number; high: number; low: number; close: number }[];
  const last = hours[hours.length - 1]!;
  const forming = last.time + H1_MS > now ? last : null;
  const range = atr(forming ? hours.slice(0, -1) : hours);
  if (range === null || range <= 0) return none;
  const side = direction === 'BUY' ? 1 : -1;
  const reach = forming ? (direction === 'BUY' ? forming.low : forming.high) : price;
  const levels = Array.isArray(a?.fresh) ? (a.fresh as { direction: string; price: number; time: number }[]) : [];
  const nearest = levels
    .filter((l) => l.direction === direction)
    .map((l) => ({ level: l, touched: !!forming && (reach - l.price) * side <= 0, dist: (price - l.price) * side }))
    .filter((x) => x.touched || x.dist >= 0)
    .sort((x, y) => Number(y.touched) - Number(x.touched) || Math.abs(x.dist) - Math.abs(y.dist))[0];
  if (!nearest) return none;
  const step = nearest.touched ? 4 : nearest.dist <= 0.7 * range ? 3 : nearest.dist <= 2 * range ? 2 : nearest.dist <= 4 * range ? 1 : 0;
  return { ...none, step, stage: stageOf(step, 5, 1), level: nearest.level.price, key: String(nearest.level.time) };
}

/**
 * What a runner's broadcast message says about a building setup: the readings it carries, or none. Strategies
 * without honest stages (the scalping troika aside) — the AI ones, the Brat-30min grid — are left out on purpose.
 */
export function readingsOf(message: unknown, now: number): Reading[] {
  const m = obj(message);
  const type = m?.type;
  const symbol = m?.symbol;
  const out = obj(m?.output);
  if (typeof type !== 'string' || typeof symbol !== 'string' || !out) return [];

  if (type === 'update') {
    const count = Math.round((num(out.movementDuration) ?? 0) / 5);
    return [troika('TROYKA', symbol, 'M5', out.movementDirection === 'UP' ? 'BUY' : out.movementDirection === 'DOWN' ? 'SELL' : null, count, TROIKA_TF.M5!, now)];
  }
  if (type === 'update-long-term' || type === 'update-hourly-troika') {
    const strategy = type === 'update-long-term' ? 'TROYKA_H1' : 'HOURLY_TROIKA';
    const count = num(out.movementCandles) ?? 0;
    return [troika(strategy, symbol, 'H1', out.movementDirection === 'UP' ? 'BUY' : out.movementDirection === 'DOWN' ? 'SELL' : null, count, TROIKA_TF.H1!, now)];
  }
  if (type === 'update-month-mid') {
    const w = obj(out.watch);
    const count = w?.zone ? (num(w.count) ?? 0) : 0;
    return [troika('MONTH_MID', symbol, 'H1', w?.direction === 'UP' ? 'BUY' : w?.direction === 'DOWN' ? 'SELL' : null, count, TROIKA_TF.H1!, now)];
  }
  if (type === 'update-zona-troyka') {
    const a = obj(out.analysis);
    const run = obj(a?.run);
    const trend = a?.trend;
    return (['M5', 'H1'] as const).map((tf) => {
      const r = obj(run?.[tf]);
      const dir = dirOf(r?.direction);
      // The troika has to go with the 4-hour trend and start in a zone: only then does it count.
      const ok = !!dir && !!a?.zoneNow && ((trend === 'UP' && dir === 'BUY') || (trend === 'DOWN' && dir === 'SELL'));
      return troika('ZONA_TROYKA', symbol, tf, dir, ok ? (num(r?.count) ?? 0) : 0, TROIKA_TF[tf]!, now);
    });
  }
  if (type === 'update-fibo-qm') {
    const strategy = typeof m?.strategy === 'string' ? m.strategy : 'FIBO_QM';
    if (!CHECKLISTS[strategy]) return [];
    const p = obj(obj(out.analysis)?.progress);
    return [checklist(strategy, symbol, dirOf(p?.direction), Array.isArray(p?.done) ? leading(p.done as boolean[]) : 0)];
  }
  const strategy = MESSAGE_STRATEGY[type];
  if (strategy) {
    const w = obj(obj(out.analysis)?.watch);
    return [checklist(strategy, symbol, dirOf(w?.direction), Array.isArray(w?.done) ? leading(w.done as boolean[]) : 0)];
  }
  if (type === 'update-snr-strategy') return [snrCourse(symbol, out, m?.candles, now)];
  if (type === 'update-tr-fibo') {
    const a = obj(out.analysis);
    const price = num(out.currentPrice);
    const range = atr(m?.candles);
    const bear = num(a?.bearLine);
    const bull = num(a?.bullLine);
    const base = { id: `TR_FIBO|${symbol}`, strategy: 'TR_FIBO', symbol, total: 4 };
    if (price === null || range === null || range <= 0) return [{ ...base, direction: null, step: 0, stage: null }];
    // A line the price is still under (falling resistance → BUY) or over (rising support → SELL): the closer, the nearer the break.
    const picks = [bear !== null && bear > price ? { direction: 'BUY' as const, dist: bear - price } : null, bull !== null && bull < price ? { direction: 'SELL' as const, dist: price - bull } : null].filter((x) => x !== null);
    const pick = picks.sort((x, y) => x!.dist - y!.dist)[0];
    if (!pick) return [{ ...base, direction: null, step: 0, stage: null }];
    const step = pick.dist <= 0.7 * range ? 3 : pick.dist <= 2 * range ? 2 : 1;
    return [{ ...base, direction: pick.direction, step, stage: stageOf(step, 4, 2) }];
  }
  return [];
}

/* ---------- episodes: one building setup from its first notice to its end ---------- */

export interface Episode {
  id: string;
  direction: 'BUY' | 'SELL' | null;
  best: number;
  /** When the reading last stopped supporting the episode; null while it does. */
  missingSince: number | null;
  key?: string;
}

export type ProgressEvent =
  | { type: 'stage'; reading: Reading; stage: Stage; episode: string }
  /** The setup is over without a notice of its own: the caller checks whether an entry happened (then say nothing) or it fell apart (then "cancelled"). */
  | { type: 'gone'; id: string; episode: string; direction: Episode['direction'] };

/** A reading may flicker (price steps out of a zone for a moment); a setup is gone only after this long. */
export const GRACE_MS = 3 * 60_000;
/** After a setup is gone, the same strategy and pair do not start a new one at once. */
export const COOLDOWN_MS = 10 * 60_000;

export class ProgressTracker {
  private episodes = new Map<string, Episode>();
  private cooldown = new Map<string, number>();

  has(id: string) {
    return this.episodes.has(id);
  }

  /** Takes up an episode that was running before a restart. */
  seed(id: string, episode: Episode) {
    this.episodes.set(id, episode);
  }

  /** `reading` null = nothing about this id in the latest message. */
  observe(id: string, reading: Reading | null, now: number): ProgressEvent[] {
    const events: ProgressEvent[] = [];
    let ep = this.episodes.get(id);
    const rank = reading ? rankOf(reading.stage) : 0;
    // All steps done: the entry itself, the normal signal takes over.
    if (ep && reading && reading.step >= reading.total) {
      this.episodes.delete(id);
      return events;
    }
    const sameDirection = !ep || !reading || ep.direction === null || reading.direction === null || ep.direction === reading.direction;
    const otherLevel = !!ep?.key && !!reading?.key && ep.key !== reading.key;
    if (ep && reading && (!sameDirection || otherLevel) && rank > 0) {
      events.push({ type: 'gone', id, episode: ep.id, direction: ep.direction });
      this.episodes.delete(id);
      ep = undefined;
    }
    if (ep) {
      const alive = !!reading && sameDirection && !otherLevel && rank > 0;
      if (alive) {
        ep.missingSince = null;
        if (rank > ep.best) {
          ep.best = rank;
          events.push({ type: 'stage', reading: reading!, stage: reading!.stage!, episode: ep.id });
        }
      } else if (ep.missingSince === null) {
        ep.missingSince = now;
      } else if (now - ep.missingSince >= GRACE_MS) {
        events.push({ type: 'gone', id, episode: ep.id, direction: ep.direction });
        this.episodes.delete(id);
        this.cooldown.set(id, now + COOLDOWN_MS);
      }
      return events;
    }
    if (reading && rank > 0 && (this.cooldown.get(id) ?? 0) <= now) {
      const episode = `${reading.id}#${reading.direction ?? 'X'}-${now}`;
      this.episodes.set(id, { id: episode, direction: reading.direction, best: rank, missingSince: null, key: reading.key });
      events.push({ type: 'stage', reading, stage: reading.stage!, episode });
    }
    return events;
  }
}

/* ---------- texts ---------- */

const TEXT = {
  uz: {
    side: { BUY: 'sotib oliş', SELL: 'sotiş' },
    ready: (p: string) => `Tayyorgarlik: ${p} tayyor.`,
    next: (p: string) => `Endi ${p} ni kutamiz. Bu hali signal emas: kiriş faqat 100% da.`,
    soon: 'Bitta qadam qoldi, keyingisi 100% — kiriş.',
    level: (price: string) => `Kuzatiladigan daraja: ${price}`,
    steps: (k: number, n: number) => `${k}/${n} qadam`,
    troika: (min: number) => `Ketma-ket ikkita bir rangdagi şam. Uçinçi şam (taxminan ${min} daqiqadan keyin yopiladi) şu rangda bölsa — signal keladi.`,
    entry: '100% — hamma şart bajarildi, kiriş!',
    cancel: 'Kiriş bekor qilindi: şartlar buzildi, signal bölmaydi.',
  },
  ru: {
    side: { BUY: 'покупка', SELL: 'продажа' },
    ready: (p: string) => `Подготовка: готово ${p}.`,
    next: (p: string) => `Теперь ждём ${p}. Это ещё не сигнал: вход только при 100%.`,
    soon: 'Остался один шаг, дальше 100% — вход.',
    level: (price: string) => `Уровень, за которым следим: ${price}`,
    steps: (k: number, n: number) => `${k} из ${n} шагов`,
    troika: (min: number) => `Две свечи подряд одного цвета. Если третья свеча (закроется примерно через ${min} мин) будет того же цвета, придёт сигнал.`,
    entry: '100% — всё совпало, вход!',
    cancel: 'Сетап отменён: условия нарушились, сигнала не будет.',
  },
} as const;

const percentOf = (step: number, total: number) => Math.round((step / total) * 100);
/** Ten squares, yellow while preparing. */
const bar = (percent: number, colour = '🟨') => colour.repeat(Math.round(percent / 10)) + '⬜'.repeat(10 - Math.round(percent / 10));

/** The first lines of an entry post in a channel that follows the levels: the setup is complete. */
export const entryLine = (lang: Language) => `${bar(100, '🟩')}\n<b>${TEXT[lang].entry}</b>`;

/** The channel text for a notice: yellow while preparing. `reading` carries the step counts and, where there is one, the level. */
export function progressMessage(
  stage: Stage | 'cancel',
  reading: Pick<Reading, 'strategy' | 'symbol' | 'direction' | 'step' | 'total' | 'nextCloseMs' | 'level'>,
  lang: Language,
  now: number,
): string {
  const t = TEXT[lang];
  const side = reading.direction ? ` · ${t.side[reading.direction]}` : '';
  const head = `${stage === 'cancel' ? '⚪' : '🟡'} <b>${strategyTitle(reading.strategy, lang)}</b> · ${pairTitle(reading.symbol)}${side}`;
  if (stage === 'cancel') return `${head}\n\n${t.cancel}`;
  const percent = percentOf(reading.step, reading.total);
  const lines = [bar(percent), t.ready(`${percent}% (${t.steps(reading.step, reading.total)})`)];
  if (reading.level !== undefined) lines.push(t.level(reading.level.toFixed(findInstrument(reading.symbol)?.decimals ?? 2)));
  if (reading.nextCloseMs) lines.push(t.troika(Math.max(1, Math.ceil((reading.nextCloseMs - now) / 60_000))));
  else lines.push(reading.step + 1 >= reading.total ? t.soon : t.next(`${percentOf(reading.step + 1, reading.total)}%`));
  return `${head}\n\n${lines.join('\n')}`;
}
