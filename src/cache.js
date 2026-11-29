// Cache for everything fetched from outside. Each entry records URL, fetch date and HTTP status.
// Files live under data/cache/<host>/<sha1(url)>.json so a reviewer can see exactly what was fetched and when.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// THESISMAP_STATE_DIR (hosted): everything the app writes goes under one persistent directory.
export const STATE_DIR = process.env.THESISMAP_STATE_DIR || null;
export const CACHE_DIR = STATE_DIR ? join(STATE_DIR, 'cache') : join(ROOT, 'data', 'cache');
const UA = 'ThesisMap/0.1 (prototype decision tool for grantmakers; caches responses; low request rate)';

function pathFor(url) {
  const u = new URL(url);
  const h = createHash('sha1').update(url).digest('hex').slice(0, 16);
  return join(CACHE_DIR, u.hostname, `${h}.json`);
}

export async function readCache(url) {
  try { return JSON.parse(await readFile(pathFor(url), 'utf8')); } catch { return null; }
}

async function writeCache(entry) {
  const p = pathFor(entry.url);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(entry, null, 1));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequestAt = {};

/**
 * Fetch JSON (or text) through the cache.
 * opts.maxAgeHours: reuse a cached copy younger than this (default 12h). Use Infinity for offline mode.
 * opts.minIntervalMs: politeness delay per host (default 2500ms, under grantmaking.ai's ~30/min anonymous limit).
 */
export async function fetchCached(url, opts = {}) {
  const { maxAgeHours = 12, minIntervalMs = 2500, method = 'GET', body = null, headers = {}, as = 'json', cacheKey = null } = opts;
  const key = cacheKey || url;
  const cached = await readCache(key);
  if (cached && (Date.now() - Date.parse(cached.fetched_at)) / 3.6e6 < maxAgeHours) return { ...cached, from_cache: true };
  if (process.env.THESISMAP_OFFLINE === '1') {
    if (cached) return { ...cached, from_cache: true, stale: true };
    throw new Error(`offline and no cache for ${url}`);
  }
  const host = new URL(url).hostname;
  const wait = (lastRequestAt[host] || 0) + minIntervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt[host] = Date.now();
  let res;
  for (let attempt = 0; attempt < 5; attempt++) {
    res = await fetch(url, { method, body, headers: { 'user-agent': UA, accept: 'application/json', ...headers } });
    if (res.status !== 429 && res.status !== 503) break;
    const ra = Number(res.headers.get('retry-after')) || 4 * 2 ** attempt;
    await sleep(Math.min(ra, 60) * 1000);
  }
  const text = await res.text();
  let data = text;
  if (as === 'json') { try { data = JSON.parse(text); } catch { data = null; } }
  const entry = { url: key, request_url: url, fetched_at: new Date().toISOString(), status: res.status, data };
  if (res.ok) await writeCache(entry);
  else if (cached) return { ...cached, from_cache: true, stale: true, last_error: res.status };
  return entry;
}
