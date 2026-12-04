/**
 * Market headlines from free RSS feeds (no keys). Only items that can move gold are kept. The feeds are polled in the
 * background and cached; if they are unreachable the app keeps working without headlines.
 */
interface Source {
  name: string;
  url: string;
  /** Feeds that are already about gold/macro don't need the keyword filter. */
  filter: boolean;
}

const SOURCES: Source[] = [
  { name: 'FXStreet', url: 'https://www.fxstreet.com/rss/news', filter: true },
  { name: 'Investing', url: 'https://www.investing.com/rss/news_11.rss', filter: true },
  { name: 'Google News', url: 'https://news.google.com/rss/search?q=gold+price+OR+federal+reserve+OR+US+dollar+OR+treasury+yields&hl=en-US&gl=US&ceid=US:en&when=1d', filter: false },
  { name: 'CNBC', url: 'https://www.cnbc.com/id/10000664/device/rss/rss.html', filter: true },
];

const REFRESH_MS = 20 * 60_000;
const KEEP_MS = 36 * 3_600_000;

const RELEVANT = /\b(gold|xau|bullion|silver|fed|fomc|powell|dollar|dxy|usd|yield|treasur|inflation|cpi|pce|nfp|payroll|jobs|rate cut|rate hike|interest rate|tariff|war|iran|israel|ukraine|russia|china|geopolit|sanction|safe[- ]haven|central bank|ecb|boj|oil|recession|shutdown)\b/i;

export interface Headline {
  title: string;
  source: string;
  /** ms epoch UTC. */
  time: number;
}

let headlines: Headline[] = [];
let lastOk: number | null = null;
let lastError: string | null = null;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([a-z]+);/gi, (m, e) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function parseRss(xml: string, source: Source): Headline[] {
  const out: Headline[] = [];
  for (const item of xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []) {
    const title = decode(item.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const date = item.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/)?.[1] ?? item.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/)?.[1] ?? '';
    const time = Date.parse(decode(date));
    if (!title || !Number.isFinite(time)) continue;
    if (source.filter && !RELEVANT.test(title)) continue;
    // Google News appends " - Publisher": keep the real publisher as the source.
    const m = source.name === 'Google News' ? title.match(/^(.*) - ([^-]+)$/) : null;
    out.push({ title: m ? m[1] : title, source: m ? `${m[2].trim()}` : source.name, time });
  }
  return out;
}

async function fetchSource(source: Source): Promise<Headline[]> {
  const res = await fetch(source.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; troyka/1.0)' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${source.name} ${res.status}`);
  return parseRss(await res.text(), source);
}

export async function refreshNews(): Promise<void> {
  const results = await Promise.allSettled(SOURCES.map(fetchSource));
  const ok = results.filter((r): r is PromiseFulfilledResult<Headline[]> => r.status === 'fulfilled');
  if (ok.length === 0) {
    lastError = results.map((r) => (r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : '')).join('; ');
    console.error('[news] Refresh failed:', lastError);
    return;
  }
  const now = Date.now();
  const seen = new Set<string>();
  headlines = ok
    .flatMap((r) => r.value)
    .filter((h) => h.time <= now + 5 * 60_000 && now - h.time <= KEEP_MS)
    .sort((a, b) => b.time - a.time)
    .filter((h) => {
      const key = h.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 60);
      return seen.has(key) ? false : (seen.add(key), true);
    });
  lastOk = now;
  lastError = null;
}

export function startNews(): void {
  void refreshNews();
  setInterval(() => void refreshNews(), REFRESH_MS).unref();
}

export const newsStatus = () => ({ headlines: headlines.length, lastOk, lastError });

/** Newest first. */
export function getHeadlines(now: number, hours: number, limit: number): Headline[] {
  return headlines.filter((h) => now - h.time <= hours * 3_600_000).slice(0, limit);
}

export function formatHeadlines(now: number, hours: number, limit: number): string {
  const list = getHeadlines(now, hours, limit);
  if (list.length === 0) return 'Headlines: none available.';
  return `Latest headlines (newest first):\n${list.map((h) => `${new Date(h.time).toISOString().slice(5, 16)} UTC [${h.source}] ${h.title}`).join('\n')}`;
}
