/**
 * «Fibo QM» — QM + FIBO + OB + IMB + LIQUIDITY, built from the "Brokers Killers" video lesson
 * (XAUUSD, 30-minute chart). Pure like the other engines: no I/O, no clocks; the caller carries
 * FiboQmState between ticks. Separate from the Troika / AI strategies — it shares nothing with them.
 *
 * What the lesson teaches (BUY; SELL is the exact mirror):
 *  - Context: classic structure + internal structure break. Price sits below an "old high" (eski
 *    maksimum, the last swing high). A Lower-Low is printed first, then ONE candle breaks the old
 *    high with its body — that is the SIGNAL candle and the structure turns bullish (Quasimodo).
 *  - Fibonacci is drawn on the signal candle: level 1 = the body edge, level 0 = the candle's low
 *    shadow (in the lesson's chart 1.618 sits ABOVE the box, 0.236…0.786 inside it).
 *  - Five entries: (1) zone 1 = body edge (the main entry), (2) fib 0.5, (3) fib 0.618 (golden zone
 *    0.5–0.618), (4) IMB = the gap between the high of candle 1 and the low of candle 3 of the 3-candle
 *    impulse, (5) OB = signal candle's max shadow … min body (fib 0.5/0.618/0.786 on it; manipulation
 *    often reaches 0.786). Entries 2/3 must sit above the old high (it turns into support).
 *  - Exit: "GARANT TP" = extension 1.618 (price has to reach it), "PROGNOZ TP" = extension 2.618.
 *
 * PROJECT ASSUMPTIONS (NOT stated in the lesson, chosen here and documented in the UI):
 *  - Stop Loss = the signal candle's low shadow (fib level 0) minus FIBO_QM_SL_BUFFER_POINTS.
 *  - After TP1 (1.618) the stop moves to breakeven (the entry).
 *  - The tracked position enters at the main entry (zone 1 = signal candle close). Entries 2–5 are
 *    additional scale-in levels shown on the chart; they are not tracked in P&L.
 *  - Swing highs/lows are fractal pivots of FIBO_QM_SWING_STRENGTH candles on each side.
 *  - "Entries 2/3 above the old high" is enforced on the deepest one (0.5); otherwise no signal.
 */
import type { Candle } from './types';

export const FIBO_QM_TIMEFRAME_MS = 30 * 60 * 1000;
export const FIBO_QM_SWING_STRENGTH = 2;
/** The lesson names no stop size; one price point beyond the signal candle's shadow (e.g. $1 on gold). */
export const FIBO_QM_SL_BUFFER_POINTS = 1;
/** The old high must be this recent (candles) — an ancient level is not "the last formed maximum". */
export const FIBO_QM_MAX_OLD_LEVEL_AGE = 80;
/** How many of the latest closed candles are searched for a setup to display. */
export const FIBO_QM_SIGNAL_WINDOW = 12;

/** Fibonacci levels of the lesson, measured from the signal candle's shadow (0) to its body edge (1). */
export const FIBO_QM_LEVELS = { golden50: 0.5, golden618: 0.618, deep786: 0.786, tp1: 1.618, tp2: 2.618 } as const;

export type FiboQmPhase = 'WAITING' | 'BUY_ACTIVE' | 'SELL_ACTIVE' | 'STOP_LOSS_HIT' | 'TAKE_PROFIT_HIT' | 'CLOSED';

export interface FiboQmSwing {
  index: number;
  time: number;
  price: number;
}

export interface FiboQmZone {
  /** Upper and lower price of the zone. */
  top: number;
  bottom: number;
}

export interface FiboQmOrderBlock extends FiboQmZone {
  /** Fib on the OB measured from the side price enters first (top for BUY, bottom for SELL). */
  fib50: number;
  fib618: number;
  fib786: number;
}

export type FiboQmRejectReason = 'ENTRY_BELOW_OLD_LEVEL';

export interface FiboQmSetup {
  signalId: string;
  direction: 'BUY' | 'SELL';
  /** The old high (BUY) / old low (SELL) that the signal candle broke. */
  oldLevel: number;
  oldLevelTime: number;
  /** The Lower-Low (BUY) / Higher-High (SELL) printed before the break — the Quasimodo's extreme. */
  qmExtreme: number;
  signalCandle: Candle;
  /** Fib 0 = the signal candle's shadow, fib 1 = its body edge. */
  fibZero: number;
  fibOne: number;
  /** Fib level → price. */
  levels: { l0: number; l50: number; l618: number; l786: number; l1: number; tp1: number; tp2: number };
  entries: {
    /** 1) zone 1 = body edge, the main entry. */
    zone1: number;
    /** 2) fib 0.5 */
    fib50: number;
    /** 3) fib 0.618 */
    fib618: number;
    /** 4) imbalance (FVG) of the 3-candle impulse; null until it exists. */
    imb: FiboQmZone | null;
    /** 5) order block. */
    ob: FiboQmOrderBlock;
  };
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  /** false when the rules reject the setup (entries 2/3 not above the old high): shown, never traded. */
  valid: boolean;
  rejectReason: FiboQmRejectReason | null;
}

