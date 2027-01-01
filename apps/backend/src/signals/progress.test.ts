import assert from 'node:assert/strict';
import { COOLDOWN_MS, entryLine, GRACE_MS, leading, progressMessage, ProgressTracker, readingsOf, stageOf, type Reading } from './progress';

// Steps earn notices by the real fraction, never a made-up percentage.
assert.deepEqual([1, 2, 3, 4, 5, 6].map((k) => stageOf(k, 6, 2)), [null, 'start', 'prepare', 'prepare', 'soon', null]); // Fibo QM, SNR
assert.deepEqual([1, 2, 3, 4, 5].map((k) => stageOf(k, 5, 2)), [null, 'start', 'prepare', 'soon', null]); // Kunlik Bias: 40 / 60 / 80 %
assert.deepEqual([1, 2, 3, 4].map((k) => stageOf(k, 4, 2)), [null, 'prepare', 'soon', null]); // Classic zones: 50 / 75 %
assert.deepEqual([1, 2, 3].map((k) => stageOf(k, 3, 2)), [null, 'soon', null]); // Bank sweep
assert.deepEqual([1, 2, 3, 4, 5].map((k) => stageOf(k, 5, 1)), ['early', 'start', 'prepare', 'soon', null]); // SnR: 20 / 40 / 60 / 80 %
assert.equal(leading([true, true, false, true]), 2);

const NOW = Date.UTC(2026, 11, 18, 10, 2, 0);
// A Fibo QM message, a variant, a zones message and an idle one.
const fibo = (done: boolean[], strategy?: string) => ({ type: 'update-fibo-qm', symbol: 'frxXAUUSD', strategy, output: { analysis: { progress: { direction: 'BUY', done, level: 1 } } } });
assert.deepEqual(readingsOf(fibo([true, true, true, false, false, false]), NOW).map((r) => [r.id, r.step, r.stage]), [['FIBO_QM|frxXAUUSD', 3, 'prepare']]);
assert.equal(readingsOf(fibo([true, true, true, true, true, false], 'FIBO_QM_H4'), NOW)[0]!.id, 'FIBO_QM_H4|frxXAUUSD');
assert.equal(readingsOf({ type: 'update-fibo-qm', symbol: 'frxXAUUSD', output: { analysis: { progress: null } } }, NOW)[0]!.step, 0);
assert.deepEqual(readingsOf({ type: 'update-sr-zone', symbol: 'frxXAUUSD', output: { analysis: { watch: { direction: 'SELL', done: [true, true, true, false] } } } }, NOW).map((r) => [r.direction, r.step, r.stage]), [['SELL', 3, 'soon']]);
// Out of order flags do not count: only what stands in line from the start.
assert.equal(readingsOf({ type: 'update-kunlik-bias', symbol: 'x', output: { analysis: { watch: { direction: 'BUY', done: [true, false, true, true, true] } } } }, NOW)[0]!.step, 1);
// Left out on purpose: the AI strategies, the Brat-30min grid, unknown messages.
assert.deepEqual(readingsOf({ type: 'update-brat-grid', symbol: 'x', output: {} }, NOW), []);
assert.deepEqual(readingsOf({ type: 'update-ai', symbol: 'x', output: {} }, NOW), []);
assert.deepEqual(readingsOf({ type: 'snapshot' }, NOW), []);

