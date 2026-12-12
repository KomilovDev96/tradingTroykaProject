/**
 * What the screens need to know about a pair to show it right: how many decimals a price has and how big one «point»
 * is. Prices and P&L are stored as raw price numbers; a point is 1 for gold ($1) and a pip for forex.
 * The catalog arrives from /api/instruments (see entities/instrument); until then gold's format is used.
 */
export interface InstrumentFormat {
  name: string;
  decimals: number;
  pointSize: number;
}

export const GOLD = 'frxXAUUSD';
const FALLBACK: InstrumentFormat = { name: 'XAU/USD', decimals: 2, pointSize: 1 };

const formats = new Map<string, InstrumentFormat>([[GOLD, FALLBACK]]);
let current = GOLD;

export function registerInstruments(list: { id: string; name: string; decimals: number; pointSize: number }[]) {
  for (const x of list) formats.set(x.id, { name: x.name, decimals: x.decimals, pointSize: x.pointSize });
}

/** The pair the screens are showing now: formatting without an explicit symbol follows it. */
export function setDisplaySymbol(symbol: string) {
  current = symbol;
}

const formatOf = (symbol?: string) => formats.get(symbol ?? current) ?? FALLBACK;

export const instrumentName = (symbol: string) => formats.get(symbol)?.name ?? symbol;
export const priceDecimals = (symbol?: string) => formatOf(symbol).decimals;
export const pointSizeOf = (symbol?: string) => formatOf(symbol).pointSize;

export const priceText = (value: number, symbol?: string) => value.toFixed(formatOf(symbol).decimals);

/** A raw price difference in points of the pair (gold: dollars, forex: pips). */
export const toPoints = (diff: number, symbol?: string) => diff / formatOf(symbol).pointSize;

/** Points with 2 decimals when a point is big (gold), 1 when it is a pip. */
export function pointsText(diff: number, symbol?: string, signed = false) {
  const f = formatOf(symbol);
  const text = (diff / f.pointSize).toFixed(f.pointSize >= 1 ? 2 : 1);
  return signed && diff > 0 ? `+${text}` : text;
}
