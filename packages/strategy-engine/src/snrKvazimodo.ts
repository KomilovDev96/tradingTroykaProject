/**
 * «SNR-Kvazimodo» (fresh level + liquidity sweep + order block) — the anonymous author's lesson turned into exact rules.
 * Pure like the other engines: no I/O, no clocks; the caller carries SnrState between ticks.
 *
 * The four things that must coincide (BUY described, SELL is the exact mirror, done by flipping the prices):
 *  1. Direction of the higher timeframes: the daily AND the 4-hour trend agree (higher highs + higher lows). Otherwise NEUTRAL: no trade.
 *  2. A fresh support level: a swing low of the 1-hour candles that no 1-hour candle has closed under yet (a body break
 *     kills it) and that the wicks have touched at most `touchLimit` times (the 3rd touch usually breaks it).
 *  3. Liquidity sweep + quasimodo: a 15-minute candle pushed under the level with its wick (the stops under it were taken)
 *     and within `returnCandles` candles one closed back above the level (the fake move came first, the real one follows).
 *  4. The order block: the last bearish 15-minute candle before that return. Its 45–50% mark (the middle) must lie between
 *     the sweep extreme and the level + one ATR (so level, OB and the middle agree), and a closed bullish candle must reject it:
 *     its low reached the middle and it closed above it with a real body.
 *  Stop beyond the sweep extreme (`slBufferAtr` ATRs of 15 minutes); target the nearest liquidity above (the closest 1-hour swing
 *     high over the price); at least `minRr` risks, otherwise no trade.
 *  Mode `BIAS_SNR` (the combined strategy): the direction comes from the Daily Bias (`kbBias`: the previous-day sweep, a shadow
 *  that is not too deep) instead of the daily/4-hour trend; everything else (level, sweep, order block, rejection, stop, target)
 *  is the same. An SNR setup against the daily bias is simply not taken.
 *  Left out on purpose (the lesson calls them optional or extra confirmation): quarterly theory, SMT divergence, hand-drawn
 *  trend lines, Fibonacci. One position at a time; no entry while important news is due (the caller says so).
 */
import type { Candle } from './types';
import { DEFAULT_KB_CONFIG, kbBias, type KbBias } from './kunlikBias';
import { zsAtr } from './zonaSham';

export const SNR_M15_MS = 15 * 60 * 1000;
export const SNR_H1_MS = 60 * 60 * 1000;
export const SNR_H4_MS = 4 * SNR_H1_MS;
export const SNR_D1_MS = 24 * SNR_H1_MS;

const FRESH_M15_MS = 30_000;
const MIN_BODY = 0.4;
const SWING_N = 2;
const COOLDOWN_MS = 2 * SNR_H1_MS;

export type SnrDirection = 'BUY' | 'SELL';

export interface SnrConfig {
  /** Wick touches of the level a fresh one may already have (the 3rd touch usually breaks it). */
  touchLimit: number;
  /** The sweep must be this recent (15-minute candles before the signal one). */
  sweepLookback: number;
  /** The return above the level must come within this many candles after the wick went under it. */
  returnCandles: number;
  /** H1 candles looked at for levels. */
  levelAge: number;
  slBufferAtr: number;
  minRr: number;
}

export const DEFAULT_SNR_CONFIG: SnrConfig = { touchLimit: 2, sweepLookback: 12, returnCandles: 3, levelAge: 80, slBufferAtr: 0.2, minRr: 1.5 };

export interface SnrOrderBlock {
  time: number;
  high: number;
  low: number;
  /** The 50% mark of the block: where the entry is looked for. */
  mid: number;
}

/** One level with what the strategy found at it. `stage` counts how many of the checks passed. */
export interface SnrCandidate {
  direction: SnrDirection;
  level: number;
  levelTime: number;
  touches: number;
  sweepExtreme: number | null;
  returnTime: number | null;
  ob: SnrOrderBlock | null;
  target: number | null;
  /** 1 fresh level, 2 sweep + return, 3 order block lines up, 4 rejection candle, 5 reward ≥ minRr. */
  stage: number;
}

export interface SnrSetup {
  direction: SnrDirection;
  signalTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  candidate: SnrCandidate;
}

export interface SnrPosition {
  signalId: string;
  direction: SnrDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  signalTime: number;
  confirmationTime: number;
}

export type SnrPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE';

export interface SnrWatch {
  direction: SnrDirection;
  /** [higher timeframes agree, fresh level, sweep + return, order block lines up, rejection candle, reward ≥ minRr]. */
  done: [boolean, boolean, boolean, boolean, boolean, boolean];
}

