import type { BgOutput, T30Output, SfOutput, Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase, TrendFiboOutput, KunlikBiasOutput, SnrOutput, ZonaShamOutput, MmOutput, BsOutput, TrfOutput, ZtOutput } from '@troyka/strategy-engine';

export type { BgOutput, T30Output, SfOutput, Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase, TrendFiboOutput, KunlikBiasOutput, SnrOutput, ZonaShamOutput, MmOutput, BsOutput, TrfOutput, ZtOutput };

/** `Trade.strategy`: the 5M scalping Troika and the H1 long-term Troika. */
export type StrategyId = 'TROYKA' | 'TROYKA_H1' | 'AI' | 'AI_LONG' | 'FIBO_QM' | 'FIBO_QM_H1' | 'FIBO_QM_H4' | 'FIBO_QM_M5' | 'SR_ZONE' | 'ZONA_SHAM' | 'TREND_FIBO' | 'KUNLIK_BIAS' | 'SNR_KVAZIMODO' | 'BIAS_SNR' | 'MONTH_MID' | 'BANK_SWEEP' | 'TR_FIBO' | 'ZONA_TROYKA' | 'HOURLY_TROIKA' | 'BRAT_30' | 'TROYKA_30' | 'SNR_STRATEGY';
export const SCALPING: StrategyId = 'TROYKA';
export const LONG_TERM: StrategyId = 'TROYKA_H1';
export const AI: StrategyId = 'AI';
export const AI_LONG: StrategyId = 'AI_LONG';
export const FIBO_QM: StrategyId = 'FIBO_QM';
/** Fibo QM on other candles: the same rules, its own switch, trades and statistics. */
export const FIBO_QM_VARIANT_IDS: StrategyId[] = ['FIBO_QM', 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5'];
export const isFiboQm = (strategy: string) => (FIBO_QM_VARIANT_IDS as string[]).includes(strategy);
/** The candle length each Fibo QM variant works on (the chart's native timeframe). */
export const FIBO_QM_NATIVE: Record<string, 'M5' | 'M30' | 'H1' | 'H4'> = { FIBO_QM: 'M30', FIBO_QM_H1: 'H1', FIBO_QM_H4: 'H4', FIBO_QM_M5: 'M5' };
export const SR_ZONE: StrategyId = 'SR_ZONE';
export const ZONA_SHAM: StrategyId = 'ZONA_SHAM';
export const TREND_FIBO: StrategyId = 'TREND_FIBO';
export const KUNLIK_BIAS: StrategyId = 'KUNLIK_BIAS';
export const SNR_KVAZIMODO: StrategyId = 'SNR_KVAZIMODO';
export const BIAS_SNR: StrategyId = 'BIAS_SNR';
export const MONTH_MID: StrategyId = 'MONTH_MID';
export const BANK_SWEEP: StrategyId = 'BANK_SWEEP';
export const TR_FIBO: StrategyId = 'TR_FIBO';
export const ZONA_TROYKA: StrategyId = 'ZONA_TROYKA';
export const HOURLY_TROIKA: StrategyId = 'HOURLY_TROIKA';
export const BRAT_30: StrategyId = 'BRAT_30';
export const TROYKA_30: StrategyId = 'TROYKA_30';
export const SNR_COURSE: StrategyId = 'SNR_STRATEGY';

export function strategyNameKey(strategy: string) {
  return strategy === SNR_COURSE ? 'strategyName.snrStrategy' : strategy === TROYKA_30 ? 'strategyName.troyka30' : strategy === BRAT_30 ? 'strategyName.brat30' : strategy === HOURLY_TROIKA ? 'strategyName.hourlyTroika' : strategy === ZONA_TROYKA ? 'strategyName.zonaTroyka' : strategy === TR_FIBO ? 'strategyName.trFibo' : strategy === BANK_SWEEP ? 'strategyName.bankSweep' : strategy === MONTH_MID ? 'strategyName.monthMid' : strategy === BIAS_SNR ? 'strategyName.biasSnr' : strategy === SNR_KVAZIMODO ? 'strategyName.snr' : strategy === KUNLIK_BIAS ? 'strategyName.kunlikBias' : strategy === TREND_FIBO ? 'strategyName.trendFibo' : strategy === ZONA_SHAM ? 'strategyName.zonaSham' : strategy === SR_ZONE ? 'strategyName.srZone' : strategy === 'FIBO_QM_H1' ? 'strategyName.fiboQmH1' : strategy === 'FIBO_QM_H4' ? 'strategyName.fiboQmH4' : strategy === 'FIBO_QM_M5' ? 'strategyName.fiboQmM5' : strategy === FIBO_QM ? 'strategyName.fiboQm' : strategy === LONG_TERM ? 'strategyName.longTerm' : strategy === AI_LONG ? 'strategyName.aiLong' : strategy === AI ? 'strategyName.ai' : 'strategyName.scalping';
}

export const strategyColor = (strategy: string) => (strategy === SNR_COURSE ? 'gold' : strategy === TROYKA_30 ? 'purple' : strategy === BRAT_30 ? 'orange' : strategy === HOURLY_TROIKA ? 'purple' : strategy === ZONA_TROYKA ? 'blue' : strategy === TR_FIBO ? 'processing' : strategy === BANK_SWEEP ? 'yellow' : strategy === MONTH_MID ? 'lime' : strategy === BIAS_SNR ? 'pink' : strategy === SNR_KVAZIMODO ? 'red' : strategy === KUNLIK_BIAS ? 'geekblue' : strategy === TREND_FIBO ? 'volcano' : strategy === ZONA_SHAM ? 'magenta' : strategy === SR_ZONE ? 'green' : strategy === 'FIBO_QM_H1' ? 'teal' : strategy === 'FIBO_QM_H4' ? 'brown' : strategy === 'FIBO_QM_M5' ? 'cyan' : strategy === FIBO_QM ? 'gold' : strategy === LONG_TERM ? 'purple' : strategy === AI_LONG ? 'cyan' : strategy === AI ? 'orange' : 'blue');

/** Hex versions of `strategyColor`, for SVG lines and swatches where antd's preset names don't apply. */
const STRATEGY_HEX: Record<string, string> = { blue: '#2f7bff', purple: '#9254de', cyan: '#13c2c2', orange: '#ff9f43', gold: '#e0a62b', green: '#2ea043', magenta: '#eb2f96', volcano: '#fa541c', geekblue: '#2f54eb', red: '#ff4d4f', pink: '#f759ab', lime: '#a0d911', yellow: '#fadb14', teal: '#08979c', brown: '#a0522d', '#6f6af8': '#6f6af8' };
export const strategyHex = (strategy: string) => STRATEGY_HEX[strategyColor(strategy)];
