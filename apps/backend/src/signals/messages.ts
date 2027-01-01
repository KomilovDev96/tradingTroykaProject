import { findInstrument } from '../instruments/catalog';

/** The texts of the channel posts. Pure: no network, no database. */
export type Language = 'uz' | 'ru';

export interface SignalTrade {
  symbol: string;
  strategy: string;
  direction: 'BUY' | 'SELL';
  status: 'OPEN' | 'CLOSED' | 'STOP_LOSS';
  result: 'PROFIT' | 'STOP_LOSS' | 'MANUAL_CLOSE' | null;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  targetsHit: number;
  exitPrice: number | null;
  pnlPoints: number | null;
  confirmationTime: number;
}

const TEXT = {
  uz: {
    buy: 'SOTIB OLIŞ', sell: 'SOTIŞ', entry: 'Kiriş', stop: 'Stop', time: 'Vaqt', stopMoved: 'Stop köçirildi', target: 'olindi', closed: 'Bitim yopildi', byTarget: 'teyk-profit olindi', byStop: 'stop-loss işladi',
    manual: 'qölda yopildi', result: 'Natija', exit: 'Çiqiş', points: 'punkt', disclaimer: 'Tavakkal öz qölingizda: hajmni balansingizga qarab tanlang va stopsiz savdo qilmang. Virtual bitim, moliyaviy maslahat emas.',
  },
  ru: {
    buy: 'ПОКУПКА', sell: 'ПРОДАЖА', entry: 'Вход', stop: 'Стоп', time: 'Время', stopMoved: 'Стоп перенесён', target: 'взят', closed: 'Сделка закрыта', byTarget: 'взят тейк-профит', byStop: 'сработал стоп-лосс',
    manual: 'закрыта вручную', result: 'Результат', exit: 'Выход', points: 'пт', disclaimer: 'Риск на вас: выбирайте объём по своему балансу и всегда ставьте стоп. Виртуальная сделка, не финансовый совет.',
  },
} as const;

const STRATEGY: Record<string, Record<Language, string>> = {
  TROYKA: { uz: 'Skalping 5M', ru: 'Скальпинг 5M' },
  TROYKA_H1: { uz: 'Uzoq muddat H1', ru: 'Долгосрок H1' },
  FIBO_QM: { uz: 'Fibo QM', ru: 'Fibo QM' },
  FIBO_QM_H1: { uz: 'Fibo QM H1', ru: 'Fibo QM H1' },
  FIBO_QM_H4: { uz: 'Fibo QM H4', ru: 'Fibo QM H4' },
  FIBO_QM_M5: { uz: 'Fibo QM M5', ru: 'Fibo QM M5' },
  SR_ZONE: { uz: 'Klassik zona', ru: 'Классика: зоны' },
  ZONA_SHAM: { uz: 'Zona + Sham', ru: 'Зона + Свеча' },
  TREND_FIBO: { uz: 'Trend + Fibo', ru: 'Тренд + Фибо' },
  KUNLIK_BIAS: { uz: 'Kunlik bias', ru: 'Дневной биас' },
  SNR_KVAZIMODO: { uz: 'SNR-Kvazimodo', ru: 'SNR-Квазимодо' },
  BIAS_SNR: { uz: 'Bias-SNR', ru: 'Биас + SNR' },
  MONTH_MID: { uz: "Oylik o'rta", ru: 'Месячная середина' },
  BANK_SWEEP: { uz: 'Bank manipulyatsiyasi', ru: 'Банк манипуляция' },
  TR_FIBO: { uz: 'TR Trend Fibo', ru: 'TR Trend Fibo' },
  ZONA_TROYKA: { uz: 'Zona + Troyka', ru: 'Зона + Тройка' },
  HOURLY_TROIKA: { uz: 'Soatlik troyka', ru: 'Часовая тройка' },
  BRAT_30: { uz: 'Brat-30min', ru: 'Brat-30min' },
  TROYKA_30: { uz: '30min Troyka', ru: '30мин Тройка' },
  SNR_STRATEGY: { uz: 'SnR Strategy', ru: 'SnR Strategy' },
  AI: { uz: 'AI-strategiya', ru: 'ИИ-стратегия' },
  AI_LONG: { uz: 'AI uzoq muddat', ru: 'ИИ долгосрок' },
};

