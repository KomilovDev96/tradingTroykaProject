import dayjs from 'dayjs';
import type { NewsEvent, NewsLevel } from '../../entities/news/api/news';

export const eventLevel = (e: NewsEvent): NewsLevel => (e.impact === 'High' ? 'high' : e.impact === 'Medium' ? 'medium' : 'low');

/** Calendar day in the chosen zone, comparable as text. */
export const dayKey = (ms: number, timezone: string) => dayjs(ms).tz(timezone).format('YYYY-MM-DD');
