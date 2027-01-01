import { create } from 'zustand';
import type { Candle, EngineOutput, FiboQmOutput, SrZoneOutput, ZonaShamOutput, TrendFiboOutput, KunlikBiasOutput, SnrOutput, MmOutput, BsOutput, BgOutput, T30Output, SfOutput, TrfOutput, ZtOutput, LongTermOutput } from '../../strategy/model/types';
import { GOLD, setDisplaySymbol } from '../../../shared/lib/instrument';
import { readStoredTimezone, storeTimezone } from '../../../shared/lib/time';

const SYMBOL_KEY = 'bkx-signals.symbol';
function readStoredSymbol(): string {
  try {
    return localStorage.getItem(SYMBOL_KEY) || GOLD;
  } catch {
    return GOLD;
  }
}
const initialSymbol = readStoredSymbol();
setDisplaySymbol(initialSymbol);

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

interface MarketState {
  /** The pair the screens show (the socket sends only this one's data). */
  symbol: string;
  setSymbol: (symbol: string) => void;
  instrument: string | null;
  connectionStatus: ConnectionStatus;
  candles: Candle[];
  output: EngineOutput | null;
  /** The long-term (H1) engine: its own candles and output. */
  longTermCandles: Candle[];
  longTermOutput: LongTermOutput | null;
  /** The Fibo QM engine (30m): its own candles and output. */
  fiboQmCandles: Candle[];
  fiboQmOutput: FiboQmOutput | null;
  /** Fibo QM on 1-hour, 4-hour and 5-minute candles, by strategy id. */
  fiboQmVariants: Record<string, { candles: Candle[]; output: FiboQmOutput | null }>;
  srCandles: Candle[];
  srOutput: SrZoneOutput | null;
  zsCandles: Candle[];
  zsOutput: ZonaShamOutput | null;
  tfCandles: Candle[];
  tfOutput: TrendFiboOutput | null;
  kbCandles: Candle[];
  kbOutput: KunlikBiasOutput | null;
  nrCandles: Candle[];
  nrOutput: SnrOutput | null;
  bsCandles: Candle[];
  bsOutput: SnrOutput | null;
  mmCandles: Candle[];
  mmOutput: MmOutput | null;
  bkCandles: Candle[];
  bkOutput: BsOutput | null;
  trfCandles: Candle[];
  trfOutput: TrfOutput | null;
  ztCandles: Candle[];
  ztOutput: ZtOutput | null;
  htCandles: Candle[];
  htOutput: LongTermOutput | null;
  bgCandles: Candle[];
  bgOutput: BgOutput | null;
  t30Candles: Candle[];
  t30Output: T30Output | null;
  sfCandles: Candle[];
  sfOutput: SfOutput | null;
  timezone: string;

