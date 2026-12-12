import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, sendJson } from '../../../shared/api/httpClient';
import { registerInstruments } from '../../../shared/lib/instrument';

export type InstrumentKind = 'metal' | 'forex' | 'crypto' | 'index';

export interface InstrumentDTO {
  /** Deriv symbol, e.g. cryBTCUSD. */
  id: string;
  name: string;
  kind: InstrumentKind;
  pointSize: number;
  decimals: number;
  alwaysOpen: boolean;
  enabled: boolean;
  /** The trading engine runs on it now. */
  live: boolean;
  /** The main instrument: always on. */
  main: boolean;
}

const KEY = ['instruments'] as const;

/** Everyone gets the switched-on instruments; the super admin gets the whole catalog. */
export function useInstrumentsQuery() {
  return useQuery({ queryKey: KEY, queryFn: async () => {
      const list = (await getJson<{ instruments: InstrumentDTO[] }>('/api/instruments')).instruments;
      registerInstruments(list);
      return list;
    }, staleTime: 30_000 });
}

export function useSetInstrumentEnabled() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; enabled: boolean }) => sendJson('PUT', `/api/instruments/${v.id}/enabled`, { enabled: v.enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
