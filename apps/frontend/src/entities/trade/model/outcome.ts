import type { TranslationKey } from '../../../shared/i18n';
import type { TradeDTO } from './types';

/** A manual close in profit is stored as PROFIT too: told apart by the price not having reached the last target. */
function closedByHand(trade: TradeDTO): boolean {
  // The AI modules may also leave in profit on their own decision, so nothing is claimed about them.
  if (trade.strategy === 'AI' || trade.strategy === 'AI_LONG' || trade.exitPrice === null) return false;
  const target = trade.takeProfit3 ?? trade.takeProfit2 ?? trade.takeProfit1;
  if (target === null) return true;
  return trade.direction === 'BUY' ? trade.exitPrice < target : trade.exitPrice > target;
}

/** What happened to the trade, in plain words (the raw result code alone says nothing about a trailing stop in profit). */
export function outcomeKey(trade: TradeDTO): TranslationKey {
  const pnl = trade.pnlPoints ?? 0;
  if (trade.status === 'OPEN') return 'td.open';
  if (trade.result === 'PROFIT') return closedByHand(trade) ? 'feed.res.manual' : 'feed.res.target';
  if (trade.result === 'MANUAL_CLOSE') return 'feed.res.manual';
  if (pnl < 0) return 'feed.res.stop';
  return pnl === 0 ? 'feed.res.be' : 'feed.res.stopPlus';
}
