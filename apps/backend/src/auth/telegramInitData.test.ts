// Run: npx tsx src/auth/telegramInitData.test.ts  (uses a fake token only)
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { validateInitData } from './telegramInitData';

const TOKEN = '123456:FAKE-TEST-TOKEN';
const NOW = 1_800_000_000;

function sign(fields: Record<string, string>, token = TOKEN): string {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}
const user = JSON.stringify({ id: 42, first_name: 'Ali', username: 'ali' });

const good = validateInitData(sign({ auth_date: String(NOW - 60), query_id: 'AAA', user }), TOKEN, NOW);
assert.ok(good.ok && good.user.id === 42 && good.user.username === 'ali');

assert.deepEqual(validateInitData(sign({ auth_date: String(NOW - 60), user }, 'other:token'), TOKEN, NOW), { ok: false, error: 'INITDATA_INVALID' });
assert.deepEqual(validateInitData(sign({ auth_date: String(NOW - 86_401), user }), TOKEN, NOW), { ok: false, error: 'INITDATA_EXPIRED' });
const tampered = sign({ auth_date: String(NOW), user }).replace('Ali', 'Eve');
assert.deepEqual(validateInitData(tampered, TOKEN, NOW), { ok: false, error: 'INITDATA_INVALID' });
assert.deepEqual(validateInitData('auth_date=1&user=%7B%7D', TOKEN, NOW), { ok: false, error: 'INITDATA_INVALID' });
assert.deepEqual(validateInitData('', TOKEN, NOW), { ok: false, error: 'INITDATA_INVALID' });
console.log('telegramInitData: all checks passed');
