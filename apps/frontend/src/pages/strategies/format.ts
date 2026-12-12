import { priceText } from '../../shared/lib/instrument';
export const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : priceText(v));
