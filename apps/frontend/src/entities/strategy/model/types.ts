import type { Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase } from '@troyka/strategy-engine';

export type { Candle, EngineOutput, FiboQmOutput, FiboQmSetup, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, SrZoneOutput, StrategyPhase };

/** `Trade.strategy`: the 5M scalping Troika and the H1 long-term Troika. */
export type StrategyId = 'TROYKA' | 'TROYKA_H1' | 'AI' | 'AI_LONG' | 'FIBO_QM' | 'SR_ZONE';
export const SCALPING: StrategyId = 'TROYKA';
export const LONG_TERM: StrategyId = 'TROYKA_H1';
export const AI: StrategyId = 'AI';
export const AI_LONG: StrategyId = 'AI_LONG';
export const FIBO_QM: StrategyId = 'FIBO_QM';
export const SR_ZONE: StrategyId = 'SR_ZONE';

export function strategyNameKey(strategy: string) {
  return strategy === SR_ZONE ? 'strategyName.srZone' : strategy === FIBO_QM ? 'strategyName.fiboQm' : strategy === LONG_TERM ? 'strategyName.longTerm' : strategy === AI_LONG ? 'strategyName.aiLong' : strategy === AI ? 'strategyName.ai' : 'strategyName.scalping';
}

export const strategyColor = (strategy: string) => (strategy === SR_ZONE ? 'green' : strategy === FIBO_QM ? 'gold' : strategy === LONG_TERM ? 'purple' : strategy === AI_LONG ? 'cyan' : strategy === AI ? 'orange' : 'blue');

/** Hex versions of `strategyColor`, for SVG lines and swatches where antd's preset names don't apply. */
const STRATEGY_HEX: Record<string, string> = { blue: '#2f7bff', purple: '#9254de', cyan: '#13c2c2', orange: '#ff9f43', gold: '#e0a62b', green: '#2ea043' };
export const strategyHex = (strategy: string) => STRATEGY_HEX[strategyColor(strategy)];
