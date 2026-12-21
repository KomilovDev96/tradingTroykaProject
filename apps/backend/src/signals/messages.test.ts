import assert from 'node:assert/strict';
import { STRATEGY_IDS } from '../db/strategyActivationRepository';
import { ENTRY_STEPS } from './entrySteps';
import { richHtml } from './slideshow';
import { parsePost } from './postInput';
import { sentEntry } from './sentEntry';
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

// Saturday 12.12.2026 06:00 in Tashkent: the week 05.12 – 11.12 is due.
const week = lastPeriod('week', Date.UTC(2026, 11, 12, 1, 0));
assert.equal(week.label, '05.12 – 11.12');
assert.equal(week.due, true);
assert.equal(lastPeriod('week', Date.UTC(2026, 11, 12, 0, 59)).due, false);
assert.deepEqual([lastPeriod('day', Date.UTC(2026, 11, 15, 1, 0)).label, lastPeriod('day', Date.UTC(2026, 11, 15, 0, 59)).due], ['14.12', false]);
// 1 November 2026 is a Sunday: the report of October waits for Monday.
assert.equal(lastPeriod('month', Date.UTC(2026, 10, 1, 5, 0)).due, false);
assert.equal(lastPeriod('month', Date.UTC(2026, 10, 2, 1, 0)).due, true);
assert.equal(lastPeriod('month', Date.UTC(2026, 11, 14, 4, 0)).label, '01.11 – 30.11');

// Gold sleeps at the weekend: nothing on Saturday (19.12) or Sunday, Friday's report on Monday; bitcoin reports every day.
assert.equal(lastPeriod('day', Date.UTC(2026, 11, 19, 5, 0)).due, false);
assert.equal(lastPeriod('day', Date.UTC(2026, 11, 20, 5, 0)).due, false);
const monday = lastPeriod('day', Date.UTC(2026, 11, 21, 5, 0));
assert.deepEqual([monday.label, monday.key, monday.due], ['18.12', '2026-12-18', true]);
assert.equal(monday.to - monday.from, 3 * 86_400_000);
assert.deepEqual([lastPeriod('day', Date.UTC(2026, 11, 19, 5, 0), 6, true).label, lastPeriod('day', Date.UTC(2026, 11, 19, 5, 0), 6, true).due], ['18.12', true]);
assert.equal(lastPeriod('day', Date.UTC(2026, 11, 22, 5, 0)).label, '21.12');

// Ranked by R, not by raw points.
const ranking = reportMessage('day', '13.12', [
  { symbol: 'cryBTCUSD', strategy: 'TROYKA', pnlPoints: 100, risk: 200 },
  { symbol: 'frxXAUUSD', strategy: 'FIBO_QM', pnlPoints: 10, risk: 5 },
], 'ru')!;
assert.match(ranking, /🥇 <b>Fibo QM<\/b> · \+2\.00R[\s\S]*🥈 <b>Скальпинг 5M<\/b> · \+0\.50R/);
assert.match(ranking, /С прибылью: 2/);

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
for (const id of STRATEGY_IDS.filter((x) => !x.startsWith('AI'))) assert.ok(ENTRY_STEPS[id]?.ru.length && ENTRY_STEPS[id]?.uz.length, id);
assert.equal(richHtml(['https://x/1.png', 'https://x/2.png'], 'A\nB\n\nC'), '<tg-slideshow><img src="https://x/1.png"/><img src="https://x/2.png"/></tg-slideshow><p>A<br>B</p><p>C</p>');
const png = 'data:image/png;base64,iVBORw0KGgo=';
const post1 = parsePost({ channelId: 'c', text: ' Salom ', sendAt: '2026-12-19T09:00:00+05:00' });
assert.ok(typeof post1 !== 'string' && post1.text === 'Salom' && post1.sendAt.toISOString() === '2026-12-19T04:00:00.000Z');
assert.equal(parsePost({ channelId: 'c', text: '' }), 'INVALID_REQUEST');
assert.equal(parsePost({ channelId: 'c', text: 'x'.repeat(1025), image: png }), 'TEXT_TOO_LONG');
assert.equal(parsePost({ channelId: 'c', image: 'data:text/html;base64,AAAA' }), 'IMAGE_INVALID');
assert.deepEqual(sentEntry('sendRichMessage', { chat_id: -100, rich_message: { html: richHtml(['https://x/1.png'], '<b>A</b>\nB') } }), { chatId: '-100', text: 'A\nB', hasImage: true });
assert.deepEqual(sentEntry('sendMessage', { chat_id: '1', text: '1 < 2' }), { chatId: '1', text: '1 < 2', hasImage: false });
assert.equal(sentEntry('getMe', {}), null);
console.log('signal messages ok');
