/**
 * The public scoreboard of strategies. Pure aggregation, no I/O.
 *
 * Every account gets its own copy of a signal, so rows are first folded to one per signal: the Telegram
 * channels' own position if there is one (users cannot touch it), otherwise any copy the engine closed.
 * A copy a user closed by hand says nothing about the strategy and is left out.
 */

export interface ResultRow {
  signalId: string;
  strategy: string;
  result: 'PROFIT' | 'STOP_LOSS' | 'MANUAL_CLOSE' | null;
  /** Already in the pair's points. */
  pnlPoints: number | null;
  openedAt: number;
  fromChannel: boolean;
}

export interface StrategyResult {
  strategy: string;
  trades: number;
  wins: number;
  losses: number;
  net: number;
  since: number;
}

export function computePublicResults(rows: ResultRow[]): StrategyResult[] {
  const signals = new Map<string, ResultRow>();
  for (const row of rows) {
    if (row.pnlPoints === null || (row.result === 'MANUAL_CLOSE' && !row.fromChannel)) continue;
    const known = signals.get(row.signalId);
    if (!known || (row.fromChannel && !known.fromChannel)) signals.set(row.signalId, row);
  }

  const byStrategy = new Map<string, StrategyResult>();
  for (const row of signals.values()) {
    const s = byStrategy.get(row.strategy) ?? { strategy: row.strategy, trades: 0, wins: 0, losses: 0, net: 0, since: row.openedAt };
    const pnl = row.pnlPoints as number;
    s.trades += 1;
    if (pnl > 0) s.wins += 1;
    else if (pnl < 0) s.losses += 1;
    s.net += pnl;
    s.since = Math.min(s.since, row.openedAt);
    byStrategy.set(row.strategy, s);
  }
  return [...byStrategy.values()].map((s) => ({ ...s, net: Math.round(s.net * 10) / 10 }));
}
