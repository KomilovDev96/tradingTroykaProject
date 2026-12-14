import { fiboQmNextProgress } from '@troyka/strategy-engine';
import { useMarketStore } from '../../market/model/store';
import { useOpenTradesQuery, useSelectedSymbol, useTradesQuery } from '../../trade/api/queries';
import { FIBO_QM } from './types';

/**
 * What of the newest Fibo QM setup is still worth showing. Once it is over (target, stop, breakeven, level 0
 * before the entry, or this account closed it by hand) it leaves the chart and the screen follows the next one.
 */
export function useFiboQmView() {
  const output = useMarketStore((s) => s.fiboQmOutput);
  const candles = useMarketStore((s) => s.fiboQmCandles);
  const symbol = useSelectedSymbol();
  const mine = useOpenTradesQuery(FIBO_QM).data?.[0] ?? null;
  const closed = useTradesQuery({ strategy: FIBO_QM, closedOnly: true }).data;
  const analysis = output?.analysis;
  const latest = analysis?.setup ?? null;
  const finished =
    !!latest &&
    mine?.movementStartTime !== latest.signalCandle.time &&
    (!!analysis?.exit || !!analysis?.invalidated || !!closed?.some((x) => x.symbol === symbol && x.movementStartTime === latest.signalCandle.time));
  return {
    setup: finished ? null : latest,
    progress: finished && candles.length > 0 ? fiboQmNextProgress(candles, candles[candles.length - 1]!.time) : (analysis?.progress ?? null),
  };
}
