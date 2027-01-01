import { analyzeSnr, SF_H1_MS, BG_TIMEFRAME_MS, BS_SWEEP_MEMORY, BS_TIMEFRAME_MS, TRF_TIMEFRAME_MS, trTrendFibo, type SnrAnalysis, DEFAULT_KB_CONFIG, kbBias, detectDaySetup, detectFiboQmSetup, detectScalpCandle, detectSrSetup, findZsZones, tfSignal, zsAtr, FIBO_QM_TIMEFRAME_MS as FIBO_QM_TIMEFRAME_MS_30, SR_TIMEFRAME_MS, type Candle, type FiboQmSetup, type KbBias, type SrSetup, type SrTrendLine, type ZsZone } from '@troyka/strategy-engine';
import { prisma } from '../db/prisma';
import type { TradeDTO } from '../db/tradeRepository';
import { fetchCandles } from './derivClient';
import { tradeWindow } from './tradeWindow';

/**
 * Why a trade was opened, rebuilt for its detail view from the candles of that moment: the same detection the
 * engine used, so the drawing shows what it saw. `candles` are the ones to draw on.
 */
export type EntryReasons =
  | { kind: 'FIBO_QM'; candles: Candle[]; setup: FiboQmSetup }
  | { kind: 'SR_ZONE'; candles: Candle[]; setup: SrSetup }
  | { kind: 'CANDLES'; candles: Candle[]; timeframe: 'M5' | 'H1'; run: number[] }
  | { kind: 'ZONES'; candles: Candle[]; zones: ZsZone[]; zone: ZsZone | null; signalTime: number; pattern: string | null; variant: 'DAY' | 'SCALP' | null; seconds: number }
  | { kind: 'BIAS'; candles: Candle[]; bias: KbBias; signalTime: number }
  | { kind: 'SNR'; candles: Candle[]; analysis: SnrAnalysis; signalTime: number; combined: boolean }
  | ({ kind: 'MARKS' } & Marks)
  | { kind: 'TEXT'; text: string; setup: string | null; confidence: number | null }
  | { kind: 'NONE' };

/** A drawing made of the candles and what the trade row remembers: the signal candle, a sweep, a run, a broken line. */
export interface Marks {
  candles: Candle[];
  seconds: number;
  signalTime: number;
  sweepTime: number | null;
  run: number[];
  line: { from: { time: number; price: number }; to: { time: number; price: number } } | null;
}

const MARKS_STRATEGIES: Record<string, number> = { BANK_SWEEP: BS_TIMEFRAME_MS, TR_FIBO: TRF_TIMEFRAME_MS, BRAT_30: BG_TIMEFRAME_MS, SNR_STRATEGY: SF_H1_MS, ZONA_TROYKA: 300_000 };

async function marksOf(trade: TradeDTO): Promise<EntryReasons> {
  const { symbol, confirmationTime } = trade;
  // The hourly Troika of «Zona + Troyka» is told apart by one extra millisecond in its start time.
  const hourly = trade.strategy === 'ZONA_TROYKA' && trade.movementStartTime % 1000 === 1;
  const signalTime = trade.movementStartTime - (hourly ? 1 : 0);
  const seconds = (hourly ? 3_600_000 : MARKS_STRATEGIES[trade.strategy]!) / 1000;
  const all = (await fetchCandles(symbol, seconds, 500, Math.ceil((confirmationTime + 30 * seconds * 1000) / 1000))).map(only);
  const at = all.findIndex((c) => c.time === signalTime);
  if (at < 0) return { kind: 'NONE' };

  let sweepTime: number | null = null;
  if (trade.strategy === 'BANK_SWEEP') {
    // The row keeps the extreme of the sweep candle's shadow: it is the signal candle or one of the few before it.
    const near = all.slice(Math.max(0, at - BS_SWEEP_MEMORY), at + 1).reverse();
    sweepTime = near.find((c) => Math.abs((trade.direction === 'BUY' ? c.low : c.high) - trade.lowDemand) < 1e-6)?.time ?? null;
  }

  let line: Marks['line'] = null;
  if (trade.strategy === 'TR_FIBO' && at > 0) {
    // The line as it stood just before the breakout candle closed beyond it.
    const found = trTrendFibo(all.slice(0, at));
    const broken = trade.direction === 'BUY' ? found.bearLine : found.bullLine;
    if (broken) line = { from: { time: all[broken.index]!.time, price: broken.price }, to: { time: signalTime, price: broken.price + broken.slope * (at - broken.index) } };
  }

  const run = trade.strategy === 'ZONA_TROYKA' ? all.slice(at, at + 3).map((c) => c.time) : [];
  const from = Math.max(0, Math.min(at - 70, line ? all.findIndex((c) => c.time === line!.from.time) - 5 : at));
  // A SnR level may be traded many candles after it was made: the drawing must reach the entry.
  const entryAt = trade.strategy === 'SNR_STRATEGY' ? all.findIndex((c) => c.time > confirmationTime - seconds * 1000) : -1;
  return { kind: 'MARKS', candles: all.slice(from, Math.max(at + 30, entryAt + 20)), seconds, signalTime, sweepTime, run, line };
}

