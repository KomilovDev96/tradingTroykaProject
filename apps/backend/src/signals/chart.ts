import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import { findInstrument } from '../instruments/catalog';
import { pairTitle, strategyTitle, type Language, type SignalTrade } from './messages';

/** The picture that goes with a channel post: candles with the entry, stop, targets and exit. Pure: no network. */
export interface ChartCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const require = createRequire(import.meta.url);
/** The server image has no system fonts, so the renderer is given its own. */
const FONTS = ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((file) => require.resolve(`dejavu-fonts-ttf/ttf/${file}`));

const W = 1200;
const H = 675;
const PLOT = { left: 30, top: 118, right: 1010, bottom: 610 };
const UP = '#3ddc97';
const DOWN = '#ff5d6c';
const BLUE = '#5b9bff';
const MUTED = '#7d8aa8';
const TEXT = '#e6ecfa';
const LABEL_HEIGHT = 30;

const WORDS = {
  uz: { buy: 'SOTIB OLIŞ', sell: 'SOTIŞ', entry: 'Kiriş', stop: 'Stop', exit: 'Çiqiş', points: 'punkt', note: 'Virtual bitim · moliyaviy maslahat emas' },
  ru: { buy: 'ПОКУПКА', sell: 'ПРОДАЖА', entry: 'Вход', stop: 'Стоп', exit: 'Выход', points: 'пт', note: 'Виртуальная сделка · не финансовый совет' },
} as const;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (x: number, y: number, value: string, size: number, color: string, extra = '') =>
  `<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${size}" fill="${color}" ${extra}>${escape(value)}</text>`;
const clock = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);

export interface ChartInput {
  candles: readonly ChartCandle[];
  symbol: string;
  timeframe: string;
  lang: Language;
  /** Null = the plain market picture of the "test" button. */
  trade: (SignalTrade & { exitTime: number | null }) | null;
}

