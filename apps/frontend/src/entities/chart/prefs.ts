import { create } from 'zustand';

const KEY = 'bkx-signals.chart.trades';

/** Whether the charts draw the trade marks (entry arrows and exit dots). Off by default: they clutter a small chart. */
export const useChartPrefs = create<{ showTrades: boolean; setShowTrades: (on: boolean) => void }>((set) => ({
  showTrades: (() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  })(),
  setShowTrades: (on) => {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* not remembered */
    }
    set({ showTrades: on });
  },
}));
