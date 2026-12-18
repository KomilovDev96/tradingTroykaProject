/**
 * Market headlines from free RSS feeds (no keys). Only items that can move gold are kept. The feeds are polled in the
 * background and cached; if they are unreachable the app keeps working without headlines.
 */
interface Source {
  name: string;
  url: string;
  /** Feeds that are already about gold/macro don't need the keyword filter. */
  filter: boolean;
  /** Only for the News page (other pairs): never part of the gold briefing or the Telegram digest. */
  pageOnly?: boolean;
}

const SOURCES: Source[] = [
  { name: 'FXStreet', url: 'https://www.fxstreet.com/rss/news', filter: true },
  { name: 'Investing', url: 'https://www.investing.com/rss/news_11.rss', filter: true },
  { name: 'Google News', url: 'https://news.google.com/rss/search?q=gold+price+OR+federal+reserve+OR+US+dollar+OR+treasury+yields&hl=en-US&gl=US&ceid=US:en&when=1d', filter: false },
  { name: 'CNBC', url: 'https://www.cnbc.com/id/10000664/device/rss/rss.html', filter: true },
  { name: 'Google News', url: 'https://news.google.com/rss/search?q=bitcoin+OR+ethereum+OR+%22EUR%2FUSD%22+OR+%22GBP%2FUSD%22+OR+%22USD%2FJPY%22+OR+%22bank+of+japan%22+OR+ECB&hl=en-US&gl=US&ceid=US:en&when=1d', filter: false, pageOnly: true },
];

const REFRESH_MS = 20 * 60_000;
/** Long enough for the "yesterday" tab. */
const KEEP_MS = 48 * 3_600_000;

const RELEVANT = /\b(gold|xau|bullion|silver|fed|fomc|powell|dollar|dxy|usd|yield|treasur|inflation|cpi|pce|nfp|payroll|jobs|rate cut|rate hike|interest rate|tariff|war|iran|israel|ukraine|russia|china|geopolit|sanction|safe[- ]haven|central bank|ecb|boj|oil|recession|shutdown)\b/i;

export interface Headline {
  title: string;
  source: string;
  /** ms epoch UTC. */
  time: number;
  /** The article and its picture (https only), when the feed gives them. */
  link?: string | null;
  image?: string | null;
}

/** `gold` marks what the briefing and the digest may use. */
type Stored = Headline & { gold: boolean };

/** Extra topics the gold feeds are also read for, shown on the News page only. */
const OTHER_PAIRS = /\b(bitcoin|btc|ethereum|crypto\w*|euro|eurozone|pound|sterling|yen|boe|forex)\b/i;

let headlines: Stored[] = [];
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