export const strategyTitle = (strategy: string, lang: Language) => STRATEGY[strategy]?.[lang] ?? strategy;
export const pairTitle = (symbol: string) => findInstrument(symbol)?.name ?? symbol;
/** A price difference in the points of the pair. */
export const inPoints = (symbol: string, diff: number) => diff / (findInstrument(symbol)?.pointSize ?? 1);

const price = (trade: SignalTrade, value: number) => value.toFixed(findInstrument(trade.symbol)?.decimals ?? 2);
const header = (trade: SignalTrade, lang: Language) => `${pairTitle(trade.symbol)} · ${strategyTitle(trade.strategy, lang)}`;
const clock = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);

/** The parts of the entry post a channel can switch off. Pair, direction, strategy and entry price are always there. */
export const MESSAGE_FIELDS = ['chart', 'explain', 'stop', 'targets', 'time', 'disclaimer'] as const;

export function entryMessage(trade: SignalTrade, lang: Language, fields: readonly string[] = MESSAGE_FIELDS): string {
  const t = TEXT[lang];
  const targets = [trade.takeProfit1, trade.takeProfit2, trade.takeProfit3]
    // Fibo QM stores its second target twice.
    .filter((v, i, all): v is number => v !== null && all.indexOf(v) === i)
    .map((v, i) => `TP${i + 1}: <b>${price(trade, v)}</b>`);
  return [
    `${trade.direction === 'BUY' ? '🟢' : '🔴'} <b>${trade.direction === 'BUY' ? t.buy : t.sell}</b> · ${header(trade, lang)}`,
    '',
    `${t.entry}: <b>${price(trade, trade.entryPrice)}</b>`,
    ...(fields.includes('stop') ? [`${t.stop}: <b>${price(trade, trade.stopLoss)}</b>`] : []),
    ...(fields.includes('targets') ? targets : []),
    ...(fields.includes('time') ? [`${t.time}: ${clock(trade.confirmationTime)} (UTC+5)`] : []),
    ...(fields.includes('disclaimer') ? ['', `<i>${t.disclaimer}</i>`] : []),
  ].join('\n');
}

export function stopMessage(trade: SignalTrade, lang: Language): string {
  const t = TEXT[lang];
  return `🛡 <b>${t.stopMoved}</b>: ${price(trade, trade.stopLoss)}\n${header(trade, lang)}`;
}

export function targetMessage(trade: SignalTrade, lang: Language): string {
  const t = TEXT[lang];
  return `🎯 <b>TP${trade.targetsHit} ${t.target}</b>\n${header(trade, lang)}\n${t.stop}: ${price(trade, trade.stopLoss)}`;
}

export function closeMessage(trade: SignalTrade, lang: Language): string {
  const t = TEXT[lang];
  const points = inPoints(trade.symbol, trade.pnlPoints ?? 0);
  const reason = trade.result === 'MANUAL_CLOSE' ? t.manual : trade.status === 'STOP_LOSS' ? t.byStop : t.byTarget;
  return [
    `${points > 0 ? '✅' : points < 0 ? '❌' : '⚪'} <b>${t.closed}</b>: ${reason}`,
    header(trade, lang),
    ...(trade.exitPrice !== null ? [`${t.exit}: ${price(trade, trade.exitPrice)}`] : []),
    `${t.result}: <b>${points > 0 ? '+' : ''}${points.toFixed(2)} ${t.points}</b>`,
  ].join('\n');
}

export interface PostState {
  lastStop: number;
  lastTargets: number;
  closed: boolean;
}

/** What still has to be said about an already posted signal, and what to remember afterwards. */
export function followUps(trade: SignalTrade, post: PostState, events: readonly string[], lang: Language): { texts: string[]; next: PostState } {
  const texts: string[] = [];
  if (post.closed) return { texts, next: post };
  const open = trade.status === 'OPEN';
  if (trade.targetsHit > post.lastTargets) {
    if (events.includes('target')) texts.push(targetMessage(trade, lang));
  } else if (open && Math.abs(trade.stopLoss - post.lastStop) > 1e-9 && events.includes('stop')) {
    texts.push(stopMessage(trade, lang));
  }
  if (!open && events.includes('close')) texts.push(closeMessage(trade, lang));
  return { texts, next: { lastStop: trade.stopLoss, lastTargets: trade.targetsHit, closed: !open } };
}