export interface FiboQmPosition {
  signalId: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  initialStopLoss: number;
  stopLoss: number;
  /** 0 = initial stop, 1 = stop at breakeven (after TP1). */
  stage: 0 | 1;
  /** 0 or 1 (TP2 closes the position). */
  targetsHit: 0 | 1;
  takeProfit1: number;
  takeProfit2: number;
  /** Open time of the signal candle. */
  signalTime: number;
  oldLevel: number;
  fibZero: number;
  fibOne: number;
  confirmationTime: number;
}

export interface FiboQmState {
  phase: FiboQmPhase;
  activePosition: FiboQmPosition | null;
  lastClosedCandleTime: number | null;
}

export type FiboQmStructure = 'BULLISH' | 'BEARISH' | 'RANGE';

export interface FiboQmAnalysis {
  structure: FiboQmStructure;
  lastSwingHigh: FiboQmSwing | null;
  lastSwingLow: FiboQmSwing | null;
  /** The newest signal found among the latest closed candles (possibly rejected, see `valid`). */
  setup: FiboQmSetup | null;
  /** Which of the 5 entries price has already touched since the signal candle: [zone1, 0.5, 0.618, IMB, OB]. */
  entriesTouched: [boolean, boolean, boolean, boolean, boolean] | null;
}

export type FiboQmEvent =
  | { type: 'SIGNAL_CONFIRMED'; signalId: string; position: FiboQmPosition; setup: FiboQmSetup }
  | { type: 'STOP_LOSS_MOVED'; signalId: string; stage: 1; previousStopLoss: number; stopLoss: number }
  | { type: 'TARGET_REACHED'; signalId: string; target: 1; price: number }
  | {
      type: 'POSITION_CLOSED';
      signalId: string;
      reason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'MANUAL';
      direction: 'BUY' | 'SELL';
      entryPrice: number;
      stopLoss: number;
      exitPrice: number;
      exitTime: number;
      pnlPoints: number;
    };

export interface FiboQmInput {
  currentPrice: number;
  currentTime: number;
  /** 30-minute candles, ascending, open times aligned to the half hour (the last one may still be forming). */
  candles: Candle[];
  paused?: boolean;
}

export interface FiboQmOutput {
  currentPrice: number;
  phase: FiboQmPhase;
  signal: 'WAIT' | 'BUY' | 'SELL';
  paused: boolean;
  analysis: FiboQmAnalysis;
  position: FiboQmPosition | null;
  pnlPoints: number | null;
  /** Reward:risk of TP2 from the initial stop. */
  riskReward: number | null;
  events: FiboQmEvent[];
  state: FiboQmState;
}

export function createFiboQmState(): FiboQmState {
  return { phase: 'WAITING', activePosition: null, lastClosedCandleTime: null };
}

/* ---------- swings ---------- */

/** Fractal pivots: a candle whose high (low) beats `strength` candles on both sides. Only pivots confirmed by `lastIndex`. */
function swingPoints(candles: Candle[], lastIndex: number, kind: 'high' | 'low', strength = FIBO_QM_SWING_STRENGTH): FiboQmSwing[] {
  const out: FiboQmSwing[] = [];
  for (let j = strength; j + strength <= lastIndex; j++) {
    const v = candles[j][kind];
    let pivot = true;
    for (let m = 1; m <= strength && pivot; m++) {
      if (kind === 'high' ? !(v > candles[j - m].high && v > candles[j + m].high) : !(v < candles[j - m].low && v < candles[j + m].low)) pivot = false;
    }
    if (pivot) out.push({ index: j, time: candles[j].time, price: v });
  }
  return out;
}

/** Mirror a candle series (prices negated, high/low swapped) so SELL is detected by the BUY code. */
function mirror(candles: Candle[]): Candle[] {
  return candles.map((c) => ({ time: c.time, open: -c.open, high: -c.low, low: -c.high, close: -c.close }));
}

interface BuyBreak {
  oldLevel: FiboQmSwing;
  qmExtreme: number;
}

