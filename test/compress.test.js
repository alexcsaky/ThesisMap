// Response compression: only when the client asks, only for compressible types, round-trips exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { maybeCompress } from '../src/compress.js';

const big = JSON.stringify({ items: Array.from({ length: 400 }, (_, i) => ({ id: i, title: `Option ${i}` })) });

test('gzips large JSON when the client accepts gzip, and the bytes round-trip', () => {
  const r = maybeCompress('gzip, deflate, br', 'application/json', big);
  assert.equal(r.encoding, 'gzip');
  assert.ok(r.body.length < big.length / 3);
  assert.equal(gunzipSync(r.body).toString(), big);
});

test('leaves the body untouched when gzip is not accepted, the body is small, or the type is already compressed', () => {
  assert.equal(maybeCompress('', 'application/json', big).encoding, null);
  assert.equal(maybeCompress(undefined, 'application/json', big).body.toString(), big);
  assert.equal(maybeCompress('gzip', 'application/json', '{"ok":true}').encoding, null);
  assert.equal(maybeCompress('gzip', 'font/woff2', Buffer.alloc(4096)).encoding, null);
  assert.equal(maybeCompress('gzip', 'image/png', Buffer.alloc(4096)).encoding, null);
});