// The troikas notice the second candle only, and know when the third one closes.
const m5 = readingsOf({ type: 'update', symbol: 'frxXAUUSD', output: { movementDirection: 'UP', movementDuration: 10 } }, NOW)[0]!;
assert.equal(m5.stage, 'prepare');
assert.equal(m5.nextCloseMs, Date.UTC(2026, 11, 18, 10, 5, 0));
assert.equal(readingsOf({ type: 'update', symbol: 'frxXAUUSD', output: { movementDirection: 'UP', movementDuration: 5 } }, NOW)[0]!.stage, null);
assert.equal(readingsOf({ type: 'update-long-term', symbol: 's', output: { movementDirection: 'DOWN', movementCandles: 2 } }, NOW)[0]!.direction, 'SELL');
// Month Mid counts only inside a month zone; Zona + Troyka only with the trend and a zone.
assert.equal(readingsOf({ type: 'update-month-mid', symbol: 's', output: { watch: { direction: 'UP', count: 2, zone: null } } }, NOW)[0]!.stage, null);
assert.equal(readingsOf({ type: 'update-month-mid', symbol: 's', output: { watch: { direction: 'UP', count: 2, zone: 'HALF' } } }, NOW)[0]!.stage, 'prepare');
const zt = (trend: string, zone: object | null) => readingsOf({ type: 'update-zona-troyka', symbol: 's', output: { analysis: { trend, zoneNow: zone, run: { M5: { direction: 'BUY', count: 2 }, H1: { direction: 'SELL', count: 2 } } } } }, NOW);
assert.deepEqual(zt('UP', {}).map((r) => [r.id, r.stage]), [['ZONA_TROYKA|s|M5', 'prepare'], ['ZONA_TROYKA|s|H1', null]]);
assert.deepEqual(zt('UP', null).map((r) => r.stage), [null, null]);
assert.deepEqual(zt('DOWN', {}).map((r) => r.stage), [null, 'prepare']);
// TR Trend Fibo: how close the price is to the trend line, in ATR.
const candles = Array.from({ length: 20 }, (_, i) => ({ time: i, high: 101, low: 99, close: 100 })); // ATR = 2
const trf = (price: number, bear: number | null, bull: number | null) => readingsOf({ type: 'update-tr-fibo', symbol: 's', candles, output: { currentPrice: price, analysis: { bearLine: bear, bullLine: bull } } }, NOW)[0]!;
assert.deepEqual([trf(100, 110, null).step, trf(100, 104, null).step, trf(100, 101, null).step], [1, 2, 3]);
assert.deepEqual([trf(100, 104, null).stage, trf(100, 101, null).stage, trf(100, 110, null).stage], ['prepare', 'soon', null]);
assert.equal(trf(100, null, 99).direction, 'SELL');
assert.equal(trf(100, 90, null).step, 0); // the price is already above the falling line: it has been broken
assert.equal(trf(100, null, null).step, 0);

// Episodes: each stage once, the highest reached; a flicker is forgiven; a real end is reported once.
const reading = (step: number, stage: Reading['stage'], direction: Reading['direction'] = 'BUY'): Reading => ({ id: 'FIBO_QM|s', strategy: 'FIBO_QM', symbol: 's', direction, step, total: 6, stage });
const tracker = new ProgressTracker();
let t = NOW;
const types = (events: ReturnType<ProgressTracker['observe']>) => events.map((e) => (e.type === 'stage' ? e.stage : e.type));
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(1, null), t)), []);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(2, 'start'), t += 1000)), ['start']);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(2, 'start'), t += 1000)), []);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(5, 'soon'), t += 1000)), ['soon']); // jumps over "prepare": one notice, the highest
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(3, 'prepare'), t += 1000)), []); // a step back is not a new notice
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(0, null), t += 1000)), []); // gone for a moment: forgiven
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(4, 'prepare'), t += 1000)), []);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(0, null), t += 1000)), []);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(0, null), t += GRACE_MS)), ['gone']);
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(0, null), t += 1000)), []); // reported once
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(2, 'start'), t += 1000)), []); // cooling down: no new setup at once
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(2, 'start'), t += COOLDOWN_MS)), ['start']);
// The other way: a flip of direction ends the old setup and starts a new one.
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(3, 'prepare', 'SELL'), t += 1000)), ['gone', 'prepare']);
// All steps done is the entry: the episode ends without a "cancelled".
assert.deepEqual(types(tracker.observe('FIBO_QM|s', reading(6, null, 'SELL'), t += 1000)), []);
assert.equal(tracker.has('FIBO_QM|s'), false);
// A restart: the episode is taken up again and the old stage is not sent twice.
const again = new ProgressTracker();
again.seed('FIBO_QM|s', { id: 'e', direction: 'BUY', best: 3, missingSince: null });
assert.deepEqual(types(again.observe('FIBO_QM|s', reading(3, 'prepare'), NOW)), []);
assert.deepEqual(types(again.observe('FIBO_QM|s', reading(5, 'soon'), NOW + 1000)), ['soon']);

