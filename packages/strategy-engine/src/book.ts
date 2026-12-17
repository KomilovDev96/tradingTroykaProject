/**
 * Several positions at once for the two «Troika» strategies (scalping 5m and long-term H1).
 *
 * The single-position engines (`step`, `stepLongTerm`) stay exactly as they are. A «book» wraps them:
 *  - one DETECTOR state with no position, which keeps reading candles the whole time, and
 *  - one SLOT per open position — an engine state that holds that position and only manages it
 *    (stop loss, trailing / breakeven steps, take profit), because an engine with a position never starts a new run.
 * When the detector confirms a signal its position moves into a new slot and the detector starts over (keeping where it
 * had read to), so the next signal opens another position while the older ones keep running.
 * Pure like the engines: same (book, input) gives the same result; the caller carries the book between ticks.
 */
import { createInitialState, step } from './engine';
import { createLongTermState, stepLongTerm, type LongTermInput, type LongTermOutput, type LongTermPhase, type LongTermPosition, type LongTermState } from './longTerm';
import type { ActivePosition, EngineEvent, EngineInput, EngineOutput, StrategyEngineState, StrategyPhase } from './types';

/** Safety cap per strategy and instrument: a signal that would be the 11th open position is skipped. */
export const MAX_OPEN_POSITIONS = 10;

const newest = <T extends { confirmationTime: number }>(positions: T[]): T | null =>
  positions.reduce<T | null>((best, p) => (best === null || p.confirmationTime >= best.confirmationTime ? p : best), null);

// ---------------------------------------------------------------- scalping (5m)

export interface ScalpingBook {
  detector: StrategyEngineState;
  slots: StrategyEngineState[];
}

export const createScalpingBook = (): ScalpingBook => ({ detector: createInitialState(), slots: [] });

/** Puts a position restored from the database back into the book (once per signal). */
export function scalpingBookWith(book: ScalpingBook, position: ActivePosition): ScalpingBook {
  if (book.slots.some((s) => s.activePosition?.signalId === position.signalId)) return book;
  const slot: StrategyEngineState = {
    phase: position.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE',
    streak: null,
    activePosition: position,
    lastClosedCandleTime: null,
    signalHistory: [],
  };
  return { ...book, slots: [...book.slots, slot] };
}

/** Drops positions by engine signal id (nobody holds them any more). `phase` is what the detector shows afterwards. */
export function scalpingBookWithout(book: ScalpingBook, signalIds: string[], phase: StrategyPhase): ScalpingBook {
  const slots = book.slots.filter((s) => !s.activePosition || !signalIds.includes(s.activePosition.signalId));
  return { slots, detector: slots.length === 0 ? { ...book.detector, phase } : book.detector };
}

export function stepScalpingBook(book: ScalpingBook, input: EngineInput): { book: ScalpingBook; output: EngineOutput } {
  const events: EngineEvent[] = [];
  const slots: StrategyEngineState[] = [];
  let stoppedOut = false;
  for (const slot of book.slots) {
    const result = step(slot, input);
    events.push(...result.output.events);
    if (result.state.activePosition) slots.push(result.state);
    else stoppedOut = true;
  }

  const found = step(book.detector, input);
  let detector = found.state;
  let foundEvents = found.output.events;
  if (found.state.activePosition) {
    if (slots.length < MAX_OPEN_POSITIONS) slots.push(found.state);
    else foundEvents = foundEvents.filter((e) => e.type !== 'SIGNAL_CONFIRMED');
    detector = { ...createInitialState(), lastClosedCandleTime: found.state.lastClosedCandleTime, signalHistory: found.state.signalHistory };
  }
  events.push(...foundEvents);

  const primary = newest(slots.flatMap((s) => (s.activePosition ? [s.activePosition] : [])));
  let phase: StrategyPhase;
  if (primary) phase = primary.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE';
  else if (stoppedOut && detector.phase === 'WAITING') {
    phase = 'STOP_LOSS_HIT';
    detector = { ...detector, phase };
  } else phase = detector.phase;

  const output: EngineOutput = {
    ...found.output,
    phase,
    signal: primary ? primary.direction : 'WAIT',
    entryPrice: primary ? primary.entryPrice : null,
    stopLoss: primary ? primary.stopLoss : null,
    events,
    state: { ...detector, activePosition: primary },
    openPositions: slots.length,
  };
  return { book: { detector, slots }, output };
}

