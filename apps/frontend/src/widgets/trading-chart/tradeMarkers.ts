import type { TradeDTO } from '../../entities/trade/model/types';
import { pointsText } from '../../shared/lib/instrument';
import type { ChartMarker } from './TradingChart';

const GREEN = '#26a69a';
const RED = '#ef5350';
const BLUE = '#2f7bff';

/** Start of the window the chart marks cover (7 days, rounded to the hour so the query key stays stable between renders). */
export const markersFrom = () => Math.floor((Date.now() - 7 * 86_400_000) / 3_600_000) * 3_600_000;

/** Entry arrow and exit dot for each trade (the exit shows the result in points of the pair). */
export function tradeMarkers(trades: TradeDTO[]): ChartMarker[] {
  const out: ChartMarker[] = [];
  for (const trade of trades) {
    const buy = trade.direction === 'BUY';
    out.push({
      time: trade.confirmationTime,
      position: buy ? 'belowBar' : 'aboveBar',
      shape: buy ? 'arrowUp' : 'arrowDown',
      color: buy ? GREEN : RED,
      text: trade.direction,
    });
    if (trade.exitTime !== null && trade.exitTime !== undefined) {
      const pnl = trade.pnlPoints ?? 0;
      out.push({
        time: trade.exitTime,
        position: buy ? 'aboveBar' : 'belowBar',
        shape: 'circle',
        color: pnl > 0 ? GREEN : pnl < 0 ? RED : BLUE,
        text: pointsText(pnl, trade.symbol, true),
      });
    }
  }
  return out;
}
