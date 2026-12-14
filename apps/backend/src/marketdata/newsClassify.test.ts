/** Run: npx tsx src/marketdata/newsClassify.test.ts */
import assert from 'node:assert/strict';
import { classifyHeadline, eventPairs } from './newsClassify';

const fed = classifyHeadline('Fed holds rates steady as Powell warns on inflation');
assert.equal(fed.level, 'high');
assert.equal(fed.category, 'rates');
assert.ok(fed.pairs.includes('XAU/USD') && fed.pairs.includes('EUR/USD'));

const btc = classifyHeadline('Bitcoin plunges below key support');
assert.deepEqual([btc.category, btc.level, btc.pairs], ['crypto', 'high', ['BTC/USD']]);

const yen = classifyHeadline('Yen slides as BoJ keeps policy unchanged');
assert.ok(yen.pairs.includes('USD/JPY'));

const gold = classifyHeadline('Gold price today: what jewellers charge');
assert.deepEqual([gold.category, gold.level, gold.pairs], ['metals', 'low', ['XAU/USD']]);

// Loud words about something we do not trade are not strong news.
const other = classifyHeadline('Shares of a furniture maker soar');
assert.deepEqual([other.level, other.pairs], ['low', []]);

// "a pound of" is weight, not sterling.
assert.ok(!classifyHeadline('Coffee costs more than a pound of sugar').pairs.includes('GBP/USD'));

const canada = classifyHeadline('Canada CPI is expected to have moderated in November');
assert.deepEqual(canada.pairs, ['USD/CAD']);
assert.deepEqual(classifyHeadline('Canadian Dollar finds support ahead of CPI release').pairs, ['USD/CAD']);
assert.ok(classifyHeadline('US CPI jumps more than expected').pairs.includes('XAU/USD'));

// An opinion with a loud word is not strong news.
assert.equal(classifyHeadline('Bitcoin selling is over, says analyst who called the crash').level, 'medium');

assert.equal(classifyHeadline('ECB Rate Decision: What to Expect on Dec. 17').level, 'medium');

assert.deepEqual(eventPairs('GBP'), ['GBP/USD', 'GBP/JPY']);
assert.deepEqual(eventPairs('ZZZ'), []);
console.log('newsClassify: ok');