export interface SnrAnalysis {
  /** Daily and 4-hour trend: UP / DOWN / null (no clear trend). */
  d1: 'UP' | 'DOWN' | null;
  h4: 'UP' | 'DOWN' | null;
  bias: SnrDirection | null;
  /** The Daily Bias behind the direction (BIAS_SNR only). */
  daily: KbBias | null;
  candidate: SnrCandidate | null;
  watch: SnrWatch;
}

export type SnrEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: SnrPosition }
  | { type: 'POSITION_CLOSED'; signalId: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL'; direction: SnrDirection; entryPrice: number; stopLoss: number; exitPrice: number; exitTime: number; pnlPoints: number };

export interface SnrState {
  activePosition: SnrPosition | null;
  lastM15: number | null;
  lastPrice: number | null;
  lastEntry: { direction: SnrDirection; levelTime: number; time: number } | null;
}

export interface SnrInput {
  currentPrice: number;
  currentTime: number;
  /** 15-minute, 1-hour, 4-hour and daily candles, ascending (the last one may still be forming). */
  m15: Candle[];
  h1: Candle[];
  h4: Candle[];
  d1: Candle[];
  paused?: boolean;
  newsBlocked?: boolean;
  config?: Partial<SnrConfig>;
  /** SNR: direction from the daily + 4-hour trend (default). BIAS_SNR: direction from the Daily Bias. */
  mode?: 'SNR' | 'BIAS_SNR';
}

export interface SnrOutput {
  currentPrice: number;
  phase: SnrPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  newsBlocked: boolean;
  analysis: SnrAnalysis;
  position: SnrPosition | null;
  pnlPoints: number | null;
  riskReward: number | null;
  events: SnrEvent[];
  state: SnrState;
}

export function createSnrState(): SnrState {
  return { activePosition: null, lastM15: null, lastPrice: null, lastEntry: null };
}

const configOf = (input: { config?: Partial<SnrConfig> }): SnrConfig => ({ ...DEFAULT_SNR_CONFIG, ...input.config });
const bearish = (c: Candle) => c.close < c.open;
const closedOf = (candles: Candle[], ms: number, now: number) => candles.filter((c) => c.time + ms <= now);

/** The market turned upside down: a SELL on the real prices is a BUY on these. */
const flipCandle = (c: Candle): Candle => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close });

/* ---------- swings and trend ---------- */

export interface SnrSwing {
  index: number;
  time: number;
  price: number;
}

/** Fractal swing lows (`low`) or highs: lower than `n` candles on each side. */
export function snrSwings(candles: Candle[], kind: 'low' | 'high', n = SWING_N): SnrSwing[] {
  const out: SnrSwing[] = [];
  for (let i = n; i < candles.length - n; i++) {
    const v = kind === 'low' ? candles[i].low : candles[i].high;
    let ok = true;
    for (let k = 1; k <= n && ok; k++) {
      const a = kind === 'low' ? candles[i - k].low : candles[i - k].high;
      const b = kind === 'low' ? candles[i + k].low : candles[i + k].high;
      ok = kind === 'low' ? v < a && v <= b : v > a && v >= b;
    }
    if (ok) out.push({ index: i, time: candles[i].time, price: v });
  }
  return out;
}

/** Higher highs and higher lows = UP, lower ones = DOWN, anything else no trend. */
export function trendOf(candles: Candle[]): 'UP' | 'DOWN' | null {
  const highs = snrSwings(candles, 'high');
  const lows = snrSwings(candles, 'low');
  if (highs.length < 2 || lows.length < 2) return null;
  const [h0, h1] = highs.slice(-2);
  const [l0, l1] = lows.slice(-2);
  if (h1.price > h0.price && l1.price > l0.price) return 'UP';
  if (h1.price < h0.price && l1.price < l0.price) return 'DOWN';
  return null;
}

/* ---------- one direction, in BUY terms ---------- */

/**
 * What the strategy sees at the supports under the price (all candles are closed ones, BUY orientation). The best
 * candidate is the one furthest along the checklist; equal ones go to the nearest level.
 */
