import { createFiboQmState, FIBO_QM_TIMEFRAME_MS, stepFiboQm, type Candle, type FiboQmEvent, type FiboQmState } from '@troyka/strategy-engine';
import { buildSignalId, closeTradeByStopLoss, closeTradeByTakeProfit, markTargetsHit, moveStopLoss } from '../db/tradeRepository';
import { fetchCandles, type RemoteCandle } from '../marketdata/derivClient';
import { persistFiboQmSignal, type FiboQmRunner } from './fiboQmRunner';
import type { EngineRunnerConfig } from './runner';

const M1_SECONDS = 60;
const M30_SECONDS = FIBO_QM_TIMEFRAME_MS / 1000;
const M1_MS = 60_000;
/** Deriv's limit per history request. */
const MAX_COUNT = 5000;
/** A history window with no trading (weekend, holiday): look this much further back. */
const EMPTY_STEP_SECONDS = 12 * 3600;
/** Same trailing window the live candle store keeps. */
const WINDOW = 500;
/** How far back a replay may start. */
export const FIBO_QM_REPLAY_MAX_DAYS = 31;

export interface FiboQmReplaySummary {
  from: number;
  to: number;
  setups: number;
  entries: number;
  closed: number;
  /** Where the replay handed over to the live engine. */
  phase: FiboQmState['phase'];
}

export class FiboQmReplayError extends Error {
  constructor(readonly code: 'FIBO_QM_POSITION_OPEN' | 'NO_HISTORY') {
    super(code);
  }
}

/**
 * M1 candles from `from` up to now, oldest first. Deriv answers about a day of minutes before `end` per request and
 * refuses a window with no trading at all (a weekend): page backwards, stepping over empty windows.
 */
export async function fetchMinutes(symbol: string, from: number): Promise<RemoteCandle[]> {
  let out: RemoteCandle[] = [];
  let end: number | undefined;
  for (let page = 0; page < 200 && (end === undefined || end * 1000 > from); page++) {
    let batch: RemoteCandle[];
    try {
      batch = await fetchCandles(symbol, M1_SECONDS, MAX_COUNT, end);
    } catch {
      end = (end ?? Math.floor(Date.now() / 1000)) - EMPTY_STEP_SECONDS;
      continue;
    }
    const older = out.length ? batch.filter((c) => c.time < out[0].time) : batch;
    if (older.length === 0) {
      end = (end ?? Math.floor(Date.now() / 1000)) - EMPTY_STEP_SECONDS;
      continue;
    }
    out = [...older, ...out];
    end = Math.floor(older[0].time / 1000) - 1;
  }
  return out.filter((c) => c.time >= from);
}

/**
 * Prices one minute candle walks through: open → the nearer extreme → the other → close, with an extra tick at every
 * level (entry, stop, targets) crossed on the way, so the engine fills at the level as it would on live ticks.
 */
function pathOf(c: Candle, levels: number[]): number[] {
  const bull = c.close >= c.open;
  const corners = bull ? [c.open, c.low, c.high, c.close] : [c.open, c.high, c.low, c.close];
  const path = [corners[0]];
  for (let k = 1; k < corners.length; k++) {
    const a = corners[k - 1];
    const b = corners[k];
    const crossed = levels.filter((x) => (b > a ? x > a && x < b : x < a && x > b)).sort((x, y) => (b > a ? x - y : y - x));
    path.push(...crossed, b);
  }
  return path;
}

function levelsOf(state: FiboQmState): number[] {
  const out: number[] = [];
  if (state.pending) out.push(state.pending.entries.main, state.pending.stopLoss);
  const p = state.activePosition;
  if (p) out.push(p.stopLoss, p.takeProfit1, p.takeProfit2, p.entryPrice);
  return out;
}

/**
 * Plays the engine over `minutes` with the 30m history `m30` (both oldest first), as the live runner would have seen it,
 * from a fresh state. Pure: returns the events in order with their times, the number of setups armed and the final state.
 */
