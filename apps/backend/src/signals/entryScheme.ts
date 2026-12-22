import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import { CANDLE_STEP, DIAGRAMS, DIAGRAM_LABELS, upsideDown, wickBottom, wickTop, type LevelKind } from './entryDiagrams';
import { pairTitle, strategyTitle, type Language, type SignalTrade } from './messages';

/** The third picture of a signal: the strategy drawn the way it works (candles, levels, where price goes). Pure: no network. */
const require = createRequire(import.meta.url);
const FONTS = ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((file) => require.resolve(`dejavu-fonts-ttf/ttf/${file}`));

const W = 1200;
const H = 675;
/** The drawing lives in a 364 x 190 box; this is how many pixels one unit is. */
const SCALE = 2.9;
const LEFT = 72;
const TOP = 112;
const UP = '#3ddc97';
const DOWN = '#ff5d6c';
const BLUE = '#5b9bff';
const GOLD = '#e0a62b';
const MUTED = '#a9b2c3';
const TITLE = { uz: 'Kiriş sxemasi', ru: 'Схема входа' } as const;
const SIDE = { uz: { BUY: 'SOTIB OLIŞ', SELL: 'SOTIŞ' }, ru: { BUY: 'ПОКУПКА', SELL: 'ПРОДАЖА' } } as const;
const NOTE = { uz: 'Sxema shartli: masştab haqiqiy emas, mantiq esa strategiyadagidek.', ru: 'Схема условная: масштаб не настоящий, логика — как у стратегии.' } as const;

const COLOR: Record<LevelKind, string> = { entry: BLUE, stop: DOWN, tp: UP, moved: MUTED, zone: MUTED, fib: GOLD };

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (x: number, y: number, value: string, size: number, color: string, extra = '') =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="DejaVu Sans" font-size="${size}" fill="${color}" ${extra}>${escape(value)}</text>`;
const px = (v: number) => (v * SCALE).toFixed(1);

/** Null when the strategy has no drawing. */
export function schemePng(trade: Pick<SignalTrade, 'symbol' | 'strategy' | 'direction'>, lang: Language): Buffer | null {
  const base = DIAGRAMS[trade.strategy];
  if (!base) return null;
  const d = trade.direction === 'SELL' ? upsideDown(base) : base;
  const label = (key: string) => DIAGRAM_LABELS[lang][key] ?? key;
  const x0 = d.x0 ?? 24;
  const fs = 10 * SCALE * 0.95;
  const points = (value: string) =>
    value
      .split(' ')
      .map((p) => p.split(',').map(Number) as [number, number])
      .map(([x, y]) => `${px(x)},${px(y)}`)
      .join(' ');
  const [startX, startY] = d.path.split(' ')[0]!.split(',').map(Number) as [number, number];

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" fill="#0b1020"/>`,
    text(30, 60, TITLE[lang], 38, '#e6ecfa', 'font-weight="bold"'),
    text(30, 102, `${pairTitle(trade.symbol)} · ${strategyTitle(trade.strategy, lang)} · ${SIDE[lang][trade.direction]}`, 22, '#7d8aa8'),
    `<g transform="translate(${LEFT} ${TOP})">`,
  ];

  for (const l of d.levels) {
    const color = COLOR[l.kind];
    if (l.band) out.push(`<rect x="${px(6)}" y="${px(l.y)}" width="${px(220)}" height="${px(l.band)}" fill="${MUTED}" fill-opacity="0.16" stroke="${MUTED}" stroke-opacity="0.5" stroke-dasharray="9 9"/>`);
    else out.push(`<line x1="${px(6)}" x2="${px(226)}" y1="${px(l.y)}" y2="${px(l.y)}" stroke="${color}" stroke-width="3.2" ${l.kind === 'entry' || l.kind === 'stop' ? '' : 'stroke-dasharray="12 9"'}/>`);
    out.push(text(232 * SCALE, (l.ly ?? l.y + 3.5) * SCALE, label(l.label), fs, color, 'font-weight="bold"'));
  }
  for (const l of d.lines ?? []) {
    out.push(`<line x1="${px(l.x1)}" y1="${px(l.y1)}" x2="${px(l.x2)}" y2="${px(l.y2)}" stroke="${MUTED}" stroke-width="3.2" stroke-dasharray="17 9"/>`);
    const lx = l.lx ?? l.x2 - 2;
    const ly = l.lx === undefined ? l.y2 + (l.y2 < l.y1 ? -6 : 12) : l.y1 + ((l.y2 - l.y1) * (l.lx - l.x1)) / (l.x2 - l.x1) - 6;
    out.push(text(lx * SCALE, ly * SCALE, label(l.label), fs, MUTED, 'font-weight="bold" text-anchor="end"'));
  }
  if (d.ref) {
    out.push(
      `<line x1="${px(d.ref.x + 6)}" x2="${px(d.ref.x + 6)}" y1="${px(d.ref.y)}" y2="${px(d.ref.y + d.ref.h)}" stroke="${GOLD}" stroke-width="4"/>`,
      `<rect x="${px(d.ref.x)}" y="${px(d.ref.y + 10)}" width="${px(12)}" height="${px(d.ref.h - 20)}" rx="5" fill="${GOLD}"/>`,
    );
  }
  if (d.swing) out.push(`<polyline points="${points(d.swing)}" fill="none" stroke="${MUTED}" stroke-width="4" stroke-dasharray="9 9" stroke-linejoin="round"/>`);
  d.candles.forEach((c, i) => {
    const x = x0 + i * CANDLE_STEP;
    const color = c.c < c.o ? UP : DOWN;
    const top = Math.min(c.o, c.c);
    out.push(
      `<line x1="${px(x + 6)}" x2="${px(x + 6)}" y1="${px(wickTop(c))}" y2="${px(wickBottom(c))}" stroke="${color}" stroke-width="4"/>`,
      `<rect x="${px(x)}" y="${px(top)}" width="${px(12)}" height="${px(Math.max(2, Math.abs(c.o - c.c)))}" rx="5" fill="${color}" fill-opacity="0.8" stroke="${color}" stroke-width="3"/>`,
    );
  });
  const ringIndex = d.candles.findIndex((c) => c.mark);
  const ring = d.candles[ringIndex];
  if (ring) {
    const rx = x0 + ringIndex * CANDLE_STEP;
    out.push(`<rect x="${px(rx - 4)}" y="${px(wickTop(ring) - 4)}" width="${px(20)}" height="${px(wickBottom(ring) - wickTop(ring) + 8)}" rx="12" fill="none" stroke="#28e6a5" stroke-width="3.4" stroke-dasharray="9 6"/>`);
    out.push(text((rx + 6) * SCALE, (wickTop(ring) - 8 < 12 ? wickBottom(ring) + 16 : wickTop(ring) - 8) * SCALE, label('how.d.signal'), 9 * SCALE * 0.95, '#28e6a5', 'font-weight="bold" text-anchor="middle"'));
  }
  for (const n of d.notes ?? []) out.push(text(n.x * SCALE, n.y * SCALE, label(n.text), 9 * SCALE * 0.95, MUTED, 'font-weight="bold"'));
  out.push(`<polyline points="${points(d.path)}" fill="none" stroke="#28e6a5" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/>`);
  out.push(`<circle cx="${px(startX)}" cy="${px(startY)}" r="${4 * SCALE}" fill="#28e6a5"/>`, '</g>');
  out.push(text(30, H - 22, NOTE[lang], 17, '#7d8aa8'), text(W - 30, 60, 'VantoraFX', 28, UP, 'font-weight="bold" text-anchor="end"'), '</svg>');
  return new Resvg(out.join(''), { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
}
