export const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toFixed(2));
