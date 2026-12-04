import type { Candle, EngineOutput, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, StrategyPhase } from '@troyka/strategy-engine';

export type { Candle, EngineOutput, LongTermOutput, LongTermPhase, LongTermPosition, Speedometer, StrategyPhase };

/** `Trade.strategy`: the 5M scalping Troika and the H1 long-term Troika. */
export type StrategyId = 'TROYKA' | 'TROYKA_H1' | 'AI' | 'AI_LONG';
export const SCALPING: StrategyId = 'TROYKA';
export const LONG_TERM: StrategyId = 'TROYKA_H1';
export const AI: StrategyId = 'AI';
export const AI_LONG: StrategyId = 'AI_LONG';

export function strategyNameKey(strategy: string) {
  return strategy === LONG_TERM ? 'strategyName.longTerm' : strategy === AI_LONG ? 'strategyName.aiLong' : strategy === AI ? 'strategyName.ai' : 'strategyName.scalping';
}

export const strategyColor = (strategy: string) => (strategy === LONG_TERM ? 'purple' : strategy === AI_LONG ? 'cyan' : strategy === AI ? 'orange' : 'blue');

/** Hex versions of `strategyColor`, for SVG lines and swatches where antd's preset names don't apply. */
const STRATEGY_HEX: Record<string, string> = { blue: '#2f7bff', purple: '#9254de', cyan: '#13c2c2', orange: '#ff9f43' };
export const strategyHex = (strategy: string) => STRATEGY_HEX[strategyColor(strategy)];
