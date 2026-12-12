/**
 * The instruments the platform can trade. Every id is a Deriv symbol that was checked against the live feed
 * (candles and ticks answer); the rest are the facts the strategies need to scale themselves to a pair.
 */
export type InstrumentKind = 'metal' | 'forex' | 'crypto';

export interface Instrument {
  /** Deriv symbol, also what `Trade.symbol` stores. */
  id: string;
  /** Display name, e.g. BTC/USD. */
  name: string;
  kind: InstrumentKind;
  /** Price distance that counts as one «point» in the statistics: 1 for gold ($1), a pip for forex. */
  pointSize: number;
  /** Decimals to show prices with. */
  decimals: number;
  /** True for markets that never close (crypto); the others close at the weekend. */
  alwaysOpen: boolean;
}

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'frxXAUUSD', name: 'XAU/USD', kind: 'metal', pointSize: 1, decimals: 2, alwaysOpen: false },
  { id: 'cryBTCUSD', name: 'BTC/USD', kind: 'crypto', pointSize: 1, decimals: 2, alwaysOpen: true },
  { id: 'cryETHUSD', name: 'ETH/USD', kind: 'crypto', pointSize: 0.1, decimals: 3, alwaysOpen: true },
  { id: 'frxEURUSD', name: 'EUR/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false },
  { id: 'frxGBPUSD', name: 'GBP/USD', kind: 'forex', pointSize: 0.0001, decimals: 4, alwaysOpen: false },
  { id: 'frxUSDJPY', name: 'USD/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false },
  { id: 'frxGBPJPY', name: 'GBP/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false },
  { id: 'frxEURJPY', name: 'EUR/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false },
  { id: 'frxAUDUSD', name: 'AUD/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false },
  { id: 'frxNZDUSD', name: 'NZD/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false },
  { id: 'frxUSDCAD', name: 'USD/CAD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false },
  { id: 'frxUSDCHF', name: 'USD/CHF', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false },
  { id: 'frxXAGUSD', name: 'XAG/USD', kind: 'metal', pointSize: 0.01, decimals: 4, alwaysOpen: false },
];

export const findInstrument = (id: string) => INSTRUMENTS.find((x) => x.id === id);
