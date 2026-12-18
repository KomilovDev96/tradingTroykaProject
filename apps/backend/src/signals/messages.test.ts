import assert from 'node:assert/strict';
import { chatRef } from './chatRef';
import { entryMessage, followUps, type SignalTrade } from './messages';
import { lastPeriod, reportMessage } from './report';

const trade: SignalTrade = {
  symbol: 'frxXAUUSD', strategy: 'FIBO_QM', direction: 'SELL', status: 'OPEN', result: null, entryPrice: 3710.82, stopLoss: 3747.64,
  takeProfit1: 3688.07, takeProfit2: 3651.25, takeProfit3: 3651.25, targetsHit: 0, exitPrice: null, pnlPoints: null, confirmationTime: Date.UTC(2026, 11, 14, 2, 0),
};
const post = { lastStop: 3747.64, lastTargets: 0, closed: false };

const entry = entryMessage(trade, 'ru');
assert.match(entry, /ПРОДАЖА.*XAU\/USD · Fibo QM/);
assert.match(entry, /TP2: <b>3651.25<\/b>/);
assert.doesNotMatch(entry, /TP3/);
assert.match(entry, /14\.12.*07:00/);

assert.deepEqual(followUps(trade, post, ['stop', 'target', 'close'], 'uz').texts, []);
// TP1 moves the stop too: one message, not two.
const half = followUps({ ...trade, targetsHit: 1, stopLoss: 3710.82 }, post, ['stop', 'target'], 'uz');
assert.equal(half.texts.length, 1);
assert.match(half.texts[0]!, /TP1 olindi/);
// A follow-up that is switched off is still remembered, so it is not sent later.
assert.deepEqual(followUps({ ...trade, stopLoss: 3720 }, post, [], 'uz'), { texts: [], next: { lastStop: 3720, lastTargets: 0, closed: false } });

const done = followUps({ ...trade, status: 'STOP_LOSS', result: 'STOP_LOSS', exitPrice: 3747.64, pnlPoints: -36.82 }, post, ['close'], 'ru');
assert.match(done.texts[0]!, /❌.*сработал стоп[\s\S]*-36\.82 пт/);
assert.equal(done.next.closed, true);
assert.deepEqual(followUps(trade, done.next, ['close'], 'ru').texts, []);

// Monday 14.12.2026 09:00 in Tashkent: last week is 07.12 – 13.12 and due.
const week = lastPeriod('week', Date.UTC(2026, 11, 14, 4, 0));
assert.equal(week.label, '07.12 – 13.12');
assert.equal(week.due, true);
assert.equal(lastPeriod('week', Date.UTC(2026, 11, 14, 3, 59)).due, false);
assert.equal(lastPeriod('month', Date.UTC(2026, 11, 14, 4, 0)).label, '01.11 – 30.11');

const report = reportMessage('week', week.label, [
  { symbol: 'frxXAUUSD', strategy: 'FIBO_QM', pnlPoints: 10 },
  { symbol: 'frxXAUUSD', strategy: 'FIBO_QM', pnlPoints: -4 },
  { symbol: 'cryBTCUSD', strategy: 'TROYKA', pnlPoints: -100 },
], 'ru')!;
assert.match(report, /XAU\/USD: 2 сделок · ✅ 1 ❌ 1 · <b>\+6\.00 пт/);
assert.match(report, /Всего: 3 сделок · 33% прибыльных/);
assert.equal(reportMessage('week', week.label, [], 'ru'), null);
// Switched-off parts are left out; pair, strategy and entry always stay.
const bare = entryMessage(trade, 'ru', ['chart']);
assert.match(bare, /XAU\/USD · Fibo QM[\s\S]*Вход: <b>3710\.82/);
assert.doesNotMatch(bare, /Стоп|TP1|Время|Виртуальная/);
for (const typed of ['vantora', '@vantora', 'https://t.me/vantora', 't.me/vantora/15']) assert.equal(chatRef(typed), '@vantora');
assert.equal(chatRef(' -1001234567890 '), '-1001234567890');
assert.throws(() => chatRef('https://t.me/+AbCdEf'), /ссылке/);
console.log('signal messages ok');