  setConnectionStatus: (status: ConnectionStatus) => void;
  setTimezone: (tz: string) => void;
  applySnapshot: (payload: {
    instrument: string;
    candles: Candle[];
    output: EngineOutput | null;
    longTerm?: { candles: Candle[]; output: LongTermOutput | null };
    fiboQm?: { candles: Candle[]; output: FiboQmOutput | null };
    fiboQmVariants?: Record<string, { candles: Candle[]; output: FiboQmOutput | null }>;
    srZone?: { candles: Candle[]; output: SrZoneOutput | null };
    zonaSham?: { candles: Candle[]; output: ZonaShamOutput | null };
    trendFibo?: { candles: Candle[]; output: TrendFiboOutput | null };
    kunlikBias?: { candles: Candle[]; output: KunlikBiasOutput | null };
    snr?: { candles: Candle[]; output: SnrOutput | null };
    biasSnr?: { candles: Candle[]; output: SnrOutput | null };
    monthMid?: { candles: Candle[]; output: MmOutput | null };
    bankSweep?: { candles: Candle[]; output: BsOutput | null };
    trFibo?: { candles: Candle[]; output: TrfOutput | null };
    zonaTroyka?: { candles: Candle[]; output: ZtOutput | null };
    hourlyTroika?: { candles: Candle[]; output: LongTermOutput | null };
    bratGrid?: { candles: Candle[]; output: BgOutput | null };
    troika30?: { candles: Candle[]; output: T30Output | null };
    snrStrategy?: { candles: Candle[]; output: SfOutput | null };
  }) => void;
  applyUpdate: (payload: { output: EngineOutput; candles: Candle[] }) => void;
  applyLongTermUpdate: (payload: { output: LongTermOutput; candles: Candle[] }) => void;
  applyFiboQmUpdate: (payload: { output: FiboQmOutput; candles: Candle[]; strategy?: string }) => void;
  applySrUpdate: (data: { output: SrZoneOutput; candles: Candle[] }) => void;
  applyZsUpdate: (data: { output: ZonaShamOutput; candles: Candle[] }) => void;
  applyTfUpdate: (data: { output: TrendFiboOutput; candles: Candle[] }) => void;
  applyKbUpdate: (data: { output: KunlikBiasOutput; candles: Candle[] }) => void;
  applyNrUpdate: (data: { output: SnrOutput; candles: Candle[] }) => void;
  applyBsUpdate: (data: { output: SnrOutput; candles: Candle[] }) => void;
  applyMmUpdate: (data: { output: MmOutput; candles: Candle[] }) => void;
  applyBkUpdate: (data: { output: BsOutput; candles: Candle[] }) => void;
  applyTrfUpdate: (data: { output: TrfOutput; candles: Candle[] }) => void;
  applyZtUpdate: (data: { output: ZtOutput; candles: Candle[] }) => void;
  applyHtUpdate: (data: { output: LongTermOutput; candles: Candle[] }) => void;
  applyBgUpdate: (data: { output: BgOutput; candles: Candle[] }) => void;
  applyT30Update: (data: { output: T30Output; candles: Candle[] }) => void;
  applySfUpdate: (data: { output: SfOutput; candles: Candle[] }) => void;
}

