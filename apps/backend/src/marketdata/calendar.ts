/**
 * Economic calendar from the free ForexFactory-style JSON feed (no key). Only USD / worldwide events matter for
 * gold. The feed is fetched in the background and cached; if it is unreachable the app keeps working without it.
 */
const FEEDS = ['https://nfs.faireconomy.media/ff_calendar_thisweek.json', 'https://nfs.faireconomy.media/ff_calendar_nextweek.json'];
const REFRESH_MS = 30 * 60 * 1000;

export type Impact = 'High' | 'Medium' | 'Low' | 'Holiday';

export interface CalendarEvent {
  title: string;
  country: string;
  /** ms epoch UTC. */
  time: number;
  impact: Impact;
  forecast: string;
  previous: string;
}

let events: CalendarEvent[] = [];
/** Every currency, for the News page; `events` stays USD-only (blackout, AI prompts, reminders). */
let worldEvents: CalendarEvent[] = [];
let lastOk: number | null = null;
let lastError: string | null = null;

const goldRelevant = (e: CalendarEvent) => (e.country === 'USD' || e.country === 'All') && (e.impact === 'High' || e.impact === 'Medium');

async function fetchFeed(url: string): Promise<CalendarEvent[]> {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; troyka/1.0)' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`calendar ${res.status}`);
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return rows
    .map((r) => ({
      title: String(r.title ?? ''),
      country: String(r.country ?? ''),
      time: Date.parse(String(r.date ?? '')),
      impact: String(r.impact ?? 'Low') as Impact,
      forecast: String(r.forecast ?? ''),
      previous: String(r.previous ?? ''),
    }))
    .filter((e) => e.title && Number.isFinite(e.time));
}

export async function refreshCalendar(): Promise<void> {
  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  const ok = results.filter((r): r is PromiseFulfilledResult<CalendarEvent[]> => r.status === 'fulfilled');
  if (ok.length === 0) {
    lastError = results.map((r) => (r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : '')).join('; ');
    console.error('[calendar] Refresh failed:', lastError);
    return;
  }
  const all = ok.flatMap((r) => r.value).sort((a, b) => a.time - b.time);
  events = all.filter(goldRelevant);
  worldEvents = all.filter((e) => e.impact === 'High' || e.impact === 'Medium');
  lastOk = Date.now();
  lastError = null;
}

export function startCalendar(): void {
  void refreshCalendar();
  setInterval(() => void refreshCalendar(), REFRESH_MS).unref();
}

export const calendarStatus = () => ({ events: events.length, lastOk, lastError });

/** Events from `pastHours` ago to `aheadHours` ahead. */
export function eventsAround(now: number, pastHours: number, aheadHours: number): CalendarEvent[] {
  return events.filter((e) => e.time >= now - pastHours * 3_600_000 && e.time <= now + aheadHours * 3_600_000);
}

/** The same window over every currency. */
export function worldEventsAround(now: number, pastHours: number, aheadHours: number): CalendarEvent[] {
  return worldEvents.filter((e) => e.time >= now - pastHours * 3_600_000 && e.time <= now + aheadHours * 3_600_000);
}

export interface Blackout {
  event: CalendarEvent;
  /** Negative = the event is still ahead, positive = minutes since it happened. */
  minutesFromEvent: number;
}

/** A high-impact USD event is about to happen (`before` min) or has just happened (`after` min): no new entries. */
export function newsBlackout(now: number, before = 20, after = 15): Blackout | null {
  for (const e of events) {
    if (e.impact !== 'High' || e.country !== 'USD') continue;
    const minutes = (now - e.time) / 60_000;
    if (minutes >= -before && minutes <= after) return { event: e, minutesFromEvent: Math.round(minutes) };
  }
  return null;
}

export function formatEvents(now: number, aheadHours = 24): string {
  const list = eventsAround(now, 3, aheadHours);
  if (list.length === 0) return `Economic calendar: no high/medium USD events in the next ${aheadHours}h (or the calendar is unavailable).`;
  const rows = list.map((e) => {
    const min = Math.round((e.time - now) / 60_000);
    const when = min >= 0 ? `in ${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}m` : `${Math.floor(-min / 60)}h${String(-min % 60).padStart(2, '0')}m ago`;
    return `${new Date(e.time).toISOString().slice(5, 16)} UTC (${when}) [${e.impact}] ${e.title}${e.forecast ? ` forecast ${e.forecast}` : ''}${e.previous ? ` prev ${e.previous}` : ''}`;
  });
  return `Economic calendar (USD, around now):\n${rows.join('\n')}`;
}