/**
 * BUY-space detection for candle `i`: a bullish candle whose body is the FIRST to close above the last
 * swing high (the old high), after a Lower-Low (Quasimodo) printed below the swing low that preceded it.
 */
function findBuyBreak(candles: Candle[], i: number): BuyBreak | null {
  const signal = candles[i];
  if (i < 2 * FIBO_QM_SWING_STRENGTH + 2 || signal.close <= signal.open) return null;
  const highs = swingPoints(candles, i - 1, 'high');
  const lows = swingPoints(candles, i - 1, 'low');
  for (let h = highs.length - 1; h >= 0; h--) {
    const old = highs[h];
    if (i - old.index > FIBO_QM_MAX_OLD_LEVEL_AGE) break;
    if (!(signal.close > old.price && candles[i - 1].close <= old.price)) continue;
    // Price must have stayed below the old high (by close) since it formed: a pure first break.
    let intact = true;
    for (let m = old.index + 1; m < i; m++) if (candles[m].close > old.price) intact = false;
    if (!intact) continue;
    const priorLow = [...lows].reverse().find((l) => l.index < old.index);
    if (!priorLow) continue;
    let qmExtreme = Infinity;
    for (let m = old.index + 1; m <= i; m++) qmExtreme = Math.min(qmExtreme, candles[m].low);
    if (qmExtreme < priorLow.price) return { oldLevel: old, qmExtreme };
  }
  return null;
}

/**
 * The 3-candle impulse imbalance (FVG): gap between candle 1's max shadow and candle 3's min shadow (BUY).
 * The signal candle is candle 2 (window i-1…i+1) or candle 1 (window i…i+2); needs those candles to be closed.
 */
function findImbalance(candles: Candle[], i: number, direction: 'BUY' | 'SELL'): FiboQmZone | null {
  for (const start of [i - 1, i]) {
    const c1 = candles[start];
    const c3 = candles[start + 2];
    if (!c1 || !c3) continue;
    if (direction === 'BUY' && c3.low > c1.high) return { top: c3.low, bottom: c1.high };
    if (direction === 'SELL' && c3.high < c1.low) return { top: c1.low, bottom: c3.high };
  }
  return null;
}

/** Setup for the signal candle `i` of CLOSED `candles` (later closed candles only feed the imbalance), or null. */
export function detectFiboQmSetup(candles: Candle[], i: number): FiboQmSetup | null {
  const signal = candles[i];
  if (!signal) return null;
  let direction: 'BUY' | 'SELL' = 'BUY';
  let found = findBuyBreak(candles, i);
  let oldLevelPrice = found?.oldLevel.price;
  let qmExtreme = found?.qmExtreme;
  if (!found) {
    const sell = findBuyBreak(mirror(candles), i);
    if (!sell) return null;
    direction = 'SELL';
    found = sell;
    oldLevelPrice = -sell.oldLevel.price;
    qmExtreme = -sell.qmExtreme;
  }
  const oldLevel = found.oldLevel;
  const sign = direction === 'BUY' ? 1 : -1;

  const fibZero = direction === 'BUY' ? signal.low : signal.high;
  const fibOne = signal.close;
  const level = (x: number) => fibZero + x * (fibOne - fibZero);
  const bodyLow = Math.min(signal.open, signal.close);
  const bodyHigh = Math.max(signal.open, signal.close);
  // OB = the signal candle's max shadow … min body (mirrored for SELL).
  const obTop = direction === 'BUY' ? signal.high : bodyHigh;
  const obBottom = direction === 'BUY' ? bodyLow : signal.low;
  const obSpan = obTop - obBottom;
  const fromEdge = (x: number) => (direction === 'BUY' ? obTop - x * obSpan : obBottom + x * obSpan);

  const levels = {
    l0: fibZero,
    l50: level(FIBO_QM_LEVELS.golden50),
    l618: level(FIBO_QM_LEVELS.golden618),
    l786: level(FIBO_QM_LEVELS.deep786),
    l1: fibOne,
    tp1: level(FIBO_QM_LEVELS.tp1),
    tp2: level(FIBO_QM_LEVELS.tp2),
  };
  // Entries 2/3 must be above the old high (below the old low for SELL): check the deepest, 0.5.
  const valid = sign * (levels.l50 - (oldLevelPrice as number)) >= 0;

  return {
    signalId: `${signal.time}-${direction}`,
    direction,
    oldLevel: oldLevelPrice as number,
    oldLevelTime: oldLevel.time,
    qmExtreme: qmExtreme as number,
    signalCandle: signal,
    fibZero,
    fibOne,
    levels,
    entries: {
      zone1: fibOne,
      fib50: levels.l50,
      fib618: levels.l618,
      imb: findImbalance(candles, i, direction),
      ob: { top: obTop, bottom: obBottom, fib50: fromEdge(0.5), fib618: fromEdge(0.618), fib786: fromEdge(0.786) },
    },
    stopLoss: fibZero - sign * FIBO_QM_SL_BUFFER_POINTS,
    takeProfit1: levels.tp1,
    takeProfit2: levels.tp2,
    valid,
    rejectReason: valid ? null : 'ENTRY_BELOW_OLD_LEVEL',
  };
}