/** The picture of an RSS item: media:content / media:thumbnail / an image enclosure / the first <img> of the description. */
function itemImage(item: string): string | null {
  const candidates = [
    item.match(/<media:content[^>]*?\burl=["']([^"']+)["']/i)?.[1],
    item.match(/<media:thumbnail[^>]*?\burl=["']([^"']+)["']/i)?.[1],
    item.match(/<enclosure[^>]*?\btype=["']image\/[^"']*["'][^>]*?\burl=["']([^"']+)["']/i)?.[1],
    item.match(/<enclosure[^>]*?\burl=["']([^"']+)["'][^>]*?\btype=["']image\//i)?.[1],
    item.match(/<img[^>]*?\bsrc=["']([^"']+)["']/i)?.[1],
  ];
  for (const c of candidates) {
    const url = c?.replace(/&amp;/g, '&').trim();
    if (url && /^https:\/\//i.test(url) && !/\.(gif|svg)(\?|$)/i.test(url)) return url;
  }
  return null;
}

// Pictures taken from the article page itself (og:image), for feeds that carry none. Cached by link.
const pageImageCache = new Map<string, { image: string | null; at: number }>();
const PAGE_IMAGE_TTL_MS = 6 * 3_600_000;

export async function articleImage(link: string): Promise<string | null> {
  if (!/^https:\/\//i.test(link) || /(^|\.)news\.google\./i.test(new URL(link).hostname)) return null;
  const hit = pageImageCache.get(link);
  if (hit && Date.now() - hit.at < PAGE_IMAGE_TTL_MS) return hit.image;
  let image: string | null = null;
  try {
    const res = await fetch(link, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; troyka/1.0)', accept: 'text/html' },
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) {
      const html = (await res.text()).slice(0, 200_000);
      const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i)?.[0];
      const url = tag?.match(/\bcontent=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, '&').trim();
      if (url && /^https:\/\//i.test(url) && !/\.(gif|svg)(\?|$)/i.test(url)) image = url;
    }
  } catch {
    /* no picture — the slide gets its gradient */
  }
  if (pageImageCache.size > 500) pageImageCache.clear();
  pageImageCache.set(link, { image, at: Date.now() });
  return image;
}

function parseRss(xml: string, source: Source): Stored[] {
  const out: Stored[] = [];
  for (const item of xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []) {
    const title = decode(item.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const date = item.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/)?.[1] ?? item.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/)?.[1] ?? '';
    const time = Date.parse(decode(date));
    if (!title || !Number.isFinite(time)) continue;
    const gold = !source.pageOnly && (!source.filter || RELEVANT.test(title));
    if (source.filter && !gold && !OTHER_PAIRS.test(title)) continue;
    // Google News appends " - Publisher": keep the real publisher as the source.
    const m = source.name === 'Google News' ? title.match(/^(.*) - ([^-]+)$/) : null;
    const rawLink = decode(item.match(/<link[^>]*>([\s\S]*?)<\/link>/)?.[1] ?? '');
    const link = /^https:\/\//i.test(rawLink) ? rawLink : null;
    out.push({ title: m ? m[1] : title, source: m ? `${m[2].trim()}` : source.name, time, gold, link, image: itemImage(item) });
  }
  return out;
}

async function fetchSource(source: Source): Promise<Stored[]> {
  const res = await fetch(source.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; troyka/1.0)' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${source.name} ${res.status}`);
  return parseRss(await res.text(), source);
}

export async function refreshNews(): Promise<void> {
  const results = await Promise.allSettled(SOURCES.map(fetchSource));
  const ok = results.filter((r): r is PromiseFulfilledResult<Stored[]> => r.status === 'fulfilled');
  if (ok.length === 0) {
    lastError = results.map((r) => (r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : '')).join('; ');
    console.error('[news] Refresh failed:', lastError);
    return;
  }
  const now = Date.now();
  const seen = new Map<string, Stored>();
  const fresh = ok
    .flatMap((r) => r.value)
    .filter((h) => h.time <= now + 5 * 60_000 && now - h.time <= KEEP_MS)
    .sort((a, b) => b.time - a.time);
  for (const h of fresh) {
    const key = h.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 60);
    const first = seen.get(key);
    if (first) first.gold ||= h.gold;
    else seen.set(key, h);
  }
  headlines = [...seen.values()];
  lastOk = now;
  lastError = null;
}

export function startNews(): void {
  void refreshNews();
  setInterval(() => void refreshNews(), REFRESH_MS).unref();
}

export const newsStatus = () => ({ headlines: headlines.length, lastOk, lastError });

const plain = ({ title, source, time, link, image }: Stored): Headline => ({ title, source, time, link: link ?? null, image: image ?? null });

/** Gold and macro headlines, newest first. */
export function getHeadlines(now: number, hours: number, limit: number): Headline[] {
  return headlines.filter((h) => h.gold && now - h.time <= hours * 3_600_000).slice(0, limit).map(plain);
}

/** Everything that was collected, for the News page. Newest first. */
export function getPageHeadlines(now: number, limit: number): Headline[] {
  return headlines.filter((h) => now - h.time <= KEEP_MS).slice(0, limit).map(plain);
}

export function formatHeadlines(now: number, hours: number, limit: number): string {
  const list = getHeadlines(now, hours, limit);
  if (list.length === 0) return 'Headlines: none available.';
  return `Latest headlines (newest first):\n${list.map((h) => `${new Date(h.time).toISOString().slice(5, 16)} UTC [${h.source}] ${h.title}`).join('\n')}`;
}
