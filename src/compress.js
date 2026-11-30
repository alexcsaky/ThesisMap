// Optional gzip for responses (additive: bodies and shapes are unchanged; clients that do not ask for gzip get
// exactly what they got before). Helps the hosted demo on poor wifi: the results payload is about 450 KB raw,
// about 75 KB gzipped.
import { gzipSync } from 'node:zlib';

const SKIP = /^(image\/(png|jpeg|gif|webp)|font\/|application\/(zip|gzip|pdf)|video\/|audio\/)/;

export function maybeCompress(acceptEncoding, type, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''));
  if (buf.length < 1024 || SKIP.test(type || '') || !/\bgzip\b/i.test(acceptEncoding || '')) return { body: buf, encoding: null };
  return { body: gzipSync(buf, { level: 6 }), encoding: 'gzip' };
}