// Texts: the real percentage, the time left for the troikas, both languages.
const ru = progressMessage('prepare', { ...reading(3, 'prepare'), step: 3, total: 6 }, 'ru', NOW);
assert.match(ru, /^🟡 /);
assert.match(ru, /🟨🟨🟨🟨🟨⬜⬜⬜⬜⬜\nПодготовка: готово 50% \(3 из 6 шагов\)/);
assert.match(ru, /Теперь ждём 67%\. Это ещё не сигнал: вход только при 100%/);
assert.match(progressMessage('prepare', { ...m5, strategy: 'TROYKA' }, 'ru', NOW), /примерно через 3 мин/);
assert.match(progressMessage('prepare', { ...m5, strategy: 'TROYKA' }, 'uz', NOW), /taxminan 3 daqiqadan keyin/);
assert.match(progressMessage('soon', reading(5, 'soon'), 'ru', NOW), /готово 83% \(5 из 6 шагов\)\.\nОстался один шаг, дальше 100% — вход/);
assert.match(progressMessage('start', reading(2, 'start'), 'uz', NOW), /Endi 50% ni kutamiz/);
assert.match(entryLine('ru'), /^🟩{10}\n<b>100% — всё совпало, вход!<\/b>$/u);
assert.match(progressMessage('cancel', reading(0, null), 'uz', NOW), /bekor qilindi/);
assert.match(progressMessage('start', reading(2, 'start'), 'ru', NOW), /^🟡 <b>Fibo QM<\/b>/);
// SnR Strategy: the nearer the price to the fresh level, the higher; 1-hour ATR = 2, the level is 100.
const HOUR = 3_600_000;
const open = NOW - (NOW % HOUR);
const hours = [...Array.from({ length: 20 }, (_, i) => ({ time: open - (20 - i) * HOUR, high: 111, low: 109, close: 110 }))];
const snr = (price: number, low = price, extra: Record<string, unknown> = {}) =>
  readingsOf({ type: 'update-snr-strategy', symbol: 'frxXAUUSD', candles: [...hours, { time: open, high: price + 1, low, close: price }], output: { currentPrice: price, position: null, newsBlocked: false, analysis: { direction: 'BUY', fresh: [{ direction: 'BUY', price: 100, time: 7 }, { direction: 'BUY', price: 90, time: 5 }, { direction: 'SELL', price: 120, time: 6 }] }, ...extra } }, NOW)[0]!;
assert.deepEqual([snr(109), snr(107), snr(103), snr(101), snr(100.5, 99.9)].map((r) => [r.step, r.stage]), [[0, null], [1, 'early'], [2, 'start'], [3, 'prepare'], [4, 'soon']]);
assert.deepEqual([snr(103).level, snr(103).key, snr(103).direction], [100, '7', 'BUY']);
assert.equal(snr(103, 103, { position: {} }).step, 0);
assert.equal(snr(103, 103, { newsBlocked: true }).step, 0);
assert.equal(snr(103, 103, { analysis: { direction: null, fresh: [] } }).step, 0);
// The level is used up and the next one is near: the old setup ends and the new one gets its own notices.
const levels = new ProgressTracker();
assert.deepEqual(types(levels.observe(snr(103).id, snr(103), NOW)), ['start']);
assert.deepEqual(types(levels.observe(snr(103).id, { ...snr(103), key: '5' }, NOW + 1000)), ['gone', 'start']);
assert.match(progressMessage('start', snr(103), 'ru', NOW), /^🟡 <b>SnR Strategy<\/b>[^\n]*покупка\n\n🟨{4}⬜{6}\nПодготовка: готово 40% \(2 из 5 шагов\)\.\nУровень, за которым следим: 100\.00\nТеперь ждём 60%/u);
console.log('progress ok');