// ---------------------------------------------------------------- long-term (H1)

export interface LongTermBook {
  detector: LongTermState;
  slots: LongTermState[];
}

export const createLongTermBook = (): LongTermBook => ({ detector: createLongTermState(), slots: [] });

export function longTermBookWith(book: LongTermBook, position: LongTermPosition): LongTermBook {
  if (book.slots.some((s) => s.activePosition?.signalId === position.signalId)) return book;
  const slot: LongTermState = { ...createLongTermState(), phase: position.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE', activePosition: position };
  return { ...book, slots: [...book.slots, slot] };
}

export function longTermBookWithout(book: LongTermBook, signalIds: string[], phase: LongTermPhase): LongTermBook {
  const slots = book.slots.filter((s) => !s.activePosition || !signalIds.includes(s.activePosition.signalId));
  return { slots, detector: slots.length === 0 ? { ...book.detector, phase } : book.detector };
}

/** `maxPositions` lets a strategy that holds one trade at a time (Hourly Troika) use the same book. */
export function stepLongTermBook(book: LongTermBook, input: LongTermInput, maxPositions = MAX_OPEN_POSITIONS): { book: LongTermBook; output: LongTermOutput } {
  const events: LongTermOutput['events'] = [];
  const slots: LongTermState[] = [];
  let closedPhase: LongTermPhase | null = null;
  for (const slot of book.slots) {
    const result = stepLongTerm(slot, input);
    events.push(...result.output.events);
    if (result.state.activePosition) slots.push(result.state);
    else closedPhase = result.state.phase;
  }

  const found = stepLongTerm(book.detector, input);
  let detector = found.state;
  let foundEvents = found.output.events;
  if (found.state.activePosition) {
    // The same triple twice (a replay after a restart meets the restored position): it is already in a slot.
    const again = slots.some((s) => s.activePosition?.signalId === found.state.activePosition!.signalId);
    if (again) foundEvents = foundEvents.filter((e) => e.type !== 'SIGNAL_CONFIRMED');
    else if (slots.length < maxPositions) slots.push(found.state);
    else foundEvents = foundEvents.filter((e) => e.type !== 'SIGNAL_CONFIRMED');
    detector = { ...createLongTermState(), lastClosedCandleTime: found.state.lastClosedCandleTime, blockedDirection: found.state.blockedDirection };
  }
  events.push(...foundEvents);

  const primary = newest(slots.flatMap((s) => (s.activePosition ? [s.activePosition] : [])));
  let phase: LongTermPhase;
  if (primary) phase = primary.direction === 'BUY' ? 'BUY_ACTIVE' : 'SELL_ACTIVE';
  else if (closedPhase && detector.phase === 'WAITING') {
    phase = closedPhase;
    detector = { ...detector, phase };
  } else phase = detector.phase;

  const risk = primary ? Math.abs(primary.entryPrice - primary.initialStopLoss) : 0;
  const pnl = primary ? (primary.direction === 'BUY' ? input.currentPrice - primary.entryPrice : primary.entryPrice - input.currentPrice) : null;
  const output: LongTermOutput = {
    ...found.output,
    phase,
    signal: primary ? primary.direction : 'WAIT',
    position: primary,
    pnlPoints: pnl,
    riskReward: primary && risk > 0 ? Math.abs(primary.takeProfit3 - primary.entryPrice) / risk : null,
    events,
    state: { ...detector, activePosition: primary },
    openPositions: slots.length,
  };
  return { book: { detector, slots }, output };
}