export function evaluateBuy(m15: Candle[], h1: Candle[], price: number, config: SnrConfig): { candidate: SnrCandidate | null; setup: Omit<SnrSetup, 'direction' | 'candidate'> | null } {
  const atrH1 = zsAtr(h1);
  const atr15 = zsAtr(m15);
  const last = m15.at(-1);
  if (!last || atr15 <= 0 || atrH1 <= 0 || h1.length < 12) return { candidate: null, setup: null };
  const tol = 0.1 * atrH1;
  const recent = h1.slice(-config.levelAge);
  const supports = snrSwings(recent, 'low');
  const resistances = snrSwings(recent, 'high').filter((s) => s.price > price);
  const target = resistances.length ? Math.min(...resistances.map((s) => s.price)) : null;

  let best: SnrCandidate | null = null;
  let bestSetup: Omit<SnrSetup, 'direction' | 'candidate'> | null = null;
  const from = Math.max(0, m15.length - 1 - config.sweepLookback);

  for (const sw of supports) {
    const after = recent.slice(sw.index + 1);
    // A body that closed under the level killed it (it turned into a resistance).
    if (after.some((c) => c.close < sw.price - tol)) continue;
    const touches = after.filter((c) => c.low <= sw.price + tol).length;
    if (touches > config.touchLimit) continue;
    let localSetup: Omit<SnrSetup, 'direction' | 'candidate'> | null = null;
    const cand: SnrCandidate = { direction: 'BUY', level: sw.price, levelTime: recent[sw.index].time, touches, sweepExtreme: null, returnTime: null, ob: null, target, stage: 1 };

    // 3. the wick under the level and the close back above it within `returnCandles`.
    let k = -1;
    let j = -1;
    for (let a = from; a < m15.length - 1 && j < 0; a++) {
      if (!(m15[a].low < sw.price - 0.02 * atr15)) continue;
      for (let b = a; b <= Math.min(a + config.returnCandles, m15.length - 2); b++) {
        if (m15[b].close > sw.price) {
          k = a;
          j = b;
          break;
        }
      }
    }
    if (j >= 0) {
      cand.sweepExtreme = Math.min(...m15.slice(k, j + 1).map((c) => c.low));
      cand.returnTime = m15[j].time;
      cand.stage = 2;
      // 4. the order block: the last bearish candle before the return, its middle between the extreme and level + ATR.
      let o = -1;
      for (let a = j - 1; a >= Math.max(0, k - 2); a--) {
        if (bearish(m15[a])) {
          o = a;
          break;
        }
      }
      if (o < 0 && bearish(m15[k])) o = k;
      if (o >= 0) {
        const b = m15[o];
        const mid = b.low + 0.5 * (b.high - b.low);
        cand.ob = { time: b.time, high: b.high, low: b.low, mid };
        if (mid >= cand.sweepExtreme && mid <= sw.price + atr15) cand.stage = 3;
      }
      // 5. a closed bullish candle after the return rejected the middle of the block.
      if (cand.stage === 3 && cand.ob && last.time > m15[j].time) {
        const range = last.high - last.low;
        const rejected = last.close > last.open && range > 0 && last.close - last.open >= MIN_BODY * range && last.low <= cand.ob.mid && last.close > cand.ob.mid;
        if (rejected) {
          cand.stage = 4;
          const stopLoss = cand.sweepExtreme - config.slBufferAtr * atr15;
          const risk = price - stopLoss;
          if (target !== null && risk > 0 && target > price && (target - price) / risk >= config.minRr) {
            cand.stage = 5;
            localSetup = { signalTime: last.time, entry: price, stopLoss, takeProfit: target, riskReward: (target - price) / risk };
          }
        }
      }
    }
    if (!best || cand.stage > best.stage || (cand.stage === best.stage && Math.abs(price - cand.level) < Math.abs(price - best.level))) {
      best = cand;
      bestSetup = localSetup;
    }
  }
  return { candidate: best, setup: best && best.stage === 5 ? bestSetup : null };
}

/** Candidate / setup of one direction on the real prices (SELL runs on the flipped ones and is flipped back). */
export function evaluate(direction: SnrDirection, m15: Candle[], h1: Candle[], price: number, config: SnrConfig): { candidate: SnrCandidate | null; setup: SnrSetup | null } {
  if (direction === 'BUY') {
    const r = evaluateBuy(m15, h1, price, config);
    return { candidate: r.candidate, setup: r.setup && r.candidate ? { ...r.setup, direction, candidate: r.candidate } : null };
  }
  const r = evaluateBuy(m15.map(flipCandle), h1.map(flipCandle), -price, config);
  if (!r.candidate) return { candidate: null, setup: null };
  const c = r.candidate;
  const back = (v: number | null) => (v === null ? null : -v);
  const candidate: SnrCandidate = {
    ...c,
    direction,
    level: -c.level,
    sweepExtreme: back(c.sweepExtreme),
    target: back(c.target),
    ob: c.ob ? { time: c.ob.time, high: -c.ob.low, low: -c.ob.high, mid: -c.ob.mid } : null,
  };
  return { candidate, setup: r.setup ? { direction, signalTime: r.setup.signalTime, entry: -r.setup.entry, stopLoss: -r.setup.stopLoss, takeProfit: -r.setup.takeProfit, riskReward: r.setup.riskReward, candidate } : null };
}

const watchOf = (bias: SnrDirection | null, c: SnrCandidate | null): SnrWatch => {
  const stage = c?.stage ?? 0;
  return { direction: bias ?? 'BUY', done: [bias !== null, stage >= 1, stage >= 2, stage >= 3, stage >= 4, stage >= 5] };
};