/** The newest setup among the last `window` closed candles. */
export function latestFiboQmSetup(closed: Candle[], window = FIBO_QM_SIGNAL_WINDOW): FiboQmSetup | null {
  for (let i = closed.length - 1; i >= Math.max(0, closed.length - window); i--) {
    const setup = detectFiboQmSetup(closed, i);
    if (setup) return setup;
  }
  return null;
}

function structureOf(highs: FiboQmSwing[], lows: FiboQmSwing[]): FiboQmStructure {
  if (highs.length < 2 || lows.length < 2) return 'RANGE';
  const [h1, h2] = highs.slice(-2);
  const [l1, l2] = lows.slice(-2);
  if (h2.price > h1.price && l2.price > l1.price) return 'BULLISH';
  if (h2.price < h1.price && l2.price < l1.price) return 'BEARISH';
  return 'RANGE';
}

function touchedEntries(setup: FiboQmSetup, candles: Candle[]): FiboQmAnalysis['entriesTouched'] {
  const after = candles.filter((c) => c.time > setup.signalCandle.time);
  const reached = (price: number) => after.some((c) => (setup.direction === 'BUY' ? c.low <= price : c.high >= price));
  const imbEdge = setup.entries.imb ? (setup.direction === 'BUY' ? setup.entries.imb.top : setup.entries.imb.bottom) : null;
  const obEdge = setup.direction === 'BUY' ? setup.entries.ob.top : setup.entries.ob.bottom;
  return [reached(setup.entries.zone1), reached(setup.entries.fib50), reached(setup.entries.fib618), imbEdge !== null && reached(imbEdge), reached(obEdge)];
}

/** Analysis section: structure, last swings, the newest setup and which entries were touched. Pure function of the candles. */
export function analyzeFiboQm(candles: Candle[], currentTime: number): FiboQmAnalysis {
  const closed = candles.filter((c) => c.time + FIBO_QM_TIMEFRAME_MS <= currentTime);
  const last = closed.length - 1;
  const highs = swingPoints(closed, last, 'high');
  const lows = swingPoints(closed, last, 'low');
  const setup = latestFiboQmSetup(closed);
  return {
    structure: structureOf(highs, lows),
    lastSwingHigh: highs[highs.length - 1] ?? null,
    lastSwingLow: lows[lows.length - 1] ?? null,
    setup,
    entriesTouched: setup ? touchedEntries(setup, candles) : null,
  };
}

/* ---------- position ---------- */

export function buildFiboQmPosition(setup: FiboQmSetup, confirmationTime: number): FiboQmPosition {
  return {
    signalId: setup.signalId,
    direction: setup.direction,
    entryPrice: setup.entries.zone1,
    initialStopLoss: setup.stopLoss,
    stopLoss: setup.stopLoss,
    stage: 0,
    targetsHit: 0,
    takeProfit1: setup.takeProfit1,
    takeProfit2: setup.takeProfit2,
    signalTime: setup.signalCandle.time,
    oldLevel: setup.oldLevel,
    fibZero: setup.fibZero,
    fibOne: setup.fibOne,
    confirmationTime,
  };
}

function pnlOf(position: Pick<FiboQmPosition, 'direction' | 'entryPrice'>, price: number) {
  return position.direction === 'BUY' ? price - position.entryPrice : position.entryPrice - price;
}

