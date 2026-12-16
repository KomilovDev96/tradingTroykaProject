import { useState } from 'react';
import type { TradeDTO } from '../../entities/trade/model/types';

/**
 * Scalping and long-term Troika can hold several positions on one pair. This keeps the «which one am I looking at» choice
 * and returns the picked trade (the first one until the user picks another; a closed pick falls back to the first).
 */
export function usePickedPosition(trades: TradeDTO[] | undefined) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const list = [...(trades ?? [])].sort((a, b) => a.confirmationTime - b.confirmationTime);
  const picked = list.find((x) => x.id === pickedId) ?? list[0] ?? null;
  return { list, picked, setPickedId };
}