export function chartSvg({ candles, symbol, timeframe, lang, trade }: ChartInput): string {
  const t = WORDS[lang];
  const decimals = findInstrument(symbol)?.decimals ?? 2;
  const price = (v: number) => v.toFixed(decimals);
  const closed = !!trade && trade.status !== 'OPEN';

  const targets = trade
    ? [trade.takeProfit1, trade.takeProfit2, trade.takeProfit3].filter((v, i, all): v is number => v !== null && all.indexOf(v) === i)
    : [];
  const levels = trade
    ? [
        ...targets.map((v, i) => ({ value: v, color: UP, name: `TP${i + 1}`, dash: '8 6' })),
        { value: trade.entryPrice, color: BLUE, name: t.entry, dash: '' },
        { value: trade.stopLoss, color: DOWN, name: t.stop, dash: '' },
      ]
    : [];

  const values = [...candles.flatMap((c) => [c.high, c.low]), ...levels.map((l) => l.value), ...(trade?.exitPrice != null ? [trade.exitPrice] : [])];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min || 1) * 0.07;
  const y = (v: number) => PLOT.bottom - ((v - (min - pad)) / (max - min + 2 * pad)) * (PLOT.bottom - PLOT.top);
  const step = (PLOT.right - PLOT.left) / (candles.length + 3);
  const x = (i: number) => PLOT.left + step * (i + 0.5);
  /** The candle that was running at a moment. */
  const indexAt = (time: number) => {
    for (let i = candles.length - 1; i >= 0; i--) if (candles[i]!.time <= time) return i;
    return 0;
  };

  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`, `<rect width="${W}" height="${H}" fill="#0a1022"/>`];

  // Header: pair, strategy, direction or result.
  out.push(text(30, 58, pairTitle(symbol), 38, TEXT, 'font-weight="bold"'));
  out.push(text(30, 92, [trade ? strategyTitle(trade.strategy, lang) : null, timeframe.toUpperCase(), clock(trade?.confirmationTime ?? candles[candles.length - 1]!.time)].filter(Boolean).join('  ·  '), 19, MUTED));
  if (trade) {
    const points = (trade.pnlPoints ?? 0) / (findInstrument(symbol)?.pointSize ?? 1);
    const color = closed ? (points > 0 ? UP : points < 0 ? DOWN : MUTED) : trade.direction === 'BUY' ? UP : DOWN;
    const word = trade.direction === 'BUY' ? t.buy : t.sell;
    const badge = closed ? `${word}  ${points > 0 ? '+' : ''}${points.toFixed(2)} ${t.points}` : word;
    const width = Math.round(badge.length * 19 + 50);
    out.push(`<rect x="${W - 30 - width}" y="30" width="${width}" height="58" rx="14" fill="${color}"/>`);
    out.push(text(W - 30 - width / 2, 69, badge, 26, '#07101f', 'font-weight="bold" text-anchor="middle"'));
  }

  for (let i = 0; i <= 5; i++) {
    const gy = PLOT.top + ((PLOT.bottom - PLOT.top) / 5) * i;
    out.push(`<line x1="${PLOT.left}" x2="${PLOT.right}" y1="${gy}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.06"/>`);
  }

  // The risk (to the stop) and reward (to the last target) areas from the entry candle on.
  if (trade && targets.length > 0) {
    const from = x(indexAt(trade.confirmationTime));
    const zone = (a: number, b: number, color: string) =>
      `<rect x="${from}" y="${Math.min(y(a), y(b))}" width="${PLOT.right - from}" height="${Math.abs(y(a) - y(b))}" fill="${color}" fill-opacity="0.1"/>`;
    out.push(zone(trade.entryPrice, trade.stopLoss, DOWN), zone(trade.entryPrice, targets[targets.length - 1]!, UP));
  }

  candles.forEach((c, i) => {
    const color = c.close >= c.open ? UP : DOWN;
    const width = Math.max(2, step * 0.66);
    out.push(`<line x1="${x(i)}" x2="${x(i)}" y1="${y(c.high)}" y2="${y(c.low)}" stroke="${color}" stroke-width="1.5"/>`);
    out.push(`<rect x="${x(i) - width / 2}" y="${y(Math.max(c.open, c.close))}" width="${width}" height="${Math.max(1.5, Math.abs(y(c.open) - y(c.close)))}" fill="${color}"/>`);
  });

  // Level lines, with their tags on the right pushed apart so close prices stay readable.
  const tags = levels.map((l) => ({ ...l, at: y(l.value) })).sort((a, b) => a.at - b.at);
  for (let i = 1; i < tags.length; i++) tags[i]!.at = Math.max(tags[i]!.at, tags[i - 1]!.at + LABEL_HEIGHT);
  for (const l of tags) {
    out.push(`<line x1="${PLOT.left}" x2="${PLOT.right}" y1="${y(l.value)}" y2="${y(l.value)}" stroke="${l.color}" stroke-width="2" ${l.dash ? `stroke-dasharray="${l.dash}"` : ''}/>`);
    out.push(`<rect x="${PLOT.right + 6}" y="${l.at - 13}" width="${W - PLOT.right - 14}" height="26" rx="6" fill="${l.color}"/>`);
    out.push(text(PLOT.right + 14, l.at + 5, `${l.name} ${price(l.value)}`, 15, '#07101f', 'font-weight="bold"'));
  }

  if (trade) {
    const i = indexAt(trade.confirmationTime);
    const buy = trade.direction === 'BUY';
    const tip = buy ? y(candles[i]!.low) + 10 : y(candles[i]!.high) - 10;
    const base = buy ? tip + 24 : tip - 24;
    out.push(`<path d="M${x(i)} ${tip} L${x(i) - 13} ${base} L${x(i) + 13} ${base} Z" fill="${BLUE}" stroke="#ffffff" stroke-width="1.5"/>`);
    if (closed && trade.exitPrice !== null && trade.exitTime !== null) {
      const j = indexAt(trade.exitTime);
      out.push(`<circle cx="${x(j)}" cy="${y(trade.exitPrice)}" r="9" fill="#ffffff" stroke="${BLUE}" stroke-width="4"/>`);
      out.push(text(x(j), y(trade.exitPrice) - 18, `${t.exit} ${price(trade.exitPrice)}`, 17, TEXT, 'font-weight="bold" text-anchor="middle"'));
    }
  }

  out.push(text(30, H - 24, 'VantoraFX', 24, UP, 'font-weight="bold"'));
  if (trade) out.push(text(W - 30, H - 24, t.note, 16, MUTED, 'text-anchor="end"'));
  out.push('</svg>');
  return out.join('');
}

export function chartPng(input: ChartInput): Buffer {
  return new Resvg(chartSvg(input), { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
}
