// Run: npx tsx src/db/authorValidation.test.ts
import assert from 'node:assert/strict';
import { normalizeSocial, parseAuthorInput, readSocials, sanitizeSocials } from './authorValidation';

// @handle shortcuts become full https URLs.
assert.equal(normalizeSocial('telegram', '@vantora_fx'), 'https://t.me/vantora_fx');
assert.equal(normalizeSocial('instagram', '@vantora'), 'https://instagram.com/vantora');
assert.equal(normalizeSocial('x', '@vantora'), 'https://x.com/vantora');
assert.equal(normalizeSocial('youtube', '@vantora'), null); // handles are only for Telegram/Instagram/X
// Bare hosts get https://, full https is kept.
assert.equal(normalizeSocial('website', 'example.com/a'), 'https://example.com/a');
assert.equal(normalizeSocial('website', 'https://example.com'), 'https://example.com/');
assert.equal(normalizeSocial('website', 'http://example.com'), 'http://example.com/');
assert.equal(normalizeSocial('website', '   '), '');
// Dangerous or non-http(s) schemes are rejected.
for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'file:///etc/passwd', 'ftp://example.com', 'https://user:pw@example.com', 'https://localhost', '@bad handle!']) {
  assert.equal(normalizeSocial('website', bad), null, bad);
}
assert.equal(normalizeSocial('telegram', '@'), null);

// Whitelist of keys.
assert.equal(sanitizeSocials({ tiktok: 'https://tiktok.com/x' }), null);
assert.deepEqual(sanitizeSocials({ telegram: '@a', website: '' }), { telegram: 'https://t.me/a' });
assert.equal(sanitizeSocials({ website: 'javascript:alert(1)' }), null);
assert.equal(sanitizeSocials([]), null);

// Update body: javascript: URL rejected; limits enforced; PATCH leaves absent fields alone.
assert.equal(parseAuthorInput({ socials: { website: 'javascript:alert(1)' } }, true), null);
assert.equal(parseAuthorInput({ bio: 'x'.repeat(161) }, true), null);
assert.equal(parseAuthorInput({ about: 'x'.repeat(1001) }, true), null);
assert.deepEqual(parseAuthorInput({ bio: ' hi ' }, true), { bio: 'hi' });
// Old clients (no about/socials) still create fine with empty defaults.
assert.deepEqual(parseAuthorInput({ name: 'A' }, false), { name: 'A', bio: '', about: '', socials: {}, color: '#1677ff', avatar: null });
// Avatar size limit still holds.
assert.equal(parseAuthorInput({ avatar: 'data:image/jpeg;base64,' + 'A'.repeat(60000) }, true), null);
assert.ok(parseAuthorInput({ avatar: 'data:image/jpeg;base64,' + 'A'.repeat(20000) }, true));

// Stored junk never leaks out.
assert.deepEqual(readSocials({ telegram: 'javascript:x', x: 'https://x.com/a', evil: 'https://e.com' }), { x: 'https://x.com/a' });
assert.deepEqual(readSocials(null), {});
console.log('authorValidation: ok');
