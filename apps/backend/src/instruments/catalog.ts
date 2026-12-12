/**
 * The instruments the platform can trade. Every id is a Deriv symbol that was checked against the live feed
 * (candles and ticks answer); the rest are the facts the strategies need to scale themselves to a pair.
 */
export type InstrumentKind = 'metal' | 'forex' | 'crypto' | 'index';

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
  /**
   * Price distance equal to one «gold point» of volatility (the ratio of this pair's average 5-minute range to gold's,
   * measured on 1000 candles from the live feed). The strategies' fixed distances (trailing stop, stop buffer) are written
   * in gold points and are multiplied by this, so the same rules fit any pair. 1 for gold.
   */
  ruleUnit: number;
}

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'frxXAUUSD', name: 'XAU/USD', kind: 'metal', pointSize: 1, decimals: 2, alwaysOpen: false, ruleUnit: 1 },
  { id: 'cryBTCUSD', name: 'BTC/USD', kind: 'crypto', pointSize: 1, decimals: 2, alwaysOpen: true, ruleUnit: 24.5 },
  { id: 'cryETHUSD', name: 'ETH/USD', kind: 'crypto', pointSize: 0.1, decimals: 3, alwaysOpen: true, ruleUnit: 0.72 },
  { id: 'frxEURUSD', name: 'EUR/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false, ruleUnit: 6e-05 },
  { id: 'frxGBPUSD', name: 'GBP/USD', kind: 'forex', pointSize: 0.0001, decimals: 4, alwaysOpen: false, ruleUnit: 7e-05 },
  { id: 'frxUSDJPY', name: 'USD/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false, ruleUnit: 0.0073 },
  { id: 'frxGBPJPY', name: 'GBP/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false, ruleUnit: 0.0117 },
  { id: 'frxEURJPY', name: 'EUR/JPY', kind: 'forex', pointSize: 0.01, decimals: 3, alwaysOpen: false, ruleUnit: 0.0092 },
  { id: 'frxAUDUSD', name: 'AUD/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false, ruleUnit: 5e-05 },
  { id: 'frxNZDUSD', name: 'NZD/USD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false, ruleUnit: 4.7e-05 },
  { id: 'frxUSDCAD', name: 'USD/CAD', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false, ruleUnit: 7.4e-05 },
  { id: 'frxUSDCHF', name: 'USD/CHF', kind: 'forex', pointSize: 0.0001, decimals: 5, alwaysOpen: false, ruleUnit: 6.2e-05 },
  { id: 'frxXAGUSD', name: 'XAG/USD', kind: 'metal', pointSize: 0.01, decimals: 4, alwaysOpen: false, ruleUnit: 0.0212 },
  // Deriv's USD Basket: the dollar against a basket of majors (a dollar index; not ICE's DXY). Average 5-minute range is 0.057 of gold's.
  { id: 'WLDUSD', name: 'USD Index', kind: 'index', pointSize: 0.1, decimals: 3, alwaysOpen: false, ruleUnit: 0.057 },
];

export const findInstrument = (id: string) => INSTRUMENTS.find((x) => x.id === id);
