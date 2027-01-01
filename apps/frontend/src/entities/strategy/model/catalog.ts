import type { TranslationKey } from '../../../shared/i18n';
import type { StrategyId } from './types';

/**
 * The strategy showcase: who wrote a strategy and what it is called. Static for now; when authors
 * become real accounts this moves to the backend and only the shape stays.
 */
export interface Author {
  id: string;
  nameKey: TranslationKey;
  bioKey: TranslationKey;
  /** Letters on the avatar until real pictures exist (`avatarUrl`). */
  initials: string;
  color: string;
  avatarUrl?: string;
}

export interface CatalogStrategy {
  id: StrategyId;
  authorId: string;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  tagKey: TranslationKey;
  /** AI modules are for the super admin only until they are opened to users. */
  adminOnly: boolean;
  whenKeys: [TranslationKey, TranslationKey, TranslationKey];
}

export const AUTHORS: Author[] = [
  { id: 'team', nameKey: 'strat.author.team', bioKey: 'strat.author.team.bio', initials: 'Т', color: '#2f7bff' },
  { id: 'ai', nameKey: 'strat.author.ai', bioKey: 'strat.author.ai.bio', initials: 'AI', color: '#ff9f43' },
  { id: 'brokers', nameKey: 'strat.author.brokers', bioKey: 'strat.author.brokers.bio', initials: 'BK', color: '#e0a62b' },
  { id: 'anon', nameKey: 'strat.author.anon', bioKey: 'strat.author.anon.bio', initials: '?', color: '#8c8c8c' },
  { id: 'shoh', nameKey: 'strat.author.shoh', bioKey: 'strat.author.shoh.bio', initials: 'SA', color: '#13c2c2' },
];

