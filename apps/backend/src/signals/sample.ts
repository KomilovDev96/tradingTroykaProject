import { fetchCandles } from '../marketdata/derivClient';
import { entryMessage, type Language, type SignalTrade } from './messages';
import { explainPng } from './explainChart';
import { schemePng } from './entryScheme';
import { signalChart } from './signalChart';

/** A made-up signal at the current price, so the admin sees what a channel will get. It is marked as an example. */
const TIMEFRAME = '5m';
const HEADING = { uz: '🧪 <b>NAMUNA</b> · bu haqiqiy signal emas', ru: '🧪 <b>ПРИМЕР</b> · это не настоящий сигнал' } as const;

export interface SampleInput {
  symbol: string;
  strategy: string;
  language: Language;
  fields: readonly string[];
}

export async function sampleSignal({ symbol, strategy, language, fields }: SampleInput, now = Date.now()) {
  const candles = await fetchCandles(symbol, 300, 40);
  const last = candles.at(-1);
  if (!last) throw new Error('Нет котировок по этой паре');
  // The stop distance follows how much the pair moves right now.
  const risk = (candles.reduce((sum, c) => sum + c.high - c.low, 0) / candles.length) * 3;
  const entry = last.close;
  const trade: SignalTrade = {
    symbol, strategy, direction: 'BUY', status: 'OPEN', result: null, entryPrice: entry, stopLoss: entry - risk,
    takeProfit1: entry + risk, takeProfit2: entry + risk * 2, takeProfit3: entry + risk * 3, targetsHit: 0, exitPrice: null, pnlPoints: null, confirmationTime: now,
  };
  const picture = fields.includes('chart') ? await signalChart(symbol, TIMEFRAME, { ...trade, exitTime: null }, language) : null;
  const why = picture && fields.includes('explain') ? explainPng(trade, language) : null;
  const scheme = picture && fields.includes('explain') ? schemePng(trade, language) : null;
  return { why, scheme, text: `${HEADING[language]}\n\n${entryMessage(trade, language, fields)}`, picture };
}
