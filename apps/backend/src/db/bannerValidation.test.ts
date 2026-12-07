// Run: npx tsx src/db/bannerValidation.test.ts
import assert from 'node:assert/strict';
import { IMAGE_MAX, inDateRange, parseBannerInput, parseDate, sanitizeLink } from './bannerValidation';

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

// Links: app-relative or http(s) only.
assert.equal(sanitizeLink('/strategies'), '/strategies');
assert.equal(sanitizeLink('/analytics?tab=1#x'), '/analytics?tab=1#x');
assert.equal(sanitizeLink('https://example.com/a'), 'https://example.com/a');
assert.equal(sanitizeLink('example.com/a'), 'https://example.com/a');
assert.equal(sanitizeLink('  '), '');
for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '//evil.com', '/\\evil.com', '/a b', 'ftp://example.com', 'https://u:p@example.com', '/x\ny', 'java\tscript:alert(1)']) {
  assert.equal(sanitizeLink(bad), null, JSON.stringify(bad));
}
assert.equal(sanitizeLink(5), null);
assert.equal(sanitizeLink('/' + 'a'.repeat(300)), null);

// Dates.
assert.equal(parseDate(null), null);
assert.equal(parseDate(''), null);
assert.equal(parseDate('nope'), undefined);
assert.equal(parseDate(5), undefined);
assert.ok(parseDate('2026-12-07T10:00:00Z') instanceof Date);
const a = new Date('2026-12-01T00:00:00Z');
const b = new Date('2026-12-10T00:00:00Z');
assert.equal(inDateRange(a, b, new Date('2026-12-05T00:00:00Z')), true);
assert.equal(inDateRange(a, b, new Date('2026-11-30T00:00:00Z')), false);
assert.equal(inDateRange(a, b, new Date('2026-12-11T00:00:00Z')), false);
assert.equal(inDateRange(null, null, new Date()), true);
assert.equal(inDateRange(null, b, new Date('2026-12-05T00:00:00Z')), true);

// Create body.
const ok = parseBannerInput({ image: IMG, title: ' Hi ', text: 't', buttonLabel: 'Go', linkUrl: '/strategies' }, false);
assert.ok(ok);
assert.equal(ok.title, 'Hi');
assert.equal(ok.active, true);
assert.equal(ok.startsAt, null);
assert.equal(parseBannerInput({ title: 'no image' }, false), null);
assert.equal(parseBannerInput({ image: 'http://x.com/a.png' }, false), null);
assert.equal(parseBannerInput({ image: 'data:image/svg+xml;base64,AAAA' }, false), null);
assert.equal(parseBannerInput({ image: 'data:image/jpeg;base64,' + 'A'.repeat(IMAGE_MAX) }, false), null);
assert.equal(parseBannerInput({ image: IMG, title: 'x'.repeat(81) }, false), null);
assert.equal(parseBannerInput({ image: IMG, text: 'x'.repeat(201) }, false), null);
assert.equal(parseBannerInput({ image: IMG, buttonLabel: 'x'.repeat(31), linkUrl: '/a' }, false), null);
assert.equal(parseBannerInput({ image: IMG, linkUrl: 'javascript:alert(1)' }, false), null);
assert.equal(parseBannerInput({ image: IMG, buttonLabel: 'Go' }, false), null); // label without link
assert.equal(parseBannerInput({ image: IMG, linkUrl: '/strategies' }, false)?.linkUrl, '/strategies'); // link alone: whole banner clickable
assert.ok(parseBannerInput({ image: '/banners/hero-vantora-wide.webp', linkUrl: '/strategies' }, false));
assert.equal(parseBannerInput({ image: IMG, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' }, false), null);
assert.equal(parseBannerInput({ image: IMG, startsAt: 'garbage' }, false), null);
assert.equal(parseBannerInput({ image: IMG, active: 'yes' }, false), null);
assert.equal(parseBannerInput([], false), null);

assert.ok(parseBannerInput({ image: '/banners/default-globe.svg' }, false));
for (const bad of ['/banners/../x.svg', '/banners/a/b.svg', '//evil.com/a.svg', '/other/a.svg', '/banners/a.html']) assert.equal(parseBannerInput({ image: bad }, false), null, bad);

// PATCH leaves absent fields alone.
assert.deepEqual(parseBannerInput({ active: false }, true), { active: false });
assert.equal(parseBannerInput({ linkUrl: '//evil.com' }, true), null);
console.log('bannerValidation: ok');
