import { fiboQmNextProgress } from '@troyka/strategy-engine';
import { useMarketStore } from '../../market/model/store';
import { useOpenTradesQuery, useSelectedSymbol, useTradesQuery } from '../../trade/api/queries';
import { FIBO_QM, FIBO_QM_NATIVE, type StrategyId } from './types';

const NATIVE_MS = { M5: 300_000, M30: 1_800_000, H1: 3_600_000, H4: 14_400_000 } as const;

/** The engine output and candles of one Fibo QM variant (30 minutes, 1 hour, 4 hours or 5 minutes). */
export function useFiboQmData(strategy: StrategyId = FIBO_QM) {
  const main = useMarketStore((s) => s.fiboQmOutput);
  const mainCandles = useMarketStore((s) => s.fiboQmCandles);
  const variant = useMarketStore((s) => s.fiboQmVariants[strategy]);
  return strategy === FIBO_QM ? { output: main, candles: mainCandles } : { output: variant?.output ?? null, candles: variant?.candles ?? [] };
}

/**
 * What of the newest Fibo QM setup is still worth showing. Once it is over (target, stop, breakeven, level 0
 * before the entry, or this account closed it by hand) it leaves the chart and the screen follows the next one.
 */
export function useFiboQmView(strategy: StrategyId = FIBO_QM) {
  const { output, candles } = useFiboQmData(strategy);
  const symbol = useSelectedSymbol();
  const mine = useOpenTradesQuery(strategy).data?.[0] ?? null;
  const closed = useTradesQuery({ strategy, closedOnly: true }).data;
  const analysis = output?.analysis;
  const latest = analysis?.setup ?? null;
  const finished =
    !!latest &&
    mine?.movementStartTime !== latest.signalCandle.time &&
    (!!analysis?.exit || !!analysis?.invalidated || !!closed?.some((x) => x.symbol === symbol && x.movementStartTime === latest.signalCandle.time));
  return {
    setup: finished ? null : latest,
    progress: finished && candles.length > 0 ? fiboQmNextProgress(candles, candles[candles.length - 1]!.time, NATIVE_MS[FIBO_QM_NATIVE[strategy] ?? 'M30']) : (analysis?.progress ?? null),
  };
}
