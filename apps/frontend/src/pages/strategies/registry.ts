import type { StrategyId } from '../../entities/strategy/model/types';
import { AiAnalysisTab, AiEntriesTab, AiLongAnalysisTab, AiLongEntriesTab, FiboQmAnalysisTab, FiboQmEntriesTab, H1Analysis, H1Entries, TroykaAnalysis, TroykaEntries } from './tabs';

export const TABS: Record<StrategyId, { analysis: () => React.JSX.Element; entries: () => React.JSX.Element }> = {
  TROYKA: { analysis: TroykaAnalysis, entries: TroykaEntries },
  TROYKA_H1: { analysis: H1Analysis, entries: H1Entries },
  AI: { analysis: AiAnalysisTab, entries: AiEntriesTab },
  AI_LONG: { analysis: AiLongAnalysisTab, entries: AiLongEntriesTab },
  FIBO_QM: { analysis: FiboQmAnalysisTab, entries: FiboQmEntriesTab },
};
