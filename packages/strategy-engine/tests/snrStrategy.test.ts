import { describe, expect, it } from 'vitest';
import { analyzeSf, closeSfPosition, createSfState, detectSfSetup, freshLevels, levelAt, SF_H1_MS, SF_H4_MS, stepSnrStrategy, storyline } from '../src/snrStrategy';
import type { Candle } from '../src/types';

const START = Date.UTC(2026, 0, 5);
type Bar = [open: number, high: number, low: number, close: number];
const series = (tf: number, bars: Bar[], from = START): Candle[] => bars.map(([open, high, low, close], i) => ({ time: from + i * tf, open, high, low, close }));
/** Turns a BUY example upside down. */
const mirror = (candles: Candle[]) => candles.map((c) => ({ ...c, open: 200 - c.open, high: 200 - c.low, low: 200 - c.high, close: 200 - c.close }));

// A bearish gap (level 98), then a close over it (the flip), a bullish gap on the way (level 102), a return to it.
const BARS: Bar[] = [
  [101, 101.5, 97.5, 98], // bearish
  [98, 98.5, 95.5, 96], // bearish momentum: bearish gap, level 98
  [96, 97, 95, 96.8],
  [96.8, 102.2, 96.5, 102], // closes over 98: the story turns to BUY; not a pair with the small candle before it
  [102, 106.2, 101.4, 106], // bullish momentum: bullish gap, level 102, limit 101.4
  [106, 107, 104, 104.5],
  [104.5, 105, 101.8, 103], // first return: reaches 102 and closes above it
];
const HOURS = series(SF_H1_MS, BARS);
const FOUR = series(SF_H4_MS, BARS.slice(0, 5), START - 5 * SF_H4_MS);
const CLOSE = START + BARS.length * SF_H1_MS;

describe('SnR Strategy', () => {
  it('reads a gap level from two momentum candles of one colour', () => {
    expect(levelAt(HOURS, 4)).toMatchObject({ direction: 'BUY', kind: 'GAP', price: 102, limit: 101.4 });
    expect(levelAt(HOURS, 1)).toMatchObject({ direction: 'SELL', kind: 'GAP', price: 98, limit: 98.5 });
    expect(levelAt(HOURS, 5)).toBeNull(); // opposite colours
  });

  it('allows a doji between the two candles', () => {
    const candles = series(SF_H1_MS, [[100, 104.2, 99.5, 104], [104, 105, 103, 104.1], [104.1, 108, 103.8, 107.8]]);
    expect(levelAt(candles, 2)).toMatchObject({ direction: 'BUY', kind: 'DOJI', price: 104, limit: 103 });
  });

  it('turns the story when a close takes out the opposite level', () => {
    const story = storyline(HOURS);
    expect(story[2]).toBeNull();
    expect(story[3]).toMatchObject({ direction: 'BUY', level: 98 });
  });

  it('forgets a level after the first return', () => {
    expect(freshLevels(HOURS.slice(0, 6)).map((l) => l.price)).toContain(102);
    expect(freshLevels(HOURS).map((l) => l.price)).not.toContain(102);
  });

  it('buys the rejection of the fresh level: stop behind the limit, target 5 risks', () => {
    const setup = detectSfSetup(HOURS, FOUR, CLOSE)!;
    expect(setup).toMatchObject({ direction: 'BUY', entry: 103 });
    expect(setup.level.price).toBe(102);
    expect(setup.stopLoss).toBeLessThan(101.4);
    expect(setup.takeProfit - setup.entry).toBeCloseTo(5 * (setup.entry - setup.stopLoss));
  });

  it('is the mirror for a SELL', () => {
    const setup = detectSfSetup(mirror(HOURS), mirror(FOUR), CLOSE)!;
    expect(setup).toMatchObject({ direction: 'SELL', entry: 97 });
    expect(setup.level.price).toBe(98);
    expect(setup.stopLoss).toBeGreaterThan(98.6);
  });

  it('does not enter when the candle closes beyond the level or the 4-hour story disagrees', () => {
    const broken = [...HOURS.slice(0, 6), { ...HOURS[6]!, low: 100, close: 101 }];
    expect(detectSfSetup(broken, FOUR, CLOSE)).toBeNull();
    expect(detectSfSetup(HOURS, mirror(FOUR), CLOSE)).toBeNull();
    expect(analyzeSf(HOURS, mirror(FOUR), CLOSE).direction).toBeNull();
  });

  it('opens right after the candle closes and closes at the stop or the target', () => {
    const at = CLOSE + 5_000;
    const opened = stepSnrStrategy(createSfState(), { currentPrice: 103, currentTime: at, h1: HOURS, h4: FOUR });
    const position = opened.state.activePosition!;
    expect(opened.output.events[0]).toMatchObject({ type: 'SIGNAL_CONFIRMED' });
    const won = stepSnrStrategy(opened.state, { currentPrice: position.takeProfit + 0.1, currentTime: at + 1000, h1: HOURS, h4: FOUR });
    expect(won.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'TAKE_PROFIT' });
    const lost = stepSnrStrategy(opened.state, { currentPrice: position.stopLoss, currentTime: at + 1000, h1: HOURS, h4: FOUR });
    expect(lost.output.events[0]).toMatchObject({ type: 'POSITION_CLOSED', reason: 'STOP_LOSS' });
    expect(closeSfPosition(opened.state, 104, at + 1000).event).toMatchObject({ reason: 'MANUAL', pnlPoints: 1 });
  });

  it('takes no late entry and none while news is due', () => {
    const late = stepSnrStrategy(createSfState(), { currentPrice: 103, currentTime: CLOSE + 5 * 60_000, h1: HOURS, h4: FOUR });
    const news = stepSnrStrategy(createSfState(), { currentPrice: 103, currentTime: CLOSE + 5_000, h1: HOURS, h4: FOUR, newsBlocked: true });
    expect(late.state.activePosition).toBeNull();
    expect(news.state.activePosition).toBeNull();
  });
});
