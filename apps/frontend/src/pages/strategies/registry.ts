import type { StrategyId } from '../../entities/strategy/model/types';
import { AiAnalysisTab, AiEntriesTab, AiLongAnalysisTab, AiLongEntriesTab, FiboQmAnalysisTab, FiboQmEntriesTab, H1Analysis, H1Entries, TroykaAnalysis, TroykaEntries } from './tabs';
import { MmAnalysisTab, MmEntriesTab } from './mmTabs';
import { BkAnalysisTab, BkEntriesTab } from './bkTabs';
import { TrfAnalysisTab, TrfEntriesTab } from './trfTabs';
import { ZtAnalysisTab, ZtEntriesTab } from './ztTabs';
import { HtAnalysisTab, HtEntriesTab } from './htTabs';
import { BgAnalysisTab, BgEntriesTab } from './bgTabs';
import { T30AnalysisTab, T30EntriesTab } from './t30Tabs';
import { SfAnalysisTab, SfEntriesTab } from './sfTabs';
import { SrAnalysisTab, SrEntriesTab } from './srTabs';
import { KbAnalysisTab, KbEntriesTab } from './kbTabs';
import { BiasSnrAnalysisTab, BiasSnrEntriesTab, SnrAnalysisTab, SnrEntriesTab } from './snrTabs';
import { TfAnalysisTab, TfEntriesTab } from './tfTabs';
import { ZsAnalysisTab, ZsEntriesTab } from './zsTabs';

const fq = (strategy: StrategyId) => ({ analysis: () => FiboQmAnalysisTab({ strategy }), entries: () => FiboQmEntriesTab({ strategy }) });

export const TABS: Record<StrategyId, { analysis: () => React.JSX.Element; entries: () => React.JSX.Element }> = {
  TROYKA: { analysis: TroykaAnalysis, entries: TroykaEntries },
  TROYKA_H1: { analysis: H1Analysis, entries: H1Entries },
  AI: { analysis: AiAnalysisTab, entries: AiEntriesTab },
  AI_LONG: { analysis: AiLongAnalysisTab, entries: AiLongEntriesTab },
  FIBO_QM: fq('FIBO_QM'),
  FIBO_QM_H1: fq('FIBO_QM_H1'),
  FIBO_QM_H4: fq('FIBO_QM_H4'),
  FIBO_QM_M5: fq('FIBO_QM_M5'),
  SR_ZONE: { analysis: SrAnalysisTab, entries: SrEntriesTab },
  ZONA_SHAM: { analysis: ZsAnalysisTab, entries: ZsEntriesTab },
  TREND_FIBO: { analysis: TfAnalysisTab, entries: TfEntriesTab },
  KUNLIK_BIAS: { analysis: KbAnalysisTab, entries: KbEntriesTab },
  SNR_KVAZIMODO: { analysis: SnrAnalysisTab, entries: SnrEntriesTab },
  MONTH_MID: { analysis: MmAnalysisTab, entries: MmEntriesTab },
  BANK_SWEEP: { analysis: BkAnalysisTab, entries: BkEntriesTab },
  TR_FIBO: { analysis: TrfAnalysisTab, entries: TrfEntriesTab },
  ZONA_TROYKA: { analysis: ZtAnalysisTab, entries: ZtEntriesTab },
  HOURLY_TROIKA: { analysis: HtAnalysisTab, entries: HtEntriesTab },
  BRAT_30: { analysis: BgAnalysisTab, entries: BgEntriesTab },
  TROYKA_30: { analysis: T30AnalysisTab, entries: T30EntriesTab },
  SNR_STRATEGY: { analysis: SfAnalysisTab, entries: SfEntriesTab },
  BIAS_SNR: { analysis: BiasSnrAnalysisTab, entries: BiasSnrEntriesTab },
};
