/** `Trade.strategy` values: the 5M scalping Troika and the H1 long-term Troika (PDF guide). */
export const SCALPING_STRATEGY = 'TROYKA';
export const LONG_TERM_STRATEGY = 'TROYKA_H1';
/** Entry/stop/target picked by Claude; positions exist for super admins only. */
export const AI_STRATEGY = 'AI';

/** Long-term AI plans (swing: pending entry, three targets, reviewed every 4 hours); a separate module. */
export const AI_LONG_STRATEGY = 'AI_LONG';

/** «Fibo QM» (QM + Fibo + OB + IMB + liquidity, 30m) from the Brokers Killers video lesson; a separate module. */
export const FIBO_QM_STRATEGY = 'FIBO_QM';
/** The same Fibo QM rules on 1-hour, 4-hour and 5-minute candles: three more strategies, each with its own switch and statistics. */
export const FIBO_QM_H1_STRATEGY = 'FIBO_QM_H1';
export const FIBO_QM_H4_STRATEGY = 'FIBO_QM_H4';
export const FIBO_QM_M5_STRATEGY = 'FIBO_QM_M5';
export const FIBO_QM_VARIANTS = [
  { strategy: FIBO_QM_H1_STRATEGY, timeframe: '1h', seconds: 3600, historyCount: 300 },
  { strategy: FIBO_QM_H4_STRATEGY, timeframe: '4h', seconds: 14400, historyCount: 200 },
  { strategy: FIBO_QM_M5_STRATEGY, timeframe: '5m', seconds: 300, historyCount: 400 },
] as const;

/** «Klassik zona» (support/resistance zones + candle patterns + Fibonacci, 15m); a separate module. */
export const SR_ZONE_STRATEGY = 'SR_ZONE';

/** «Zona + Sham» (trend, zones and a candle at the zone; 30m day trading and 5m scalping) from the Brokers Killers lesson; a separate module. */
export const ZONA_SHAM_STRATEGY = 'ZONA_SHAM';
export const TREND_FIBO_STRATEGY = 'TREND_FIBO';
/** «Kunlik Bias» (daily bias: previous-day sweep + 1-hour equilibrium + 15-minute entry at the POI) by the anonymous author; a separate module. */
export const KUNLIK_BIAS_STRATEGY = 'KUNLIK_BIAS';
/** «SNR-Kvazimodo» (fresh level + liquidity sweep + order block) and the combined «Bias-SNR» (daily bias + SNR) by the anonymous author; one shared module. */
export const SNR_KVAZIMODO_STRATEGY = 'SNR_KVAZIMODO';
export const BIAS_SNR_STRATEGY = 'BIAS_SNR';
/** «Month Mid» (monthly range: two midpoint zones + demand levels, H1 three-candle entry, trailing stop) by the Troika team; a separate module. */
export const MONTH_MID_STRATEGY = 'MONTH_MID';
/** «Bank manipulyatsiyasi» (liquidity sweep + displacement candle, 15m, ATR stop, 1:1/1:2/1:3 targets) by Shoh ake; a separate module. */
export const BANK_SWEEP_STRATEGY = 'BANK_SWEEP';
/** «TR Trend Fibo» (trend-line breakout + Fibonacci stop and targets, 15m, the same exits as Bank manipulyatsiyasi) by the anonymous author; a separate module. */
export const TR_FIBO_STRATEGY = 'TR_FIBO';
/** «Zona + Troyka» (5-minute and 1-hour Troikas inside the 4-hour support / resistance zones, with the 4-hour trend, no take profit) by the Troika team; a separate module. */
export const ZONA_TROYKA_STRATEGY = 'ZONA_TROYKA';
/** «Часовая тройка» (Pine indicator + guide «The Troika Mathematical Price Action Strategy»): three H1 candles, one trade at a time, 2-pip stop buffer; author the Troika team. */
export const HOURLY_TROIKA_STRATEGY = 'HOURLY_TROIKA';
/** «Brat-30min»: a range grid rebuilt every 30 minutes, candle reversals at its levels (15m entries, H1 step); author the Troika team. */
export const BRAT_30_STRATEGY = 'BRAT_30';

/** «30мин Тройка»: levels from the 12:00 candle of three days ago, entries from the last three 30-minute extremes; author the Troika team. */
export const TROYKA_30_STRATEGY = 'TROYKA_30';

/** «SnR Strategy»: GAP SNR levels from candle bodies, 4-hour and 1-hour storyline, entry on the first return (the «My Rare SnR Course»); author Brokers Killers. */
export const SNR_COURSE_STRATEGY = 'SNR_STRATEGY';

export function parseStrategy(value: unknown): string | undefined {
  return value === SCALPING_STRATEGY || value === LONG_TERM_STRATEGY || value === AI_STRATEGY || value === AI_LONG_STRATEGY || value === FIBO_QM_STRATEGY || value === FIBO_QM_H1_STRATEGY || value === FIBO_QM_H4_STRATEGY || value === FIBO_QM_M5_STRATEGY || value === SR_ZONE_STRATEGY || value === ZONA_SHAM_STRATEGY || value === TREND_FIBO_STRATEGY || value === KUNLIK_BIAS_STRATEGY || value === SNR_KVAZIMODO_STRATEGY || value === BIAS_SNR_STRATEGY || value === MONTH_MID_STRATEGY || value === BANK_SWEEP_STRATEGY || value === TR_FIBO_STRATEGY || value === ZONA_TROYKA_STRATEGY || value === HOURLY_TROIKA_STRATEGY || value === BRAT_30_STRATEGY || value === TROYKA_30_STRATEGY || value === SNR_COURSE_STRATEGY ? value : undefined;
}

export const ALL_STRATEGIES = [SCALPING_STRATEGY, LONG_TERM_STRATEGY, AI_STRATEGY, AI_LONG_STRATEGY, FIBO_QM_STRATEGY, FIBO_QM_H1_STRATEGY, FIBO_QM_H4_STRATEGY, FIBO_QM_M5_STRATEGY, SR_ZONE_STRATEGY, ZONA_SHAM_STRATEGY, TREND_FIBO_STRATEGY, KUNLIK_BIAS_STRATEGY, SNR_KVAZIMODO_STRATEGY, BIAS_SNR_STRATEGY, MONTH_MID_STRATEGY, BANK_SWEEP_STRATEGY, TR_FIBO_STRATEGY, ZONA_TROYKA_STRATEGY, HOURLY_TROIKA_STRATEGY, BRAT_30_STRATEGY, TROYKA_30_STRATEGY, SNR_COURSE_STRATEGY];

/**
 * `strategies=A,B` (comma list; unknown ids make the whole value invalid → `null`). Without it the
 * single `strategy` param still works, so existing callers keep their behaviour.
 */
export function parseStrategies(multi: unknown, single?: unknown): string[] | undefined | null {
  if (typeof multi === 'string' && multi.trim() !== '') {
    const ids = [...new Set(multi.split(',').map((s) => s.trim()).filter(Boolean))];
    if (ids.length === 0 || ids.length > ALL_STRATEGIES.length || ids.some((id) => parseStrategy(id) === undefined)) return null;
    return ids;
  }
  const one = parseStrategy(single);
  return one ? [one] : undefined;
}
