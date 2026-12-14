/**
 * Sorts headlines and calendar events for the News page: what it is about, how strong it usually is and which pairs it
 * moves. Plain keyword rules — an estimate of importance, never a forecast of direction.
 */
export type NewsCategory = 'metals' | 'rates' | 'data' | 'geo' | 'crypto' | 'currency' | 'other';
export type NewsLevel = 'high' | 'medium' | 'low';

const USD_PAIRS = ['XAU/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY'];

/** Topic → pairs. Order matters: the first pairs are shown first. */
const PAIR_RULES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\b(gold|xau|bullion)\b/i, ['XAU/USD']],
  [/\b(silver|xag)\b/i, ['XAG/USD']],
  [/\b(bitcoin|btc|crypto(currenc(y|ies))?)\b/i, ['BTC/USD']],
  [/\b(ethereum|ether|eth)\b/i, ['ETH/USD']],
  [/\b(ecb|euro|eurozone|lagarde)\b|\beur\//i, ['EUR/USD', 'EUR/JPY']],
  [/\b(boe|bank of england|sterling|gbp|uk (inflation|cpi|gdp|jobs|economy))\b|\bpound\b(?! of)/i, ['GBP/USD', 'GBP/JPY']],
  [/\b(boj|bank of japan|yen|jpy|ueda)\b/i, ['USD/JPY', 'GBP/JPY', 'EUR/JPY']],
  [/\b(aud|aussie|rba|australian?)\b/i, ['AUD/USD']],
  [/\b(nzd|kiwi dollar|rbnz|new zealand)\b/i, ['NZD/USD']],
  [/\b(cad|loonie|canada|canadian|oil|crude|opec)\b/i, ['USD/CAD']],
  [/\b(chf|swiss franc|snb)\b/i, ['USD/CHF']],
  [/\b(fed|fomc|powell|dxy|usd|treasur\w*|yields?|nfp|non-?farm)\b|(?<!\b(canadian|australian|zealand) )\bdollar\b/i, USD_PAIRS],
  [/\b(war|missiles?|airstrikes?|invasion|attacks?|iran|israel|ukraine|russia|geopolit\w*|sanctions?|safe[- ]haven)\b/i, ['XAU/USD']],
  [/\b(tariffs?|trade war)\b/i, ['XAU/USD', 'AUD/USD']],
];

const CATEGORY_RULES: ReadonlyArray<readonly [NewsCategory, RegExp]> = [
  ['crypto', /\b(bitcoin|btc|crypto\w*|ethereum|ether)\b/i],
  ['rates', /\b(fed|fomc|powell|ecb|boe|boj|rba|rbnz|snb|central banks?|interest rates?|rate (cut|hike|decision)s?|monetary policy)\b/i],
  ['data', /\b(inflation|cpi|pce|ppi|nfp|non-?farm|payrolls?|jobless|unemployment|gdp|retail sales|pmi|recession)\b/i],
  ['geo', /\b(war|missiles?|airstrikes?|invasion|attacks?|iran|israel|ukraine|russia|china|geopolit\w*|sanctions?|tariffs?|shutdown|election)\b/i],
  ['metals', /\b(gold|xau|bullion|silver)\b/i],
  ['currency', /\b(dollar|dxy|usd|euro|sterling|pound|yen|franc|loonie|aussie|forex|treasur\w*|yields?)\b/i],
];

/** Data releases are American unless the title names another economy. */
const US_DATA = /\b(cpi|pce|payrolls?|jobless)\b/i;
const OTHER_ECONOMY = /\b(canad\w+|australi\w+|new zealand|japan\w*|uk|british|euro\w*|german\w*|swiss|china|chinese|india\w*)\b/i;
/** A view, a preview or a question about the future, not an event that has happened. */
const OPINION = /\?\s*$|\b(says?|said|analysts?|predicts?|prediction|outlook|forecast|could|might|may|what to expect|expected|preview|ahead of)\b/i;

/** Releases and shocks that usually move the market at once. */
const HIGH = /\b(fomc|(rate|fed|ecb|boe|boj) decision|(cuts?|hikes?|raises?|holds?) (interest )?rates?|rate (cut|hike)s? (announced|delivered)|cpi|non-?farm|nfp|payrolls|powell (says|speech|speaks|testimony)|(declares?|declaration of) war|invasion|missile|airstrikes?|emergency|crash(es|ed)?|plunges?|plunged|soars?|soared|surges?|surged|record (high|low)|all-time (high|low)|tariffs? (announced?|imposed?))\b/i;
const MEDIUM = /\b(fed|powell|ecb|boe|boj|central bank|inflation|pce|jobs|jobless|gdp|interest rates?|yields?|dollar|war|iran|israel|ukraine|russia|china|tariffs?|sanctions?|recession|shutdown|rall(y|ies|ied)|slumps?|tumbles?|jumps?|drops?|falls?|rises?|climbs?)\b/i;

export interface NewsMeta {
  category: NewsCategory;
  level: NewsLevel;
  pairs: string[];
}

export function classifyHeadline(title: string): NewsMeta {
  const matched = PAIR_RULES.filter(([re]) => re.test(title)).flatMap(([, list]) => list);
  if (US_DATA.test(title) && !OTHER_ECONOMY.test(title)) matched.push(...USD_PAIRS);
  const pairs = [...new Set(matched)];
  const category = CATEGORY_RULES.find(([, re]) => re.test(title))?.[0] ?? 'other';
  // A loud word about something that moves none of our pairs is not strong news for this app.
  const loud = HIGH.test(title);
  const level: NewsLevel = pairs.length === 0 ? 'low' : loud && !OPINION.test(title) ? 'high' : loud || MEDIUM.test(title) ? 'medium' : 'low';
  return { category, level, pairs: pairs.slice(0, 5) };
}

const CURRENCY_PAIRS: Record<string, readonly string[]> = {
  USD: USD_PAIRS,
  EUR: ['EUR/USD', 'EUR/JPY'],
  GBP: ['GBP/USD', 'GBP/JPY'],
  JPY: ['USD/JPY', 'GBP/JPY', 'EUR/JPY'],
  AUD: ['AUD/USD'],
  NZD: ['NZD/USD'],
  CAD: ['USD/CAD'],
  CHF: ['USD/CHF'],
  CNY: ['AUD/USD', 'NZD/USD'],
  All: ['XAU/USD', 'EUR/USD', 'BTC/USD'],
};

export const eventPairs = (currency: string): string[] => [...(CURRENCY_PAIRS[currency] ?? [])];