/** SL and TP2 close; TP1 (the GARANT TP) moves the stop to breakeven. The stop is checked first. */
function managePosition(position: FiboQmPosition, price: number, time: number, events: FiboQmEvent[]) {
  const buy = position.direction === 'BUY';
  const beyond = (level: number) => (buy ? price >= level : price <= level);
  const close = (reason: 'STOP_LOSS' | 'TAKE_PROFIT') => {
    events.push({
      type: 'POSITION_CLOSED',
      signalId: position.signalId,
      reason,
      direction: position.direction,
      entryPrice: position.entryPrice,
      stopLoss: position.stopLoss,
      exitPrice: price,
      exitTime: time,
      pnlPoints: pnlOf(position, price),
    });
    return { position: null, closedBy: reason };
  };

  if (buy ? price <= position.stopLoss : price >= position.stopLoss) return close('STOP_LOSS');
  if (beyond(position.takeProfit2)) return close('TAKE_PROFIT');

  let next = position;
  if (beyond(position.takeProfit1) && next.targetsHit < 1) {
    events.push({ type: 'TARGET_REACHED', signalId: next.signalId, target: 1, price });
    events.push({ type: 'STOP_LOSS_MOVED', signalId: next.signalId, stage: 1, previousStopLoss: next.stopLoss, stopLoss: next.entryPrice });
    next = { ...next, targetsHit: 1, stage: 1, stopLoss: next.entryPrice };
  }
  return { position: next, closedBy: null };
}

export function stepFiboQm(state: FiboQmState, input: FiboQmInput): { state: FiboQmState; output: FiboQmOutput } {
  const { currentPrice, currentTime, candles } = input;
  const paused = input.paused ?? false;
  const events: FiboQmEvent[] = [];

  let { phase, activePosition, lastClosedCandleTime } = state;
  let closedThisTick = false;

  if (activePosition) {
    const managed = managePosition(activePosition, currentPrice, currentTime, events);
    activePosition = managed.position;
    if (managed.closedBy) {
      phase = managed.closedBy === 'STOP_LOSS' ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT';
      closedThisTick = true;
    }
  }

  const closed = candles.filter((c) => c.time + FIBO_QM_TIMEFRAME_MS <= currentTime);
  if (lastClosedCandleTime === null) {
    // First tick: start from the latest closed candle instead of replaying history into trades.
    lastClosedCandleTime = closed.length > 0 ? closed[closed.length - 1].time : null;
  } else {
    for (let i = 0; i < closed.length; i++) {
      const candle = closed[i];
      if (candle.time <= lastClosedCandleTime) continue;
      lastClosedCandleTime = candle.time;
      // Single active trade: no new setup is taken while a position is open or on the tick it closed.
      if (activePosition || closedThisTick || paused) continue;
      const setup = detectFiboQmSetup(closed.slice(0, i + 1), i);
      if (!setup || !setup.valid) continue;
      activePosition = buildFiboQmPosition(setup, currentTime);
      events.push({ type: 'SIGNAL_CONFIRMED', signalId: setup.signalId, position: activePosition, setup });
      const managed = managePosition(activePosition, currentPrice, currentTime, events);
      activePosition = managed.position;
      if (managed.closedBy) {
        phase = managed.closedBy === 'STOP_LOSS' ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT';
        closedThisTick = true;
      }
    }
  }

  if (activePosition) phase = activePosition.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE';
  else if (!closedThisTick && phase !== 'CLOSED' && phase !== 'STOP_LOSS_HIT' && phase !== 'TAKE_PROFIT_HIT') phase = 'WAITING';

  const nextState: FiboQmState = { phase, activePosition, lastClosedCandleTime };
  const risk = activePosition ? Math.abs(activePosition.entryPrice - activePosition.initialStopLoss) : 0;
  const output: FiboQmOutput = {
    currentPrice,
    phase,
    signal: activePosition ? activePosition.direction : 'WAIT',
    paused,
    analysis: analyzeFiboQm(candles, currentTime),
    position: activePosition,
    pnlPoints: activePosition ? pnlOf(activePosition, currentPrice) : null,
    riskReward: activePosition && risk > 0 ? Math.abs(activePosition.takeProfit2 - activePosition.entryPrice) / risk : null,
    events,
    state: nextState,
  };
  return { state: nextState, output };
}

/** «Закрыть позицию» — user-initiated, at the current price. */
export function closeFiboQmPosition(state: FiboQmState, currentPrice: number, currentTime: number): { state: FiboQmState; event: FiboQmEvent | null } {
  const position = state.activePosition;
  if (!position) return { state, event: null };
  const event: FiboQmEvent = {
    type: 'POSITION_CLOSED',
    signalId: position.signalId,
    reason: 'MANUAL',
    direction: position.direction,
    entryPrice: position.entryPrice,
    stopLoss: position.stopLoss,
    exitPrice: currentPrice,
    exitTime: currentTime,
    pnlPoints: pnlOf(position, currentPrice),
  };
  return { state: { ...state, phase: 'CLOSED', activePosition: null }, event };
}