/** Closed candles up to (and including the one that closed at) a moment. */
async function closedBefore(symbol: string, seconds: number, count: number, moment: number): Promise<Candle[]> {
  const candles = await fetchCandles(symbol, seconds, count, Math.ceil(moment / 1000));
  return candles.filter((c) => c.time + seconds * 1000 <= moment + 2000).map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close }));
}

const only = (c: { time: number; open: number; high: number; low: number; close: number }): Candle => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });

export async function entryReasons(trade: TradeDTO): Promise<EntryReasons> {
  const { symbol, movementStartTime, confirmationTime } = trade;

  if (trade.strategy === 'FIBO_QM' || trade.strategy === 'FIBO_QM_H1' || trade.strategy === 'FIBO_QM_H4' || trade.strategy === 'FIBO_QM_M5') {
    const FIBO_QM_TIMEFRAME_MS = trade.strategy === 'FIBO_QM_H1' ? 3_600_000 : trade.strategy === 'FIBO_QM_H4' ? 14_400_000 : trade.strategy === 'FIBO_QM_M5' ? 300_000 : FIBO_QM_TIMEFRAME_MS_30;
    // movementStartTime is the breaking candle; the imbalance may have completed up to two candles later.
    const closed = await closedBefore(symbol, FIBO_QM_TIMEFRAME_MS / 1000, 600, Math.max(confirmationTime, movementStartTime + 3 * FIBO_QM_TIMEFRAME_MS));
    const index = closed.findIndex((c) => c.time === movementStartTime);
    const setup = index < 0 ? null : detectFiboQmSetup(closed.slice(0, index + 3).slice(-300), index - Math.max(0, index + 3 - 300));
    if (!setup) return { kind: 'NONE' };
    const from = closed.findIndex((c) => c.time >= Math.min(setup.priorHigh.time, setup.priorLow.time));
    return { kind: 'FIBO_QM', candles: closed.slice(Math.max(0, from - 12), index + 12), setup };
  }

  if (MARKS_STRATEGIES[trade.strategy] !== undefined) return marksOf(trade);

  if (trade.strategy === 'SR_ZONE') {
    const closed = await closedBefore(symbol, SR_TIMEFRAME_MS / 1000, 1200, movementStartTime + SR_TIMEFRAME_MS);
    const history = closed.slice(-500);
    const setup = history.at(-1)?.time === movementStartTime ? detectSrSetup(history) : null;
    if (!setup) return { kind: 'NONE' };
    return { kind: 'SR_ZONE', candles: history.slice(-160), setup };
  }

  if (trade.strategy === 'TROYKA' || trade.strategy === 'TROYKA_H1' || trade.strategy === 'HOURLY_TROIKA' || trade.strategy === 'MONTH_MID') {
    const h1 = trade.strategy !== 'TROYKA';
    const seconds = h1 ? 3600 : 300;
    const candles = (await fetchCandles(symbol, seconds, 200, Math.ceil((confirmationTime + 12 * seconds * 1000) / 1000))).map(only);
    const first = candles.findIndex((c) => c.time === movementStartTime);
    if (first < 0) return { kind: 'NONE' };
    return { kind: 'CANDLES', candles: candles.slice(Math.max(0, first - 40)), timeframe: h1 ? 'H1' : 'M5', run: candles.slice(first, first + 3).map((c) => c.time) };
  }

  if (trade.strategy === 'ZONA_SHAM' || trade.strategy === 'TREND_FIBO') {
    // The zones are found again on the 30-minute candles that had closed when the trade was opened.
    const closed = await closedBefore(symbol, 1800, 400, confirmationTime);
    if (closed.length < 40) return { kind: 'NONE' };
    const zones = findZsZones(closed);
    const distance = (z: ZsZone) => (trade.entryPrice > z.top ? trade.entryPrice - z.top : trade.entryPrice < z.bottom ? z.bottom - trade.entryPrice : 0);
    const zone = [...zones].sort((a, b) => distance(a) - distance(b))[0] ?? null;
    // A name is only given when the candle really was the reason: the same side as the trade (a hammer on a SELL would be a lie).
    const dayFound = trade.strategy === 'ZONA_SHAM' ? detectDaySetup(closed.filter((c) => c.time <= movementStartTime), zones) : null;
    const day = dayFound && dayFound.direction === trade.direction ? dayFound : null;
    // The signal candle may also have closed on 5 minutes (Zona + Sham scalp) or on 5 minutes / 4 hours (Trend + Fibo): look there for its name.
    let pattern = day?.pattern ?? null;
    if (!pattern) {
      try {
        const m5 = await closedBefore(symbol, 300, 120, confirmationTime);
        if (trade.strategy === 'ZONA_SHAM') {
          // The engine enters within a minute after the 5m candle closes; a later entry is a zone touch, with no candle behind it.
          const last5 = m5.at(-1);
          const fresh = last5 !== undefined && confirmationTime - (last5.time + 300_000) < 60_000;
          const found = fresh ? detectScalpCandle(m5, zones, zsAtr(closed)) : null;
          if (found && found.direction === trade.direction) pattern = found.pattern;
        }
        else {
          pattern = tfSignal(m5, trade.direction)?.pattern ?? tfSignal(closed, trade.direction)?.pattern ?? null;
          if (!pattern) pattern = tfSignal(await closedBefore(symbol, 14400, 60, confirmationTime), trade.direction)?.pattern ?? null;
        }
      } catch {
        // The name is only an explanation: the drawing stays without it.
      }
    }
    // The drawing uses the candle size of the trade chart above (5 minutes for a scalp), so the two can be compared mark by mark.
    // The zones are still those of the 30-minute candles: they are prices, they stand on any timeframe.
    let drawn: Candle[] = closed.slice(-140);
    let seconds = 1800;
    try {
      const { granularity } = tradeWindow(confirmationTime, trade.exitTime, trade.timeframe, Date.now());
      const fine = (await fetchCandles(symbol, granularity, 160, Math.ceil((confirmationTime + 12 * granularity * 1000) / 1000))).filter((c) => c.time % (granularity * 1000) === 0).map(only); // Deriv's first candle of a window may start off the grid
      if (fine.length >= 40) {
        drawn = fine;
        seconds = granularity;
      }
    } catch {
      // The 30-minute candles stay.
    }
    const price = trade.entryPrice;
    const near = zones.filter((z) => Math.abs((z.top + z.bottom) / 2 - price) <= Math.abs((trade.takeProfit1 ?? price) - price) * 1.2 + 1e-9 || z === zone);
    return { kind: 'ZONES', candles: drawn, zones: near, zone, signalTime: movementStartTime, pattern, variant: trade.strategy === 'ZONA_SHAM' ? (day ? 'DAY' : 'SCALP') : null, seconds };
  }

  if (trade.strategy === 'KUNLIK_BIAS') {
    // The bias is found again from the daily, 1-hour and 15-minute candles that had closed when the trade was opened.
    const [d1, h1, m15] = await Promise.all([
      fetchCandles(symbol, 86400, 30, Math.ceil(confirmationTime / 1000)).then((list) => list.map(only)),
      closedBefore(symbol, 3600, 60, confirmationTime),
      closedBefore(symbol, 900, 300, confirmationTime),
    ]);
    const bias = kbBias(d1, m15, h1, trade.entryPrice, confirmationTime, DEFAULT_KB_CONFIG);
    if (!bias || m15.length < 20) return { kind: 'NONE' };
    return { kind: 'BIAS', candles: m15.slice(-140), bias, signalTime: movementStartTime };
  }

  if (trade.strategy === 'SNR_KVAZIMODO' || trade.strategy === 'BIAS_SNR') {
    // The direction, the level, the sweep and the order block are found again on the candles that had closed at the entry.
    const [d1, h4, h1, m15] = await Promise.all([
      fetchCandles(symbol, 86400, 40, Math.ceil(confirmationTime / 1000)).then((list) => list.map(only)),
      closedBefore(symbol, 14400, 60, confirmationTime),
      closedBefore(symbol, 3600, 120, confirmationTime),
      closedBefore(symbol, 900, 300, confirmationTime),
    ]);
    if (m15.length < 30) return { kind: 'NONE' };
    const combined = trade.strategy === 'BIAS_SNR';
    const analysis = analyzeSnr({ m15, h1, h4, d1, currentPrice: trade.entryPrice, currentTime: confirmationTime, mode: combined ? 'BIAS_SNR' : 'SNR' });
    if (!analysis.candidate) return { kind: 'NONE' };
    return { kind: 'SNR', candles: m15.slice(-140), analysis, signalTime: movementStartTime, combined };
  }

  if (trade.strategy === 'AI_LONG') {
    const plan = await prisma.aiLongPlan.findFirst({ where: { signalId: trade.signalId } });
    return plan ? { kind: 'TEXT', text: plan.thesis, setup: plan.setup, confidence: plan.confidence } : { kind: 'NONE' };
  }
  const analysis = await prisma.aiAnalysis.findFirst({ where: { signalId: trade.signalId, setup: { not: 'postmortem' } }, orderBy: { createdAt: 'asc' } });
  return analysis ? { kind: 'TEXT', text: analysis.analysis, setup: analysis.setup, confidence: analysis.confidence } : { kind: 'NONE' };
}