export const CATALOG: CatalogStrategy[] = [
  {
    id: 'TROYKA',
    authorId: 'team',
    nameKey: 'strategyName.scalping',
    descKey: 'strat.scalp.desc',
    tagKey: 'strat.tag.scalp',
    adminOnly: false,
    whenKeys: ['strat.e.scalp.when1', 'strat.e.scalp.when2', 'strat.e.scalp.when3'],
  },
  {
    id: 'TROYKA_H1',
    authorId: 'team',
    nameKey: 'strategyName.longTerm',
    descKey: 'strat.h1.desc',
    tagKey: 'strat.tag.h1',
    adminOnly: false,
    whenKeys: ['strat.e.h1.when1', 'strat.e.h1.when2', 'strat.e.h1.when3'],
  },
  {
    id: 'AI',
    authorId: 'ai',
    nameKey: 'strategyName.ai',
    descKey: 'strat.ai.desc',
    tagKey: 'strat.tag.ai',
    adminOnly: true,
    whenKeys: ['strat.e.ai.when1', 'strat.e.ai.when2', 'strat.e.ai.when3'],
  },
  {
    id: 'AI_LONG',
    authorId: 'ai',
    nameKey: 'strategyName.aiLong',
    descKey: 'strat.aiLong.desc',
    tagKey: 'strat.tag.aiLong',
    adminOnly: true,
    whenKeys: ['strat.e.aiLong.when1', 'strat.e.aiLong.when2', 'strat.e.aiLong.when3'],
  },
  {
    id: 'FIBO_QM',
    authorId: 'brokers',
    nameKey: 'strategyName.fiboQm',
    descKey: 'strat.fibo.desc',
    tagKey: 'strat.tag.fiboQm',
    adminOnly: false,
    whenKeys: ['strat.e.fibo.when1', 'strat.e.fibo.when2', 'strat.e.fibo.when3'],
  },
  {
    id: 'SR_ZONE',
    authorId: 'brokers',
    nameKey: 'strategyName.srZone',
    descKey: 'strat.sr.desc',
    tagKey: 'strat.tag.srZone',
    adminOnly: false,
    whenKeys: ['strat.e.sr.when1', 'strat.e.sr.when2', 'strat.e.sr.when3'],
  },
  {
    id: 'ZONA_SHAM',
    authorId: 'brokers',
    nameKey: 'strategyName.zonaSham',
    descKey: 'strat.zs.desc',
    tagKey: 'strat.tag.zonaSham',
    adminOnly: false,
    whenKeys: ['strat.e.zs.when1', 'strat.e.zs.when2', 'strat.e.zs.when3'],
  },
  {
    id: 'TREND_FIBO',
    authorId: 'brokers',
    nameKey: 'strategyName.trendFibo',
    descKey: 'strat.tf.desc',
    tagKey: 'strat.tag.trendFibo',
    adminOnly: false,
    whenKeys: ['strat.e.tf.when1', 'strat.e.tf.when2', 'strat.e.tf.when3'],
  },
  {
    id: 'KUNLIK_BIAS',
    authorId: 'anon',
    nameKey: 'strategyName.kunlikBias',
    descKey: 'strat.kb.desc',
    tagKey: 'strat.tag.kunlikBias',
    adminOnly: false,
    whenKeys: ['strat.e.kb.when1', 'strat.e.kb.when2', 'strat.e.kb.when3'],
  },
  {
    id: 'SNR_KVAZIMODO',
    authorId: 'anon',
    nameKey: 'strategyName.snr',
    descKey: 'strat.sn.desc',
    tagKey: 'strat.tag.snr',
    adminOnly: false,
    whenKeys: ['strat.e.sn.when1', 'strat.e.sn.when2', 'strat.e.sn.when3'],
  },
  {
    id: 'BIAS_SNR',
    authorId: 'anon',
    nameKey: 'strategyName.biasSnr',
    descKey: 'strat.bs.desc',
    tagKey: 'strat.tag.biasSnr',
    adminOnly: false,
    whenKeys: ['strat.e.bs.when1', 'strat.e.bs.when2', 'strat.e.bs.when3'],
  },
  {
    id: 'MONTH_MID',
    authorId: 'team',
    nameKey: 'strategyName.monthMid',
    descKey: 'strat.mm.desc',
    tagKey: 'strat.tag.monthMid',
    adminOnly: false,
    whenKeys: ['strat.e.mm.when1', 'strat.e.mm.when2', 'strat.e.mm.when3'],
  },
  {
    id: 'BANK_SWEEP',
    authorId: 'shoh',
    nameKey: 'strategyName.bankSweep',
    descKey: 'strat.bk.desc',
    tagKey: 'strat.tag.bankSweep',
    adminOnly: false,
    whenKeys: ['strat.e.bk.when1', 'strat.e.bk.when2', 'strat.e.bk.when3'],
  },
  {
    id: 'TR_FIBO',
    authorId: 'anon',
    nameKey: 'strategyName.trFibo',
    descKey: 'strat.trf.desc',
    tagKey: 'strat.tag.trFibo',
    adminOnly: false,
    whenKeys: ['strat.e.trf.when1', 'strat.e.trf.when2', 'strat.e.trf.when3'],
  },
  {
    id: 'ZONA_TROYKA',
    authorId: 'team',
    nameKey: 'strategyName.zonaTroyka',
    descKey: 'strat.zt.desc',
    tagKey: 'strat.tag.zonaTroyka',
    adminOnly: false,
    whenKeys: ['strat.e.zt.when1', 'strat.e.zt.when2', 'strat.e.zt.when3'],
  },
  {
    id: 'HOURLY_TROIKA',
    authorId: 'team',
    nameKey: 'strategyName.hourlyTroika',
    descKey: 'strat.ht.desc',
    tagKey: 'strat.tag.hourlyTroika',
    adminOnly: false,
    whenKeys: ['strat.e.ht.when1', 'strat.e.ht.when2', 'strat.e.ht.when3'],
  },
  {
    id: 'BRAT_30',
    authorId: 'team',
    nameKey: 'strategyName.brat30',
    descKey: 'strat.bg.desc',
    tagKey: 'strat.tag.brat30',
    adminOnly: false,
    whenKeys: ['strat.e.bg.when1', 'strat.e.bg.when2', 'strat.e.bg.when3'],
  },
  {
    id: 'TROYKA_30',
    authorId: 'team',
    nameKey: 'strategyName.troyka30',
    descKey: 'strat.t30.desc',
    tagKey: 'strat.tag.troyka30',
    adminOnly: false,
    whenKeys: ['strat.e.t30.when1', 'strat.e.t30.when2', 'strat.e.t30.when3'],
  },
  {
    id: 'SNR_STRATEGY',
    authorId: 'brokers',
    nameKey: 'strategyName.snrStrategy',
    descKey: 'strat.sf.desc',
    tagKey: 'strat.tag.snrStrategy',
    adminOnly: false,
    whenKeys: ['strat.e.sf.when1', 'strat.e.sf.when2', 'strat.e.sf.when3'],
  },
];

export const findAuthor = (id: string) => AUTHORS.find((a) => a.id === id);
/** The Fibo QM timeframe variants are shown inside the one Fibo QM strategy, so a link to one of them opens that. */
export const findStrategy = (id: string | undefined) => CATALOG.find((s) => s.id === (id && id.startsWith('FIBO_QM_') ? 'FIBO_QM' : id));
