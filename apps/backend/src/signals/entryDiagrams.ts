/**
 * The illustrative drawings of how each strategy finds an entry: the same geometry as the site's "how it works" tab
 * (pages/strategies/HowItWorks.tsx), with the labels in the two languages the channels speak. Pure data and geometry.
 */
export type LevelKind = 'entry' | 'stop' | 'tp' | 'moved' | 'zone' | 'fib';
export interface Level {
  y: number;
  kind: LevelKind;
  label: string;
  /** A zone has a height: it runs from `y` down to `y + band`. */
  band?: number;
  /** Where the label text goes when the default (next to the line) would collide with another label. */
  ly?: number;
}
/** Drawing coordinates: a smaller y is a higher price. A candle is bullish when its close is above its open (c < o). */
export interface DCandle {
  o: number;
  c: number;
  h?: number;
  l?: number;
  /** The signal candle: ringed and named. */
  mark?: boolean;
}
export interface DNote {
  x: number;
  y: number;
  text: string;
}
export interface DLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  /** Where the label ends (x); by default at the right end of the line. */
  lx?: number;
}
export interface Diagram {
  candles: DCandle[];
  /** Left edge of the first candle. */
  x0?: number;
  /** The move before the candles (a swing for Fibonacci), a thin dashed line. */
  swing?: string;
  /** Where price went after the entry, as an SVG polyline; its first point is the entry. */
  path: string;
  levels: Level[];
  lines?: DLine[];
  notes?: DNote[];
  /** A separate measuring candle (its wick is `h` high), not part of the price series. */
  ref?: { x: number; y: number; h: number };
}

export const CANDLE_STEP = 24;
export const wickTop = (c: DCandle) => c.h ?? Math.min(c.o, c.c) - 5;
export const wickBottom = (c: DCandle) => c.l ?? Math.max(c.o, c.c) + 5;

