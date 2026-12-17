import { useMemo } from 'react';
import { TRF_TIMEFRAME_MS, trTrendFibo } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { trFiboMarkers, trFiboMarkup } from '../indicators/TrTrendFibo';
import { TradingChart, type ChartLevel } from '../trading-chart/TradingChart';

/** Candles shown at once and the empty room on the right. */
const SHOWN = 160;
const FUTURE = 10;

/**
 * «TR Trend Fibo» on the live chart: the two trend lines, the BUY / SELL marks of the indicator, and (while there is no open position)
 * the Fibonacci of the last mark. The drawing is counted on the candles on screen, so it fits any timeframe.
 */
export function TrFiboChart({ candles, chartLevels, showFibo }: { candles: Candle[]; chartLevels: ChartLevel[]; showFibo: boolean }) {
  const t = useT();
  const closed = useMemo(() => candles.filter((c) => c.time + TRF_TIMEFRAME_MS <= Date.now()), [candles]);
  const result = useMemo(() => trTrendFibo(closed), [closed]);
  const trade = showFibo ? result.trade : null;
  return (
    <TradingChart
      candles={candles}
      levels={chartLevels}
      markers={trFiboMarkers(result)}
      drawing={trFiboMarkup(result, closed.length - 1, t, showFibo)}
      include={trade ? [trade.stop, trade.tp2] : undefined}
      focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
    />
  );
}
