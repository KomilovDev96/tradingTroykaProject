import assert from 'node:assert/strict';
import { confirmBotLogin, findByCode, startBotLogin, takeBotLogin } from './botLogin';

const now = 1_000_000;
const person = { telegramId: '7', username: 'u', name: 'U' };
const login = startBotLogin(null, now)!;
assert.match(login.digits, /^\d{4}$/);
assert.ok(`login_${login.code}`.length <= 64, 'fits a Telegram start parameter');
assert.equal(takeBotLogin(login.pollToken, now), 'waiting');
// The code in the link is not enough to get the session.
assert.equal(takeBotLogin(login.code, now), 'expired');
assert.equal(confirmBotLogin(login.code, person, now), true);
assert.equal(confirmBotLogin(login.code, { ...person, telegramId: '8' }, now), false);
const done = takeBotLogin(login.pollToken, now);
assert.ok(typeof done === 'object' && done.person?.telegramId === '7');
assert.equal(takeBotLogin(login.pollToken, now), 'expired');

const late = startBotLogin('acc', now)!;
assert.equal(findByCode(late.code, now + 11 * 60_000), null);
assert.equal(confirmBotLogin(late.code, person, now + 11 * 60_000), false);
assert.equal(takeBotLogin(late.pollToken, now + 11 * 60_000), 'expired');
console.log('bot login ok');
