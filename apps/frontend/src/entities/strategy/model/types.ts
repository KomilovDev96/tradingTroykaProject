import type { Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase, TrendFiboOutput, DiapazonObOutput, KunlikBiasOutput, SnrOutput, ZonaShamOutput } from '@troyka/strategy-engine';

export type { Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase, TrendFiboOutput, DiapazonObOutput, KunlikBiasOutput, SnrOutput, ZonaShamOutput };

/** `Trade.strategy`: the 5M scalping Troika and the H1 long-term Troika. */
export type StrategyId = 'TROYKA' | 'TROYKA_H1' | 'AI' | 'AI_LONG' | 'FIBO_QM' | 'SR_ZONE' | 'ZONA_SHAM' | 'TREND_FIBO' | 'DIAPAZON_OB' | 'KUNLIK_BIAS' | 'SNR_KVAZIMODO' | 'BIAS_SNR';
export const SCALPING: StrategyId = 'TROYKA';
export const LONG_TERM: StrategyId = 'TROYKA_H1';
export const AI: StrategyId = 'AI';
export const AI_LONG: StrategyId = 'AI_LONG';
export const FIBO_QM: StrategyId = 'FIBO_QM';
export const SR_ZONE: StrategyId = 'SR_ZONE';
export const ZONA_SHAM: StrategyId = 'ZONA_SHAM';
export const TREND_FIBO: StrategyId = 'TREND_FIBO';
export const DIAPAZON_OB: StrategyId = 'DIAPAZON_OB';
export const KUNLIK_BIAS: StrategyId = 'KUNLIK_BIAS';
export const SNR_KVAZIMODO: StrategyId = 'SNR_KVAZIMODO';
export const BIAS_SNR: StrategyId = 'BIAS_SNR';

export function strategyNameKey(strategy: string) {
  return strategy === BIAS_SNR ? 'strategyName.biasSnr' : strategy === SNR_KVAZIMODO ? 'strategyName.snr' : strategy === KUNLIK_BIAS ? 'strategyName.kunlikBias' : strategy === DIAPAZON_OB ? 'strategyName.diapazonOb' : strategy === TREND_FIBO ? 'strategyName.trendFibo' : strategy === ZONA_SHAM ? 'strategyName.zonaSham' : strategy === SR_ZONE ? 'strategyName.srZone' : strategy === FIBO_QM ? 'strategyName.fiboQm' : strategy === LONG_TERM ? 'strategyName.longTerm' : strategy === AI_LONG ? 'strategyName.aiLong' : strategy === AI ? 'strategyName.ai' : 'strategyName.scalping';
}

export const strategyColor = (strategy: string) => (strategy === BIAS_SNR ? 'pink' : strategy === SNR_KVAZIMODO ? 'red' : strategy === KUNLIK_BIAS ? 'geekblue' : strategy === DIAPAZON_OB ? 'lime' : strategy === TREND_FIBO ? 'volcano' : strategy === ZONA_SHAM ? 'magenta' : strategy === SR_ZONE ? 'green' : strategy === FIBO_QM ? 'gold' : strategy === LONG_TERM ? 'purple' : strategy === AI_LONG ? 'cyan' : strategy === AI ? 'orange' : 'blue');

/** Hex versions of `strategyColor`, for SVG lines and swatches where antd's preset names don't apply. */
const STRATEGY_HEX: Record<string, string> = { blue: '#2f7bff', purple: '#9254de', cyan: '#13c2c2', orange: '#ff9f43', gold: '#e0a62b', green: '#2ea043', magenta: '#eb2f96', volcano: '#fa541c', lime: '#a0d911', geekblue: '#2f54eb', red: '#ff4d4f', pink: '#f759ab' };
export const strategyHex = (strategy: string) => STRATEGY_HEX[strategyColor(strategy)];