/** Live engine state only. Trade history/statistics are backed by PostgreSQL — see entities/trade. */
export const useMarketStore = create<MarketState>((set, get) => ({
  symbol: initialSymbol,
  setSymbol: (symbol) => {
    if (symbol === get().symbol) return;
    try {
      localStorage.setItem(SYMBOL_KEY, symbol);
    } catch {
      // not remembered, still applied
    }
    setDisplaySymbol(symbol);
    // The old pair's candles must not flash under the new pair's name while its snapshot is on the way.
    set({ symbol, instrument: null, candles: [], output: null, longTermCandles: [], longTermOutput: null, fiboQmCandles: [], fiboQmOutput: null, fiboQmVariants: {}, srCandles: [], srOutput: null, zsCandles: [], zsOutput: null, tfCandles: [], tfOutput: null, kbCandles: [], kbOutput: null, nrCandles: [], nrOutput: null, bsCandles: [], bsOutput: null, mmCandles: [], mmOutput: null, bkCandles: [], bkOutput: null, trfCandles: [], trfOutput: null, ztCandles: [], ztOutput: null, htCandles: [], htOutput: null, bgCandles: [], bgOutput: null, t30Candles: [], t30Output: null, sfCandles: [], sfOutput: null });
  },
  instrument: null,
  connectionStatus: 'connecting',
  candles: [],
  output: null,
  longTermCandles: [],
  longTermOutput: null,
  fiboQmCandles: [],
  fiboQmOutput: null,
  fiboQmVariants: {},
  srCandles: [],
  srOutput: null,
  zsCandles: [],
  zsOutput: null,
  tfCandles: [],
  tfOutput: null,
  kbCandles: [],
  kbOutput: null,
  nrCandles: [],
  nrOutput: null,
  bsCandles: [],
  bsOutput: null,
  mmCandles: [],
  mmOutput: null,
  bkCandles: [],
  bkOutput: null,
  trfCandles: [],
  trfOutput: null,
  ztCandles: [],
  ztOutput: null,
  htCandles: [],
  htOutput: null,
  bgCandles: [],
  bgOutput: null,
  t30Candles: [],
  t30Output: null,
  sfCandles: [],
  sfOutput: null,
  timezone: readStoredTimezone(),

  setConnectionStatus: (status) => set({ connectionStatus: status }),
  setTimezone: (tz) => {
    storeTimezone(tz);
    set({ timezone: tz });
  },
  applySnapshot: ({ instrument, candles, output, longTerm, fiboQm, srZone, zonaSham, trendFibo, kunlikBias, snr, biasSnr, monthMid, bankSweep, trFibo, zonaTroyka, hourlyTroika, bratGrid, troika30, snrStrategy }) =>
    set({ instrument, candles, output, longTermCandles: longTerm?.candles ?? [], longTermOutput: longTerm?.output ?? null, fiboQmCandles: fiboQm?.candles ?? [], fiboQmOutput: fiboQm?.output ?? null, srCandles: srZone?.candles ?? [], srOutput: srZone?.output ?? null, zsCandles: zonaSham?.candles ?? [], zsOutput: zonaSham?.output ?? null, tfCandles: trendFibo?.candles ?? [], tfOutput: trendFibo?.output ?? null, kbCandles: kunlikBias?.candles ?? [], kbOutput: kunlikBias?.output ?? null, nrCandles: snr?.candles ?? [], nrOutput: snr?.output ?? null, bsCandles: biasSnr?.candles ?? [], bsOutput: biasSnr?.output ?? null, mmCandles: monthMid?.candles ?? [], mmOutput: monthMid?.output ?? null, bkCandles: bankSweep?.candles ?? [], bkOutput: bankSweep?.output ?? null, trfCandles: trFibo?.candles ?? [], trfOutput: trFibo?.output ?? null, ztCandles: zonaTroyka?.candles ?? [], ztOutput: zonaTroyka?.output ?? null, htCandles: hourlyTroika?.candles ?? [], htOutput: hourlyTroika?.output ?? null, bgCandles: bratGrid?.candles ?? [], bgOutput: bratGrid?.output ?? null, t30Candles: troika30?.candles ?? [], t30Output: troika30?.output ?? null, sfCandles: snrStrategy?.candles ?? [], sfOutput: snrStrategy?.output ?? null }),
  applyUpdate: ({ output, candles }) => set({ output, candles }),
  applyLongTermUpdate: ({ output, candles }) => set({ longTermOutput: output, longTermCandles: candles }),
  applyFiboQmUpdate: ({ output, candles, strategy }) =>
    strategy && strategy !== 'FIBO_QM'
      ? set((s) => ({ fiboQmVariants: { ...s.fiboQmVariants, [strategy]: { output, candles } } }))
      : set({ fiboQmOutput: output, fiboQmCandles: candles }),
  applySrUpdate: ({ output, candles }) => set({ srOutput: output, srCandles: candles }),
  applyZsUpdate: ({ output, candles }) => set({ zsOutput: output, zsCandles: candles }),
  applyTfUpdate: ({ output, candles }) => set({ tfOutput: output, tfCandles: candles }),
  applyKbUpdate: ({ output, candles }) => set({ kbOutput: output, kbCandles: candles }),
  applyNrUpdate: ({ output, candles }) => set({ nrOutput: output, nrCandles: candles }),
  applyBsUpdate: ({ output, candles }) => set({ bsOutput: output, bsCandles: candles }),
  applyMmUpdate: ({ output, candles }) => set({ mmOutput: output, mmCandles: candles }),
  applyBkUpdate: ({ output, candles }) => set({ bkOutput: output, bkCandles: candles }),
  applyTrfUpdate: ({ output, candles }) => set({ trfOutput: output, trfCandles: candles }),
  applyZtUpdate: ({ output, candles }) => set({ ztOutput: output, ztCandles: candles }),
  applyHtUpdate: ({ output, candles }) => set({ htOutput: output, htCandles: candles }),
  applyBgUpdate: ({ output, candles }) => set({ bgOutput: output, bgCandles: candles }),
  applyT30Update: ({ output, candles }) => set({ t30Output: output, t30Candles: candles }),
  applySfUpdate: ({ output, candles }) => set({ sfOutput: output, sfCandles: candles }),
}));