/** Illustrative geometry for a BUY example. Not real prices: the scale is arbitrary, but the logic of each strategy is drawn as it works. */
const DIAGRAMS_OWN: Record<string, Diagram> = {
  // Three rising 5-minute candles; the stop at the open of the first one; the trailing stop later pulls it above the entry.
  TROYKA: {
    candles: [{ o: 170, c: 152 }, { o: 152, c: 134 }, { o: 134, c: 116 }],
    path: '96,116 118,102 136,108 164,86 190,92 222,70',
    levels: [
      { y: 84, kind: 'moved', label: 'how.d.trail6' },
      { y: 100, kind: 'moved', label: 'how.d.trail4' },
      { y: 116, kind: 'entry', label: 'how.d.entry' },
      { y: 170, kind: 'stop', label: 'how.d.stop' },
    ],
    notes: [{ x: 24, y: 184, text: 'how.d.three' }, { x: 10, y: 40, text: 'how.d.tf5m' }],
  },
  TROYKA_H1: {
    candles: [{ o: 172, c: 156 }, { o: 156, c: 143 }, { o: 143, c: 130 }],
    path: '96,130 118,118 134,124 156,106 172,110 190,94 206,60 222,24',
    levels: [
      { y: 24, kind: 'tp', label: 'how.d.tp3' },
      { y: 58, kind: 'tp', label: 'how.d.tp2' },
      { y: 94, kind: 'tp', label: 'how.d.tp1' },
      { y: 106, kind: 'moved', label: 'how.d.step2' },
      { y: 118, kind: 'moved', label: 'how.d.step1' },
      { y: 130, kind: 'entry', label: 'how.d.entry' },
      { y: 176, kind: 'stop', label: 'how.d.stop' },
    ],
    notes: [{ x: 24, y: 188, text: 'how.d.three' }, { x: 10, y: 40, text: 'how.d.tf1h' }],
  },
  AI: {
    candles: [],
    path: '16,110 40,102 60,108 90,86 110,92 140,74 170,60 200,50',
    levels: [
      { y: 50, kind: 'tp', label: 'how.d.tp' },
      { y: 80, kind: 'moved', label: 'how.d.plus1r' },
      { y: 110, kind: 'entry', label: 'how.d.entry' },
      { y: 140, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  AI_LONG: {
    candles: [],
    path: '16,84 36,96 60,110 90,98 120,76 140,82 170,48 200,20',
    levels: [
      { y: 20, kind: 'tp', label: 'how.d.tp3' },
      { y: 48, kind: 'tp', label: 'how.d.tp2' },
      { y: 76, kind: 'tp', label: 'how.d.tp1' },
      { y: 110, kind: 'entry', label: 'how.d.limit' },
      { y: 150, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // Downtrend, one candle's shadow breaks the last swing high, entries on the retrace, then 1.618 / 2.618.
  FIBO_QM: {
    candles: [{ o: 110, c: 134 }, { o: 134, c: 150 }, { o: 140, c: 104 }],
    path: '96,90 118,112 140,98 158,90 190,56 222,18',
    levels: [
      { y: 18, kind: 'tp', label: 'how.d.prognoz' },
      { y: 56, kind: 'tp', label: 'how.d.garant' },
      { y: 90, kind: 'entry', label: 'how.d.level1' },
      { y: 104, kind: 'moved', label: 'how.d.oldHigh' },
      { y: 121, kind: 'moved', label: 'how.d.golden' },
      { y: 156, kind: 'stop', label: 'how.d.level0' },
    ],
  },
  // Price falls into the support zone, a hammer (long lower shadow) forms in it, the entry is its close, the stop under the zone, the target the resistance.
  SR_ZONE: {
    candles: [{ o: 84, c: 104 }, { o: 104, c: 120 }, { o: 124, c: 116, h: 113, l: 142, mark: true }],
    path: '90,116 112,104 130,110 158,84 184,90 222,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.resistance' },
      { y: 116, kind: 'entry', label: 'how.d.entry' },
      { y: 128, kind: 'zone', band: 14, label: 'how.d.support', ly: 140 },
      { y: 160, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // An uptrend: the pull-back reaches the support zone and the trend line at once, a bullish engulfing closes there, the entry is the next candle.
  ZONA_SHAM: {
    candles: [{ o: 92, c: 106 }, { o: 106, c: 118 }, { o: 122, c: 96, h: 92, l: 128, mark: true }],
    path: '90,96 112,86 130,92 160,70 190,76 222,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.resistance' },
      { y: 96, kind: 'entry', label: 'how.d.entry' },
      { y: 120, kind: 'zone', band: 16, label: 'how.d.support', ly: 134 },
      { y: 150, kind: 'stop', label: 'how.d.stop' },
    ],
    lines: [{ x1: 6, y1: 150, x2: 226, y2: 96, label: 'how.d.trend' }],
  },
  // A swing up makes a new maximum (Fibonacci 0), the pull-back reaches 0.5–0.618, a hammer closes there, the stop under it, the target Fibonacci 0.
  TREND_FIBO: {
    x0: 92,
    swing: '6,150 22,132 30,138 50,92 60,98 80,30',
    candles: [{ o: 44, c: 70 }, { o: 70, c: 94 }, { o: 104, c: 98, h: 94, l: 114, mark: true }],
    path: '158,98 176,88 192,92 208,60 224,30',
    levels: [
      { y: 30, kind: 'tp', label: 'how.d.fib0' },
      { y: 90, kind: 'zone', band: 14, label: 'how.d.golden', ly: 90 },
      { y: 98, kind: 'entry', label: 'how.d.entry', ly: 106 },
      { y: 122, kind: 'stop', label: 'how.d.stop' },
      { y: 150, kind: 'fib', label: 'how.d.fib1' },
    ],
  },
  // The day's bias is up (the shadow swept yesterday's low, price went over the equilibrium); a falling series reaches the POI, a bullish candle leaves it.
  KUNLIK_BIAS: {
    candles: [{ o: 108, c: 122 }, { o: 122, c: 136 }, { o: 144, c: 126, h: 122, l: 150, mark: true }],
    path: '90,126 110,114 128,120 160,96 190,70 222,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.prevHigh' },
      { y: 94, kind: 'moved', label: 'how.d.eq' },
      { y: 126, kind: 'entry', label: 'how.d.entry' },
      { y: 140, kind: 'zone', band: 12, label: 'how.d.poi', ly: 148 },
      { y: 166, kind: 'stop', label: 'how.d.stop' },
    ],
    notes: [{ x: 6, y: 16, text: 'how.d.biasBuy' }],
  },
  // A fresh support is swept by a shadow and price closes back over it; it returns to the middle of the order block and a bullish candle closes over it.
  SNR_KVAZIMODO: {
    candles: [{ o: 102, c: 114 }, { o: 122, c: 112, h: 108, l: 150 }, { o: 110, c: 116, h: 106, l: 118 }, { o: 114, c: 92, h: 90, l: 116, mark: true }],
    path: '114,92 130,80 148,86 176,66 200,72 222,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.liquidity' },
      { y: 92, kind: 'entry', label: 'how.d.entry' },
      { y: 100, kind: 'zone', band: 16, label: 'how.d.ob', ly: 106 },
      { y: 108, kind: 'fib', label: 'how.d.ob50', ly: 118 },
      { y: 126, kind: 'moved', label: 'how.d.snrLevel', ly: 130 },
      { y: 160, kind: 'stop', label: 'how.d.stop' },
    ],
    notes: [{ x: 56, y: 156, text: 'how.d.sweep' }],
  },
  BIAS_SNR: {
    x0: 44,
    ref: { x: 12, y: 96, h: 47 },
    candles: [{ o: 102, c: 114 }, { o: 122, c: 112, h: 108, l: 150 }, { o: 110, c: 116, h: 106, l: 118 }, { o: 114, c: 92, h: 90, l: 116, mark: true }],
    path: '134,92 148,80 164,86 188,66 206,72 224,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.liquidity' },
      { y: 92, kind: 'entry', label: 'how.d.entry' },
      { y: 100, kind: 'zone', band: 16, label: 'how.d.ob', ly: 106 },
      { y: 108, kind: 'fib', label: 'how.d.ob50', ly: 118 },
      { y: 126, kind: 'moved', label: 'how.d.snrLevel', ly: 130 },
      { y: 143, kind: 'fib', label: 'how.d.prevLow' },
      { y: 160, kind: 'stop', label: 'how.d.stop' },
    ],
    notes: [{ x: 76, y: 156, text: 'how.d.sweep' }, { x: 6, y: 86, text: 'how.d.yesterday' }, { x: 6, y: 16, text: 'how.d.biasBuy' }],
  },
  // Three bullish hourly candles at the zones /2 and /4; the stop under the first candle; at +10 the stop goes to the entry; the target is the upper demand level.
  MONTH_MID: {
    candles: [{ o: 152, c: 136 }, { o: 136, c: 120 }, { o: 120, c: 104 }],
    path: '90,104 112,92 130,98 160,70 190,76 222,30',
    levels: [
      { y: 30, kind: 'tp', label: 'how.d.demandUp' },
      { y: 92, kind: 'moved', label: 'how.d.trail10', ly: 88 },
      { y: 104, kind: 'entry', label: 'how.d.entry', ly: 100 },
      { y: 114, kind: 'fib', label: 'mm.zone.QUARTER', ly: 114 },
      { y: 124, kind: 'fib', label: 'mm.zone.HALF', ly: 128 },
      { y: 157, kind: 'stop', label: 'how.d.firstCandle' },
      { y: 178, kind: 'moved', label: 'how.d.demandDown' },
    ],
    notes: [{ x: 24, y: 170, text: 'how.d.three' }],
  },
  // The low liquidity (a swing low) is swept by a long shadow, the candle closes back above it as a strong bullish candle; stop 1.5 ATR, targets 1:1, 1:2, 1:3.
  BANK_SWEEP: {
    candles: [{ o: 126, c: 136, h: 122, l: 140 }, { o: 130, c: 138, h: 126, l: 140 }, { o: 138, c: 120, h: 117, l: 158, mark: true }],
    path: '96,120 118,106 134,112 160,90 186,96 208,60 224,30',
    levels: [
      { y: 30, kind: 'tp', label: 'how.d.tp3' },
      { y: 60, kind: 'tp', label: 'how.d.tp2' },
      { y: 90, kind: 'tp', label: 'how.d.tp1' },
      { y: 120, kind: 'entry', label: 'how.d.entry' },
      { y: 140, kind: 'moved', label: 'how.d.swingLow', ly: 138 },
      { y: 150, kind: 'stop', label: 'how.d.stop', ly: 156 },
    ],
    notes: [{ x: 6, y: 178, text: 'how.d.sweep' }],
  },
  // A falling trend line through two lower highs; a strong candle closes above it. Stop at the swing low (Fibo 0), 0.618, targets 1.618 / 2.618 / 4.236 from the stop.
  TR_FIBO: {
    x0: 100,
    candles: [{ o: 126, c: 120, h: 118, l: 130 }, { o: 120, c: 124, h: 116, l: 128 }, { o: 124, c: 96, h: 92, l: 128, mark: true }],
    path: '158,96 176,84 190,90 208,70 224,46',
    levels: [
      { y: 22, kind: 'tp', label: 'how.d.tp3' },
      { y: 46, kind: 'tp', label: 'how.d.tp2' },
      { y: 70, kind: 'tp', label: 'how.d.tp1' },
      { y: 96, kind: 'entry', label: 'how.d.entry' },
      { y: 113, kind: 'fib', label: 'how.d.fib0618' },
      { y: 140, kind: 'stop', label: 'how.d.stop' },
    ],
    lines: [{ x1: 6, y1: 60, x2: 226, y2: 130, label: 'how.d.trend', lx: 80 }],
  },
  // Three bullish candles that start in a 4-hour support zone; the stop under the first candle, no target: the stop follows at steps 1 and 2.
  ZONA_TROYKA: {
    x0: 100,
    candles: [{ o: 146, c: 134, h: 130, l: 152 }, { o: 134, c: 122, h: 118, l: 138 }, { o: 122, c: 110, h: 106, l: 126, mark: true }],
    path: '158,108 176,98 190,102 208,84 224,62',
    levels: [
      { y: 62, kind: 'moved', label: 'how.d.step2' },
      { y: 84, kind: 'moved', label: 'how.d.step1' },
      { y: 108, kind: 'entry', label: 'how.d.entry' },
      { y: 132, kind: 'zone', band: 18, label: 'how.d.zoneH4', ly: 142 },
      { y: 162, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // The hourly Troika: the series starts after an opposite candle, the entry opens the 4th one, the stop sits 2 pips under the three.
  HOURLY_TROIKA: {
    candles: [{ o: 150, c: 164 }, { o: 164, c: 148 }, { o: 148, c: 134 }, { o: 134, c: 120 }],
    path: '120,120 138,108 150,114 168,94 184,100 196,82 208,56 222,26',
    levels: [
      { y: 26, kind: 'tp', label: 'how.d.tp3' },
      { y: 56, kind: 'tp', label: 'how.d.tp2' },
      { y: 82, kind: 'tp', label: 'how.d.tp1' },
      { y: 96, kind: 'moved', label: 'how.d.step2' },
      { y: 108, kind: 'moved', label: 'how.d.step1' },
      { y: 120, kind: 'entry', label: 'how.d.entry' },
      { y: 172, kind: 'stop', label: 'how.d.stop2pips' },
    ],
    notes: [{ x: 48, y: 186, text: 'how.d.firstOnly' }, { x: 10, y: 40, text: 'how.d.tf1h' }],
  },
  // A grid around the centre: a hammer goes through a level below the centre and closes above it; the target is the centre.
  BRAT_30: {
    candles: [{ o: 72, c: 94 }, { o: 94, c: 114 }, { o: 116, c: 108, h: 106, l: 136, mark: true }],
    path: '90,108 110,98 126,104 156,90',
    levels: [
      { y: 30, kind: 'moved', label: 'how.d.gridUpper' },
      { y: 60, kind: 'fib', label: 'how.d.gridLevel' },
      { y: 90, kind: 'tp', label: 'how.d.gridCentre' },
      { y: 122, kind: 'fib', label: 'how.d.gridLevel', ly: 124 },
      { y: 150, kind: 'moved', label: 'how.d.gridLower' },
      { y: 170, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // Exact proportions of the rules: R = High − Low of the 12:00 candle three days ago; levels at price ± R and a third of the
  // difference (2R/3) further. The price falls to the second lower level, entry at (Low1+Low2+Low3)/2.98, stop and target 40 pips each.
  TROYKA_30: {
    x0: 104,
    ref: { x: 12, y: 44, h: 51 },
    swing: '6,95 20,122 30,144 42,124 56,145 68,126 80,147 96,132',
    candles: [{ o: 158, c: 174, l: 180 }, { o: 174, c: 148 }, { o: 148, c: 118 }],
    path: '164,124 178,108 190,114 208,94 224,82',
    levels: [
      { y: 10, kind: 'moved', label: 'how.d.level2High' },
      { y: 44, kind: 'fib', label: 'how.d.level1High' },
      { y: 95, kind: 'moved', label: 'how.d.fixed0800' },
      { y: 82, kind: 'tp', label: 'how.d.tp40' },
      { y: 124, kind: 'entry', label: 'how.d.buyLevel' },
      { y: 146, kind: 'fib', label: 'how.d.level1Low' },
      { y: 166, kind: 'stop', label: 'how.d.sl40' },
      { y: 180, kind: 'moved', label: 'how.d.level2Low' },
    ],
    notes: [
      { x: 22, y: 157, text: 'how.d.low3' },
      { x: 48, y: 157, text: 'how.d.low2' },
      { x: 74, y: 157, text: 'how.d.low1' },
      { x: 28, y: 66, text: 'how.d.refName' },
      { x: 28, y: 78, text: 'how.d.refWhen' },
    ],
  },
  // SnR Strategy: two momentum candles of one colour leave a fresh level at the close of the first; the first return
  // reaches it with its shadow and closes back over it; stop behind the second candle's low, target five risks.
  SNR_STRATEGY: {
    candles: [{ o: 164, c: 178 }, { o: 182, c: 156, h: 153, l: 186 }, { o: 156, c: 104, h: 100, l: 166 }, { o: 104, c: 117, h: 101, l: 119 }, { o: 150, c: 146, h: 138, l: 162, mark: true }],
    path: '126,146 146,126 160,134 184,92 198,102 222,16',
    levels: [
      { y: 16, kind: 'tp', label: 'how.d.tp5r' },
      { y: 146, kind: 'entry', label: 'how.d.entry', ly: 140 },
      { y: 156, kind: 'zone', label: 'how.d.gapSupport', ly: 154 },
      { y: 166, kind: 'moved', label: 'how.d.gapLimitLow', ly: 168 },
      { y: 172, kind: 'stop', label: 'how.d.stop', ly: 182 },
    ],
    notes: [{ x: 10, y: 40, text: 'how.d.tf1h' }, { x: 10, y: 80, text: 'how.d.gapTwo' }],
  },
};

/** What the labels turn into in the mirrored (SELL) picture. */
const MIRROR: Record<string, string> = {
  'how.d.oldHigh': 'how.d.oldLow',
  'how.d.support': 'how.d.resistance',
  'how.d.resistance': 'how.d.support',
  'how.d.snrLevel': 'how.d.snrLevelSell',
  'how.d.biasBuy': 'how.d.biasSell',
  'how.d.prevHigh': 'how.d.prevLow',
  'how.d.firstCandle': 'how.d.firstCandleTop',
  'how.d.demandUp': 'how.d.demandDown',
  'how.d.demandDown': 'how.d.demandUp',
  'how.d.swingLow': 'how.d.swingHigh',
  'how.d.prevLow': 'how.d.prevHigh',
  'how.d.level1High': 'how.d.level1Low',
  'how.d.level2High': 'how.d.level2Low',
  'how.d.gridUpper': 'how.d.gridLower',
  'how.d.gridLower': 'how.d.gridUpper',
  'how.d.level1Low': 'how.d.level1High',
  'how.d.level2Low': 'how.d.level2High',
  'how.d.buyLevel': 'how.d.sellLevel',
  'how.d.low1': 'how.d.high1',
  'how.d.low2': 'how.d.high2',
  'how.d.low3': 'how.d.high3',
  'how.d.gapSupport': 'how.d.gapResistance',
  'how.d.gapLimitLow': 'how.d.gapLimitHigh',
};

/** The sell example is the buy one turned upside down (the colours of the candles turn with it). */
export function upsideDown(d: Diagram): Diagram {
  const ys = [
    ...d.candles.flatMap((c) => [wickTop(c), wickBottom(c)]),
    ...d.levels.flatMap((l) => [l.y, l.y + (l.band ?? 0)]),
    ...d.path.split(' ').map((p) => Number(p.split(',')[1])),
  ];
  const mid = Math.min(...ys) + Math.max(...ys);
  const flip = (y: number) => mid - y;
  const flipPoints = (points: string) =>
    points
      .split(' ')
      .map((p) => p.split(','))
      .map(([x, y]) => `${x},${flip(Number(y))}`)
      .join(' ');
  const turn = (label: string) => MIRROR[label] ?? label;
  return {
    ...d,
    candles: d.candles.map((c) => ({ ...c, o: flip(c.o), c: flip(c.c), h: flip(wickBottom(c)), l: flip(wickTop(c)) })),
    swing: d.swing ? flipPoints(d.swing) : undefined,
    path: flipPoints(d.path),
    // A label is mirrored with its line: its baseline sits 3.5 below the middle of the text, so it moves 7 down after the flip.
    levels: d.levels.map((l) => ({ ...l, y: l.band ? flip(l.y + l.band) : flip(l.y), label: turn(l.label), ly: l.ly === undefined ? undefined : flip(l.ly) + 7 })),
    ref: d.ref && { ...d.ref, y: flip(d.ref.y + d.ref.h) },
    lines: d.lines?.map((l) => ({ ...l, y1: flip(l.y1), y2: flip(l.y2), label: turn(l.label) })),
    notes: d.notes?.map((n) => ({ ...n, y: d.ref && n.text.startsWith('how.d.ref') ? flip(d.ref.y + d.ref.h) + (n.y - d.ref.y) : Math.min(186, Math.max(12, flip(n.y))), text: turn(n.text) })),
  };
}

/** The Fibo QM rules are one and the same on every timeframe: the picture names the candles it works on. */
const onFrame = (d: Diagram, text: string): Diagram => ({ ...d, notes: [{ x: 10, y: 40, text }] });

/** The Fibo QM variants on other timeframes draw the same picture as the 30-minute one. */
export const DIAGRAMS: Record<string, Diagram> = { ...DIAGRAMS_OWN, FIBO_QM: onFrame(DIAGRAMS_OWN.FIBO_QM, 'how.d.tf30m'), FIBO_QM_H1: onFrame(DIAGRAMS_OWN.FIBO_QM, 'how.d.tf1h'), FIBO_QM_H4: onFrame(DIAGRAMS_OWN.FIBO_QM, 'how.d.tf4h'), FIBO_QM_M5: onFrame(DIAGRAMS_OWN.FIBO_QM, 'how.d.tf5m') };


export const DIAGRAM_LABELS: Record<'uz' | 'ru', Record<string, string>> = {
  uz: {
    "how.d.tp5r": "Maqsad 5R",
    "how.d.gapSupport": "Yangi support",
    "how.d.gapResistance": "Yangi resistance",
    "how.d.gapLimitLow": "Gap çegarasi (LL)",
    "how.d.gapLimitHigh": "Gap çegarasi (UL)",
    "how.d.gapTwo": "Gap: 2 şam",
    "how.d.aria": "Bitim misoli sxemasi",
    "how.d.biasBuy": "Kun biasi: sotib oliş",
    "how.d.biasSell": "Kun biasi: sotiş",
    "how.d.demandDown": "Past talab darajasi",
    "how.d.demandUp": "Yuqori talab darajasi",
    "how.d.entry": "Kiriş",
    "how.d.eq": "Muvozanat (EQ)",
    "how.d.fib0": "Fibo 0 (maqsad)",
    "how.d.fib05": "Fibo 0,5",
    "how.d.fib0618": "Fibo 0,618",
    "how.d.fib1": "Fibo 1 (boşlanişi)",
    "how.d.firstCandle": "Birinçi şam pasti",
    "how.d.firstCandleTop": "Birinçi şam usti",
    "how.d.garant": "TP1 1,618",
    "how.d.golden": "0,5 – 0,618",
    "how.d.level0": "0 (stop)",
    "how.d.level1": "1-daraja (kiriş)",
    "how.d.limit": "Kiriş (limit)",
    "how.d.liquidity": "Eng yaqin likvidlik",
    "how.d.ob": "Order-blok",
    "how.d.ob50": "OB 50%",
    "how.d.oldHigh": "Çöqqi",
    "how.d.oldLow": "Tub",
    "how.d.plus1r": "+1R",
    "how.d.poi": "POI",
    "how.d.prevHigh": "Kecha: maksimum",
    "how.d.prevLow": "Kecha: minimum",
    "how.d.prognoz": "TP2 2,618",
    "how.d.resistance": "Resistance",
    "how.d.signal": "Şam-signal",
    "how.d.snrLevel": "Daraja (support)",
    "how.d.snrLevelSell": "Daraja (resistance)",
    "how.d.step1": "Qadam 1",
    "how.d.step2": "Qadam 2",
    "how.d.stop": "Stop",
    "how.d.stopMoved": "Stop surildi",
    "how.d.support": "Support",
    "how.d.sweep": "Svip: darajani teşiş",
    "how.d.swingHigh": "Yuqori likvidlik",
    "how.d.swingLow": "Pastki likvidlik",
    "how.d.three": "Ketma-ket üç şam",
    "how.d.tp": "Maqsad",
    "how.d.tp1": "Maqsad 1",
    "how.d.tp2": "Maqsad 2",
    "how.d.tp3": "Maqsad 3",
    "how.d.trail10": "+10: zararsizlik",
    "how.d.trend": "Trend liniyasi",
    "how.d.zone": "Oy zonasi",
    "how.d.zoneH4": "4 soatlik zona",
    "mm.zone.HALF": "/2 zona",
    "mm.zone.QUARTER": "/4 zona",
    "how.d.buyLevel": "BUY = Σ Low / 2.98",
    "how.d.firstOnly": "Faqat seriyaning birinçi troykasi",
    "how.d.fixed0800": "08:00 narxi",
    "how.d.gridCentre": "Markaz (maqsad)",
    "how.d.gridLevel": "Tör darajasi",
    "how.d.gridLower": "Tör pasti",
    "how.d.gridUpper": "Tör tepasi",
    "how.d.high1": "High1",
    "how.d.high2": "High2",
    "how.d.high3": "High3",
    "how.d.level1High": "1-yuqori",
    "how.d.level1Low": "1-pastki",
    "how.d.level2High": "2-yuqori",
    "how.d.level2Low": "2-pastki",
    "how.d.low1": "Low1",
    "how.d.low2": "Low2",
    "how.d.low3": "Low3",
    "how.d.refName": "3kun1soatoldin",
    "how.d.refWhen": "12:00, 3 kun oldin",
    "how.d.sellLevel": "SELL = Σ High / 3",
    "how.d.sl40": "Stop Loss −40",
    "how.d.stop2pips": "Stop (−2 pips)",
    "how.d.tp40": "Take Profit +40",
    "how.d.tf5m": "5 daqiqalik şamlar",
    "how.d.tf30m": "30 daqiqalik şamlar",
    "how.d.tf1h": "1 soatlik şamlar",
    "how.d.tf4h": "4 soatlik şamlar",
    "how.d.trail4": "+4: stop +2 ga",
    "how.d.trail6": "+6: stop +4 ga",
    "how.d.yesterday": "Kecha",
  },
  ru: {
    "how.d.tp5r": "Цель 5R",
    "how.d.gapSupport": "Свежая поддержка",
    "how.d.gapResistance": "Свежее сопротивление",
    "how.d.gapLimitLow": "Граница гэпа (LL)",
    "how.d.gapLimitHigh": "Граница гэпа (UL)",
    "how.d.gapTwo": "Гэп: 2 свечи",
    "how.d.aria": "Схема примера сделки",
    "how.d.biasBuy": "Биас дня: покупка",
    "how.d.biasSell": "Биас дня: продажа",
    "how.d.demandDown": "Нижний уровень спроса",
    "how.d.demandUp": "Верхний уровень спроса",
    "how.d.entry": "Вход",
    "how.d.eq": "Равновесие (EQ)",
    "how.d.fib0": "Фибо 0 (цель)",
    "how.d.fib05": "Фибо 0,5",
    "how.d.fib0618": "Фибо 0,618",
    "how.d.fib1": "Фибо 1 (начало)",
    "how.d.firstCandle": "Низ первой свечи",
    "how.d.firstCandleTop": "Верх первой свечи",
    "how.d.garant": "TP1 1,618",
    "how.d.golden": "0,5 – 0,618",
    "how.d.level0": "0 (стоп)",
    "how.d.level1": "Уровень 1 (вход)",
    "how.d.limit": "Вход (лимит)",
    "how.d.liquidity": "Ближайшая ликвидность",
    "how.d.ob": "Ордер-блок",
    "how.d.ob50": "OB 50%",
    "how.d.oldHigh": "Вершина",
    "how.d.oldLow": "Впадина",
    "how.d.plus1r": "+1R",
    "how.d.poi": "POI",
    "how.d.prevHigh": "Вчера: максимум",
    "how.d.prevLow": "Вчера: минимум",
    "how.d.prognoz": "TP2 2,618",
    "how.d.resistance": "Сопротивление",
    "how.d.signal": "Свеча-сигнал",
    "how.d.snrLevel": "Уровень (поддержка)",
    "how.d.snrLevelSell": "Уровень (сопротивление)",
    "how.d.step1": "Шаг 1",
    "how.d.step2": "Шаг 2",
    "how.d.stop": "Стоп",
    "how.d.stopMoved": "Стоп подтянут",
    "how.d.support": "Поддержка",
    "how.d.sweep": "Свип: прокол уровня",
    "how.d.swingHigh": "Верхняя ликвидность",
    "how.d.swingLow": "Нижняя ликвидность",
    "how.d.three": "Три свечи подряд",
    "how.d.tp": "Цель",
    "how.d.tp1": "Цель 1",
    "how.d.tp2": "Цель 2",
    "how.d.tp3": "Цель 3",
    "how.d.trail10": "+10: безубыток",
    "how.d.trend": "Линия тренда",
    "how.d.zone": "Зона месяца",
    "how.d.zoneH4": "Зона 4 часа",
    "mm.zone.HALF": "Зона /2",
    "mm.zone.QUARTER": "Зона /4",
    "how.d.buyLevel": "BUY = Σ Low / 2.98",
    "how.d.firstOnly": "Только первая тройка серии",
    "how.d.fixed0800": "Цена 08:00",
    "how.d.gridCentre": "Центр (цель)",
    "how.d.gridLevel": "Уровень сетки",
    "how.d.gridLower": "Низ сетки",
    "how.d.gridUpper": "Верх сетки",
    "how.d.high1": "High1",
    "how.d.high2": "High2",
    "how.d.high3": "High3",
    "how.d.level1High": "1-й верхний",
    "how.d.level1Low": "1-й нижний",
    "how.d.level2High": "2-й верхний",
    "how.d.level2Low": "2-й нижний",
    "how.d.low1": "Low1",
    "how.d.low2": "Low2",
    "how.d.low3": "Low3",
    "how.d.refName": "3kun1soatoldin",
    "how.d.refWhen": "12:00, 3 дня назад",
    "how.d.sellLevel": "SELL = Σ High / 3",
    "how.d.sl40": "Stop Loss −40",
    "how.d.stop2pips": "Стоп (−2 пипса)",
    "how.d.tp40": "Take Profit +40",
    "how.d.tf5m": "Свечи 5 минут",
    "how.d.tf30m": "Свечи 30 минут",
    "how.d.tf1h": "Свечи 1 час",
    "how.d.tf4h": "Свечи 4 часа",
    "how.d.trail4": "+4: стоп на +2",
    "how.d.trail6": "+6: стоп на +4",
    "how.d.yesterday": "Вчера",
  },
};