export function playFiboQm(m30: Candle[], minutes: Candle[]): { state: FiboQmState; events: { time: number; event: FiboQmEvent }[]; setups: number } {
  let state = createFiboQmState();
  const events: { time: number; event: FiboQmEvent }[] = [];
  let setups = 0;
  let closedIndex = 0; // m30[0 .. closedIndex) are closed at the current minute
  /** The forming 30m candle before the current minute (null at the start of a bucket). */
  let forming: Candle | null = null;
  let lastBucket = -1;

  for (const minute of minutes) {
    const bucket = Math.floor(minute.time / FIBO_QM_TIMEFRAME_MS) * FIBO_QM_TIMEFRAME_MS;
    while (closedIndex < m30.length && m30[closedIndex].time + FIBO_QM_TIMEFRAME_MS <= minute.time) closedIndex++;
    const prior: Candle | null = forming !== null && forming.time === bucket ? (forming as Candle) : null;
    forming = prior
      ? { ...prior, high: Math.max(prior.high, minute.high), low: Math.min(prior.low, minute.low), close: minute.close }
      : { time: bucket, open: minute.open, high: minute.high, low: minute.low, close: minute.close };

    // Nothing can happen inside a minute that touches no level of the setup or position, except a candle closing.
    const levels = levelsOf(state);
    const touches = levels.some((x) => x >= minute.low && x <= minute.high);
    if (bucket === lastBucket && !touches && state.lastClosedCandleTime !== null) continue;
    lastBucket = bucket;

    const closed = m30.slice(Math.max(0, closedIndex - WINDOW), closedIndex);
    const path = touches ? pathOf(minute, levels) : [minute.open];
    let runHigh = minute.open;
    let runLow = minute.open;
    for (let k = 0; k < path.length; k++) {
      const price = path[k];
      const time = minute.time + Math.floor((k * M1_MS) / path.length);
      runHigh = Math.max(runHigh, price);
      runLow = Math.min(runLow, price);
      // The forming 30m candle as it stood at this tick: its part before this minute plus the minute so far.
      const live: Candle = prior
        ? { time: bucket, open: prior.open, high: Math.max(prior.high, runHigh), low: Math.min(prior.low, runLow), close: price }
        : { time: bucket, open: minute.open, high: runHigh, low: runLow, close: price };
      const before = state.pending?.signalId;
      const result = stepFiboQm(state, { currentPrice: price, currentTime: time, candles: [...closed, live] });
      state = result.state;
      if (state.pending && state.pending.signalId !== before) setups++;
      for (const event of result.output.events) events.push({ time, event });
    }
  }
  return { state, events, setups };
}

/**
 * «Включить с даты»: plays the Fibo QM engine over Deriv's history from `from` until now, exactly as the live runner
 * would have played it, and writes every entry, TP1 and close for `accountIds` with the times they happened.
 * Then the live engine continues from where the past ended (a setup still waiting, or the position still open).
 * Refused while the live engine holds a position: two positions of one strategy would collide.
 */
export async function replayFiboQm(runner: FiboQmRunner, config: EngineRunnerConfig, from: number, accountIds: string[]): Promise<FiboQmReplaySummary> {
  if (runner.getState().activePosition) throw new FiboQmReplayError('FIBO_QM_POSITION_OPEN');

  const now = Date.now();
  const m30Count = Math.min(MAX_COUNT, Math.ceil((now - from) / FIBO_QM_TIMEFRAME_MS) + WINDOW + 200);
  const m30 = (await fetchCandles(config.symbol, M30_SECONDS, m30Count)).map(({ time, open, high, low, close }) => ({ time, open, high, low, close }));
  const minutes = await fetchMinutes(config.symbol, from);
  if (minutes.length === 0 || m30.length === 0) throw new FiboQmReplayError('NO_HISTORY');

  return runner.exclusive(async () => {
    if (runner.getState().activePosition) throw new FiboQmReplayError('FIBO_QM_POSITION_OPEN');
    const played = playFiboQm(m30, minutes);
    const summary: FiboQmReplaySummary = { from, to: minutes[minutes.length - 1].time + M1_MS, setups: played.setups, entries: 0, closed: 0, phase: played.state.phase };

    let openSignal: string | null = null;
    for (const { time, event } of played.events) {
      if (event.type === 'SIGNAL_CONFIRMED') {
        const p = event.position;
        openSignal = buildSignalId(config.strategy, config.symbol, p.signalTime, p.direction);
        await persistFiboQmSignal(config, p, time, accountIds, p.confirmationTime);
        summary.entries++;
      } else if (event.type === 'TARGET_HIT' && openSignal) {
        await markTargetsHit(openSignal, event.target);
        await moveStopLoss(openSignal, event.stopLoss, 1);
      } else if (event.type === 'POSITION_CLOSED' && event.reason !== 'MANUAL' && openSignal) {
        if (event.reason === 'TAKE_PROFIT') await closeTradeByTakeProfit(openSignal, event.exitPrice, event.exitTime, event.pnlPoints);
        else await closeTradeByStopLoss(openSignal, event.exitPrice, event.exitTime, event.pnlPoints);
        summary.closed++;
        openSignal = null;
      }
    }
    const state = played.state;
    runner.adoptState(state, openSignal);
    summary.phase = state.phase;
    return summary;
  });
}
