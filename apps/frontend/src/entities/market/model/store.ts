import { create } from 'zustand';
import type { Candle, EngineOutput, FiboQmOutput, LongTermOutput } from '../../strategy/model/types';
import { readStoredTimezone, storeTimezone } from '../../../shared/lib/time';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

interface MarketState {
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
  timezone: string;

  setConnectionStatus: (status: ConnectionStatus) => void;
  setTimezone: (tz: string) => void;
  applySnapshot: (payload: {
    instrument: string;
    candles: Candle[];
    output: EngineOutput | null;
    longTerm?: { candles: Candle[]; output: LongTermOutput | null };
    fiboQm?: { candles: Candle[]; output: FiboQmOutput | null };
  }) => void;
  applyUpdate: (payload: { output: EngineOutput; candles: Candle[] }) => void;
  applyLongTermUpdate: (payload: { output: LongTermOutput; candles: Candle[] }) => void;
  applyFiboQmUpdate: (payload: { output: FiboQmOutput; candles: Candle[] }) => void;
}

/** Live engine state only. Trade history/statistics are backed by PostgreSQL — see entities/trade. */
export const useMarketStore = create<MarketState>((set) => ({
  instrument: null,
  connectionStatus: 'connecting',
  candles: [],
  output: null,
  longTermCandles: [],
  longTermOutput: null,
  fiboQmCandles: [],
  fiboQmOutput: null,
  timezone: readStoredTimezone(),

  setConnectionStatus: (status) => set({ connectionStatus: status }),
  setTimezone: (tz) => {
    storeTimezone(tz);
    set({ timezone: tz });
  },
  applySnapshot: ({ instrument, candles, output, longTerm, fiboQm }) =>
    set({ instrument, candles, output, longTermCandles: longTerm?.candles ?? [], longTermOutput: longTerm?.output ?? null, fiboQmCandles: fiboQm?.candles ?? [], fiboQmOutput: fiboQm?.output ?? null }),
  applyUpdate: ({ output, candles }) => set({ output, candles }),
  applyLongTermUpdate: ({ output, candles }) => set({ longTermOutput: output, longTermCandles: candles }),
  applyFiboQmUpdate: ({ output, candles }) => set({ fiboQmOutput: output, fiboQmCandles: candles }),
}));
