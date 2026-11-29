// Index the writing behind the threat-model templates: fetch metadata (title, author, date, score) for
// every source URL, cache the responses, and write data/library/source-metadata.json.
// LessWrong / Alignment Forum posts use the official GraphQL API. Other sites: one GET for the page title.
// We store metadata and links only; summaries in the templates are our own words. No post bodies are kept.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, fetchCached } from '../src/cache.js';
import { loadLibrary } from '../src/library.js';

const { templates } = loadLibrary(true);
const urls = [...new Set(templates.flatMap((t) => [...t.sources.map((s) => s.url), ...t.cruxes.map((c) => c.standard_source), ...t.cruxes.flatMap((c) => (c.common_departures || []).map((d) => d.source))]).filter(Boolean))];
const out = {};

for (const url of urls) {
  const u = new URL(url);
  const m = u.pathname.match(/^\/posts\/([A-Za-z0-9]+)/);
  try {
    if (/(lesswrong\.com|alignmentforum\.org)$/.test(u.hostname) && m) {
      const query = `{ post(input: {selector: {_id: "${m[1]}"}}) { result { title postedAt baseScore commentCount user { displayName } } } }`;
      const res = await fetchCached('https://www.lesswrong.com/graphql', { method: 'POST', body: JSON.stringify({ query }), headers: { 'content-type': 'application/json' }, cacheKey: `https://www.lesswrong.com/graphql#post=${m[1]}`, maxAgeHours: 24 * 30, minIntervalMs: 1500 });
      const p = res.data?.data?.post?.result;
      out[url] = p ? { ok: true, title: p.title, author: p.user?.displayName, date: p.postedAt?.slice(0, 10), score: p.baseScore, comments: p.commentCount, via: 'LessWrong GraphQL API', fetched_at: res.fetched_at } : { ok: false, status: res.status, fetched_at: res.fetched_at };
    } else {
      const res = await fetchCached(url, { as: 'text', maxAgeHours: 24 * 30, minIntervalMs: 1500, headers: { accept: 'text/html' } });
      const title = typeof res.data === 'string' ? (res.data.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim() : '';
      out[url] = { ok: res.status < 400, status: res.status, title: title.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"'), via: 'page title', fetched_at: res.fetched_at };
    }
  } catch (e) {
    out[url] = { ok: false, error: e.message, fetched_at: new Date().toISOString() };
  }
  console.log(`${out[url].ok ? 'ok ' : 'ERR'} ${url} ${out[url].title ? `— ${out[url].title.slice(0, 70)}` : ''}`);
}
await writeFile(join(ROOT, 'data', 'library', 'source-metadata.json'), JSON.stringify(out, null, 1));
console.log(`${Object.values(out).filter((x) => x.ok).length}/${urls.length} sources resolved`);