/** Everything the screens need, without stepping the position. */
export function analyzeSnr(input: SnrInput): SnrAnalysis {
  const config = configOf(input);
  const now = input.currentTime;
  const m15 = closedOf(input.m15, SNR_M15_MS, now);
  const h1 = closedOf(input.h1, SNR_H1_MS, now);
  const d1 = trendOf(closedOf(input.d1, SNR_D1_MS, now));
  const h4 = trendOf(closedOf(input.h4, SNR_H4_MS, now));
  let daily: KbBias | null = null;
  let bias: SnrDirection | null = d1 && d1 === h4 ? (d1 === 'UP' ? 'BUY' : 'SELL') : null;
  if (input.mode === 'BIAS_SNR') {
    daily = kbBias(input.d1, input.m15, h1, input.currentPrice, now, DEFAULT_KB_CONFIG);
    bias = daily && daily.shadowOk ? daily.direction : null;
  }
  const found = bias ? evaluate(bias, m15, h1, input.currentPrice, config) : { candidate: null };
  return { d1, h4, bias, daily, candidate: found.candidate, watch: watchOf(bias, found.candidate) };
}

/* ---------- position ---------- */

export const snrPnl = (position: Pick<SnrPosition, 'direction' | 'entryPrice'>, price: number) => (position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price);

function closedEvent(position: SnrPosition, reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL', price: number, time: number): SnrEvent {
  return { type: 'POSITION_CLOSED', signalId: position.signalId, reason, direction: position.direction, entryPrice: position.entryPrice, stopLoss: position.stopLoss, exitPrice: price, exitTime: time, pnlPoints: snrPnl(position, price) };
}

export function stepSnr(state: SnrState, input: SnrInput): { state: SnrState; output: SnrOutput } {
  const { currentPrice, currentTime } = input;
  const config = configOf(input);
  const newsBlocked = input.newsBlocked ?? false;
  const events: SnrEvent[] = [];
  let { activePosition, lastM15, lastEntry } = state;
  let closedThisTick = false;

  if (activePosition) {
    const buy = activePosition.direction === 'BUY';
    const stopped = buy ? currentPrice <= activePosition.stopLoss : currentPrice >= activePosition.stopLoss;
    const reached = buy ? currentPrice >= activePosition.takeProfit : currentPrice <= activePosition.takeProfit;
    if (stopped || reached) {
      events.push(closedEvent(activePosition, stopped ? 'STOP_LOSS' : 'TAKE_PROFIT', currentPrice, currentTime));
      activePosition = null;
      closedThisTick = true;
    }
  }

  const m15 = closedOf(input.m15, SNR_M15_MS, currentTime);
  const analysis = analyzeSnr(input);

  // Only a candle that closed while we were watching can give an entry: the first tick just remembers where it is.
  const newest = m15.at(-1)?.time ?? null;
  const fresh = lastM15 !== null && newest !== null && newest > lastM15 && currentTime - (newest + SNR_M15_MS) < FRESH_M15_MS;
  if (newest !== null) lastM15 = newest;

  if (!activePosition && !closedThisTick && !input.paused && !newsBlocked && fresh && analysis.bias && m15.length >= 30) {
    const h1 = closedOf(input.h1, SNR_H1_MS, currentTime);
    const found = evaluate(analysis.bias, m15, h1, currentPrice, config).setup;
    const same = lastEntry && found && lastEntry.direction === found.direction && lastEntry.levelTime === found.candidate.levelTime && currentTime - lastEntry.time < COOLDOWN_MS;
    if (found && !same) {
      activePosition = {
        signalId: `${found.signalTime}-${found.direction}`,
        direction: found.direction,
        entryPrice: currentPrice,
        stopLoss: found.stopLoss,
        takeProfit: found.takeProfit,
        signalTime: found.signalTime,
        confirmationTime: currentTime,
      };
      lastEntry = { direction: found.direction, levelTime: found.candidate.levelTime, time: currentTime };
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: activePosition.signalId, position: activePosition });
    }
  }

  const nextState: SnrState = { activePosition, lastM15, lastPrice: currentPrice, lastEntry };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.stopLoss) : 0;
  return {
    state: nextState,
    output: {
      currentPrice,
      phase: activePosition ? (activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE') : 'WAITING',
      signal: activePosition ? activePosition.direction : 'WAIT',
      newsBlocked,
      analysis,
      position: activePosition,
      pnlPoints: activePosition ? snrPnl(activePosition, currentPrice) : null,
      riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit - activePosition.entryPrice) / risk : null,
      events,
      state: nextState,
    },
  };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeSnrPosition(state: SnrState, currentPrice: number, currentTime: number): { state: SnrState; event: SnrEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  return { state: { ...state, activePosition: null }, event: closedEvent(position, 'MANUAL', currentPrice, currentTime) };
}
