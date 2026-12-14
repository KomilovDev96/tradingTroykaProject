import type { TranslationKey } from '../../../shared/i18n';
import type { TradeDTO } from './types';

/** What happened to the trade, in plain words (the raw result code alone says nothing about a trailing stop in profit). */
export function outcomeKey(trade: TradeDTO): TranslationKey {
  const pnl = trade.pnlPoints ?? 0;
  if (trade.status === 'OPEN') return 'td.open';
  if (trade.result === 'PROFIT') return 'feed.res.target';
  if (trade.result === 'MANUAL_CLOSE') return 'feed.res.manual';
  if (pnl < 0) return 'feed.res.stop';
  return pnl === 0 ? 'feed.res.be' : 'feed.res.stopPlus';
}
