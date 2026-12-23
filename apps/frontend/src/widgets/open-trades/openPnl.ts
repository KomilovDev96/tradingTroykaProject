import { fiboQmPnl } from '@troyka/strategy-engine';
import { isFiboQm } from '../../entities/strategy/model/types';
import type { TradeDTO } from '../../entities/trade/model/types';

export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** The running result of an open trade (price difference). `half`: a Fibo QM trade that already took half at TP1. */
export function openPnl(trade: TradeDTO, currentPrice: number | null): { pnl: number | null; half: boolean } {
  const half = isFiboQm(trade.strategy) && trade.targetsHit >= 1 && trade.takeProfit1 !== null;
  if (currentPrice === null) return { pnl: null, half };
  if (half) return { pnl: fiboQmPnl({ direction: trade.direction, entryPrice: trade.entryPrice, takeProfit1: trade.takeProfit1!, targetsHit: 1 }, currentPrice), half };
  return { pnl: trade.direction === 'BUY' ? currentPrice - trade.entryPrice : trade.entryPrice - currentPrice, half };
}
