import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import { ENTRY_STEPS } from './entrySteps';
import { pairTitle, strategyTitle, type Language, type SignalTrade } from './messages';

/** The second picture of a signal: how the strategy found this entry, in words. Pure: no network. */
const require = createRequire(import.meta.url);
const FONTS = ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((file) => require.resolve(`dejavu-fonts-ttf/ttf/${file}`));

const W = 1200;
const H = 675;
const TOP = 150;
const BOTTOM = 610;
const TITLE = { uz: 'Kirish qanday topiladi', ru: 'Почему такой вход' } as const;
const SIDE = { uz: { BUY: 'SOTIB OLIŞ', SELL: 'SOTIŞ' }, ru: { BUY: 'ПОКУПКА', SELL: 'ПРОДАЖА' } } as const;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function wrap(value: string, width: number): string[] {
  const lines = [''];
  for (const word of value.split(/\s+/)) {
    const last = lines[lines.length - 1]!;
    if (!last) lines[lines.length - 1] = word;
    else if (last.length + 1 + word.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The biggest font at which all the steps fit the picture. */
function layout(steps: readonly string[]) {
  for (let size = 26; ; size--) {
    // An average DejaVu Sans letter is about 0.6 of the font size wide.
    const blocks = steps.map((s) => wrap(s, Math.floor(1090 / (size * 0.61))));
    const line = size * 1.35;
    const height = blocks.reduce((sum, b) => sum + b.length * line + size * 0.5, 0);
    if (height <= BOTTOM - TOP || size <= 12) return { size, line, blocks };
  }
}

/** Null when the strategy has no written rules: the post then has one picture. */
export function explainPng(trade: Pick<SignalTrade, 'symbol' | 'strategy' | 'direction'>, lang: Language): Buffer | null {
  const steps = ENTRY_STEPS[trade.strategy]?.[lang];
  if (!steps) return null;
  const text = (x: number, y: number, value: string, size: number, color: string, extra = '') =>
    `<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${size}" fill="${color}" ${extra}>${escape(value)}</text>`;
  const { size, line, blocks } = layout(steps);
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" fill="#0b1020"/>`,
    text(30, 60, TITLE[lang], 38, '#e6ecfa', 'font-weight="bold"'),
    text(30, 102, `${pairTitle(trade.symbol)} · ${strategyTitle(trade.strategy, lang)} · ${SIDE[lang][trade.direction]}`, 22, '#7d8aa8'),
  ];
  let y = TOP;
  blocks.forEach((block, i) => {
    out.push(text(30, y + size, `${i + 1}.`, size, '#3ddc97', 'font-weight="bold"'));
    for (const part of block) {
      out.push(text(80, y + size, part, size, '#e6ecfa'));
      y += line;
    }
    y += size * 0.5;
  });
  out.push(text(30, H - 24, 'VantoraFX', 24, '#3ddc97', 'font-weight="bold"'), '</svg>');
  return new Resvg(out.join(''), { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
}
