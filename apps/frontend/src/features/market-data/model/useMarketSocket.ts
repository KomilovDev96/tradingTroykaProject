import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { BACKEND_WS_URL } from '../../../shared/api/config';
import { useMarketStore } from '../../../entities/market/model/store';

const RECONNECT_DELAY_MS = 2000;

/** Owns the single WebSocket connection to the backend engine and feeds the market store. */
export function useMarketSocket() {
  const applySnapshot = useMarketStore((s) => s.applySnapshot);
  const applyUpdate = useMarketStore((s) => s.applyUpdate);
  const applyLongTermUpdate = useMarketStore((s) => s.applyLongTermUpdate);
  const applyFiboQmUpdate = useMarketStore((s) => s.applyFiboQmUpdate);
  const applySrUpdate = useMarketStore((s) => s.applySrUpdate);
  const applyZsUpdate = useMarketStore((s) => s.applyZsUpdate);
  const applyTfUpdate = useMarketStore((s) => s.applyTfUpdate);
  const applyKbUpdate = useMarketStore((s) => s.applyKbUpdate);
  const applyNrUpdate = useMarketStore((s) => s.applyNrUpdate);
  const applyBsUpdate = useMarketStore((s) => s.applyBsUpdate);
  const applyMmUpdate = useMarketStore((s) => s.applyMmUpdate);
  const applyBkUpdate = useMarketStore((s) => s.applyBkUpdate);
  const applyBgUpdate = useMarketStore((s) => s.applyBgUpdate);
  const applyT30Update = useMarketStore((s) => s.applyT30Update);
  const applySfUpdate = useMarketStore((s) => s.applySfUpdate);
  const applyTrfUpdate = useMarketStore((s) => s.applyTrfUpdate);
  const applyZtUpdate = useMarketStore((s) => s.applyZtUpdate);
  const applyHtUpdate = useMarketStore((s) => s.applyHtUpdate);
  const setConnectionStatus = useMarketStore((s) => s.setConnectionStatus);
  const symbol = useMarketStore((s) => s.symbol);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus('connecting');
      socket = new WebSocket(BACKEND_WS_URL);

      socket.onopen = () => {
        setConnectionStatus('open');
        socketRef.current = socket;
        // A new connection starts on gold: ask for the pair the screens show.
        const wanted = useMarketStore.getState().symbol;
        socket?.send(JSON.stringify({ type: 'select', symbol: wanted }));
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);
        // Data of a pair that is no longer shown (it arrives after the switch) is dropped.
        if (message.symbol !== undefined && message.symbol !== useMarketStore.getState().symbol) return;
        if (message.type === 'snapshot') {
          applySnapshot({
            instrument: message.instrument,
            candles: message.candles ?? [],
            output: message.output ?? null,
            longTerm: message.longTerm,
            fiboQm: message.fiboQm,
            fiboQmVariants: message.fiboQmVariants,
            srZone: message.srZone,
            zonaSham: message.zonaSham,
            trendFibo: message.trendFibo,
            kunlikBias: message.kunlikBias,
            snr: message.snr,
            biasSnr: message.biasSnr,
            monthMid: message.monthMid,
            bankSweep: message.bankSweep,
            trFibo: message.trFibo,
            zonaTroyka: message.zonaTroyka,
            hourlyTroika: message.hourlyTroika,
            bratGrid: message.bratGrid,
            troika30: message.troika30,
            snrStrategy: message.snrStrategy,
          });
        } else if (message.type === 'update') {
          applyUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-long-term') {
          applyLongTermUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-fibo-qm') {
          applyFiboQmUpdate({ output: message.output, candles: message.candles ?? [], strategy: message.strategy });
        } else if (message.type === 'update-sr-zone') {
          applySrUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-zona-sham') {
          applyZsUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-trend-fibo') {
          applyTfUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-kunlik-bias') {
          applyKbUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-snr') {
          applyNrUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-bias-snr') {
          applyBsUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-month-mid') {
          applyMmUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-bank-sweep') {
          applyBkUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-brat-grid') {
          applyBgUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-troika-30') {
          applyT30Update({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-snr-strategy') {
          applySfUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-tr-fibo') {
          applyTrfUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-zona-troyka') {
          applyZtUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'update-hourly-troika') {
          applyHtUpdate({ output: message.output, candles: message.candles ?? [] });
        } else if (message.type === 'trades-changed') {
          // Section 41: dashboard/trade journal refresh automatically, no manual reload.
          queryClient.invalidateQueries({ predicate: (q) => ['open-trades', 'trades', 'stats'].includes(q.queryKey[0] as string) });
        }
      };

      socket.onclose = () => {
        setConnectionStatus('closed');
        if (!cancelled) reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY_MS);
      };

      socket.onerror = () => socket?.close();
    };

    connect();

    return () => {
      cancelled = true;
      socketRef.current = null;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      socket?.close();
    };
  }, [applySnapshot, applyUpdate, applyLongTermUpdate, applyFiboQmUpdate, applySrUpdate, applyZsUpdate, applyTfUpdate, applyKbUpdate, applyNrUpdate, applyBsUpdate, applyMmUpdate, applyBkUpdate, applyBgUpdate, applyT30Update, applySfUpdate, applyTrfUpdate, applyZtUpdate, applyHtUpdate, setConnectionStatus, queryClient]);

  // Switching the pair: tell the server which one to stream.
  useEffect(() => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'select', symbol }));
  }, [symbol]);
}
