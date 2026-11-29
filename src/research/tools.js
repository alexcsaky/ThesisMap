// Evidence tools for the research agents. Every call goes through the cache (URL + fetch date) and uses an
// official API: Semantic Scholar Graph API, arXiv API, Crossref, OpenReview, GitHub REST, Manifund's MCP server,
// and grantmaking.ai's public API. Each function returns plain data plus the URL a person can open to check it.
import { fetchCached } from '../cache.js';

const S2 = 'https://api.semanticscholar.org/graph/v1';
const s2Headers = () => (process.env.S2_API_KEY ? { 'x-api-key': process.env.S2_API_KEY } : {});

export const norm = (s = '') => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Token-set similarity between two titles (0..1). */
export function titleSim(a, b) {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2)), B = new Set(norm(b).split(' ').filter((w) => w.length > 2));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size) * (Math.min(A.size, B.size) / Math.max(A.size, B.size)) ** 0.3;
}
/** Does a person's name plausibly appear in an author list? Surname match plus first initial. */
export function nameInAuthors(name, authors = []) {
  const parts = norm(name).split(' ').filter(Boolean);
  if (parts.length < 2) return false;
  const last = parts[parts.length - 1], first = parts[0][0];
  return authors.some((a) => { const p = norm(a).split(' '); return p[p.length - 1] === last && p[0]?.[0] === first; });
}

// ---------- Semantic Scholar ----------
export async function s2SearchPaper(title, { limit = 3 } = {}) {
  const url = `${S2}/paper/search?query=${encodeURIComponent(title.slice(0, 200))}&limit=${limit}&fields=title,year,venue,authors,externalIds,url,citationCount,publicationDate`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 14, minIntervalMs: 1200, headers: s2Headers() });
  return { ok: r.status === 200, status: r.status, url, papers: (r.data?.data || []).map((p) => ({ title: p.title, year: p.year, venue: p.venue, authors: (p.authors || []).map((a) => a.name), url: p.url, ids: p.externalIds || {}, citations: p.citationCount, date: p.publicationDate })) };
}
export async function s2RecentTopicPapers(query, { limit = 20, fromYear = new Date().getFullYear() - 2 } = {}) {
  const url = `${S2}/paper/search?query=${encodeURIComponent(query.slice(0, 200))}&limit=${limit}&year=${fromYear}-&fields=title,year,venue,authors,url,citationCount`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 14, minIntervalMs: 1200, headers: s2Headers() });
  return { ok: r.status === 200, status: r.status, url, total: r.data?.total ?? null, papers: (r.data?.data || []).map((p) => ({ title: p.title, year: p.year, venue: p.venue, authors: (p.authors || []).map((a) => ({ name: a.name, id: a.authorId })), url: p.url, citations: p.citationCount })) };
}

// ---------- arXiv ----------
export async function arxivById(id) {
  const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`;
  const r = await fetchCached(url, { as: 'text', maxAgeHours: 24 * 30, minIntervalMs: 3500 });
  const xml = typeof r.data === 'string' ? r.data : '';
  const entry = xml.split('<entry>')[1] || '';
  const title = (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim();
  const authors = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1].trim());
  const published = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.slice(0, 10) || null;
  return { ok: r.status === 200 && Boolean(title) && !/^Error/i.test(title), unknown: r.status !== 200, url: `https://arxiv.org/abs/${id}`, title, authors, published };
}

export async function arxivSearchTitle(title) {
  const q = norm(title).split(' ').filter((w) => w.length > 3).slice(0, 8).map((w) => `ti:${w}`).join('+AND+');
  if (!q) return { ok: false, papers: [] };
  const url = `https://export.arxiv.org/api/query?search_query=${q}&max_results=3`;
  const r = await fetchCached(url, { as: 'text', maxAgeHours: 24 * 14, minIntervalMs: 3500 });
  const xml = typeof r.data === 'string' ? r.data : '';
  const papers = xml.split('<entry>').slice(1).map((e) => ({
    title: (e.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim(),
    authors: [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1].trim()),
    url: (e.match(/<id>([^<]+)<\/id>/)?.[1] || '').replace('http://', 'https://'),
    year: Number((e.match(/<published>(\d{4})/) || [])[1]) || null,
  }));
  return { ok: r.status === 200, url, papers };
}

// ---------- DOIs: registry-neutral existence check (doi.org handle API), metadata from Crossref or DataCite ----------
export async function crossrefDoi(doiRaw) {
  const doi = String(doiRaw).replace(/\\/g, '').replace(/[.,;]+$/, '');
  const h = await fetchCached(`https://doi.org/api/handles/${encodeURIComponent(doi)}`, { maxAgeHours: 24 * 30, minIntervalMs: 500 });
  const code = h.data?.responseCode;
  if (h.status !== 200 && h.status !== 404) return { ok: false, unknown: true, url: `https://doi.org/${doi}`, title: '', authors: [], note: `doi.org could not be reached (HTTP ${h.status})` };
  if (code !== 1) return { ok: false, unknown: false, url: `https://doi.org/${doi}`, title: '', authors: [], note: 'DOI is not registered' };
  const c = await fetchCached(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { maxAgeHours: 24 * 30, minIntervalMs: 1000 });
  const m = c.status === 200 ? c.data?.message : null;
  if (m) return { ok: true, registry: 'Crossref', url: `https://doi.org/${doi}`, title: m.title?.[0] || '', authors: (m.author || []).map((a) => `${a.given || ''} ${a.family || ''}`.trim()), year: m.issued?.['date-parts']?.[0]?.[0] || null, venue: m['container-title']?.[0] || '' };
  const d = await fetchCached(`https://api.datacite.org/dois/${encodeURIComponent(doi)}`, { maxAgeHours: 24 * 30, minIntervalMs: 1000 });
  const a = d.status === 200 ? d.data?.data?.attributes : null;
  return { ok: true, registry: a ? 'DataCite' : 'doi.org', url: `https://doi.org/${doi}`, title: a?.titles?.[0]?.title || '', authors: (a?.creators || []).map((x) => x.name || `${x.givenName || ''} ${x.familyName || ''}`.trim()), year: a?.publicationYear || null, venue: a?.publisher?.name || a?.publisher || '' };
}

// ---------- OpenReview ----------
export async function openreviewSearch(term) {
  const url = `https://api.openreview.net/notes/search?term=${encodeURIComponent(term.slice(0, 150))}&limit=5&content=all&group=all&source=all`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 14, minIntervalMs: 1500 });
  return { ok: r.status === 200, url, notes: (r.data?.notes || []).map((n) => ({ title: n.content?.title?.value || n.content?.title || '', authors: n.content?.authors?.value || n.content?.authors || [], venue: n.content?.venue?.value || n.content?.venue || '', url: `https://openreview.net/forum?id=${n.forum || n.id}` })) };
}

// ---------- GitHub ----------
export async function githubRepo(fullName) {
  const url = `https://api.github.com/repos/${fullName}`;
  const headers = { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const r = await fetchCached(url, { maxAgeHours: 24 * 7, minIntervalMs: 1000, headers });
  if (r.status === 404) return { ok: true, exists: false, url: `https://github.com/${fullName}` };
  if (r.status !== 200) return { ok: false, status: r.status, url: `https://github.com/${fullName}` };
  const d = r.data;
  return { ok: true, exists: true, url: d.html_url, created: d.created_at?.slice(0, 10), pushed: d.pushed_at?.slice(0, 10), stars: d.stargazers_count, forks: d.forks_count, owner: d.owner?.login, description: d.description };
}

// ---------- Any cited web page (one GET, as a person clicking the link would) ----------
/** Minimal robots.txt check for the "User-agent: *" group (cached). Unknown or unreachable robots = allowed. */
export async function robotsAllows(url) {
  try {
    const u = new URL(url);
    const r = await fetchCached(`${u.origin}/robots.txt`, { as: 'text', maxAgeHours: 24 * 7, minIntervalMs: 500 });
    if (r.status >= 400 || typeof r.data !== 'string') return true;
    let applies = false; const rules = [];
    for (const raw of r.data.split('\n')) {
      const line = raw.split('#')[0].trim();
      const [k, ...rest] = line.split(':'); const v = rest.join(':').trim();
      if (/^user-agent$/i.test(k)) applies = v === '*';
      else if (applies && /^(dis)?allow$/i.test(k) && v) rules.push({ allow: /^allow$/i.test(k), path: v });
    }
    const match = rules.filter((x) => u.pathname.startsWith(x.path.replace(/\*.*$/, ''))).sort((a, b) => b.path.length - a.path.length)[0];
    return !match || match.allow;
  } catch { return true; }
}

export async function pageCheck(url) {
  if (!(await robotsAllows(url))) return { ok: false, status: 'robots', url, error: 'robots.txt disallows this path; not fetched' };
  try {
    const r = await fetchCached(url, { as: 'text', maxAgeHours: 24 * 7, minIntervalMs: 1500, headers: { accept: 'text/html,application/pdf' } });
    const title = typeof r.data === 'string' ? (r.data.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim() : '';
    return { ok: r.status < 400, status: r.status, url, title };
  } catch (e) {
    return { ok: false, status: 0, url, error: e.message };
  }
}

// ---------- Manifund MCP (official agent interface, https://manifund.org/api/mcp) ----------
export async function manifundMcp(tool, args) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
  const r = await fetchCached('https://manifund.org/api/mcp', {
    method: 'POST', body, as: 'text', maxAgeHours: 24 * 3, minIntervalMs: 1200,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    cacheKey: `https://manifund.org/api/mcp#${tool}:${JSON.stringify(args)}`,
  });
  const line = String(r.data || '').split('\n').find((l) => l.startsWith('data: '));
  if (!line) return { ok: false, status: r.status };
  try {
    const msg = JSON.parse(line.slice(6));
    const text = msg.result?.content?.[0]?.text ?? '';
    if (msg.result?.isError || /^MCP error|^No (user|project) found/i.test(text)) return { ok: false, error: text };
    try { return { ok: true, data: JSON.parse(text), fetched_at: r.fetched_at }; } catch { return { ok: true, data: text, fetched_at: r.fetched_at }; }
  } catch (e) { return { ok: false, error: e.message }; }
}
export async function manifundUser(username) { return manifundMcp('get_user', { username }); }
export async function manifundComments(slug) { return manifundMcp('get_comments', { project_slug: slug }); }
export async function manifundProject(slug) { return manifundMcp('get_project', { slug }); }

// ---------- grantmaking.ai public grants ----------
export async function grantsByFunderName(name) {
  const url = `https://app.grantmaking.ai/api/v1/grants?funderQuery=${encodeURIComponent(name)}&limit=50`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 7 });
  return { ok: r.status === 200, url, grants: r.data?.data || [], total: r.data?.meta?.total ?? 0 };
}

/** Every public grant in grantmaking.ai's database (about 2,850), cached for a week. Used for budget
 *  comparables, prior-funding checks and gap verification. */
let grantsMemo = null;
export async function allGrants() {
  if (grantsMemo) return grantsMemo;
  const out = [];
  for (let offset = 0; offset < 10000; offset += 100) {
    const r = await fetchCached(`https://app.grantmaking.ai/api/v1/grants?limit=100&offset=${offset}`, { maxAgeHours: 24 * 7 });
    const rows = r.data?.data || [];
    out.push(...rows);
    if (rows.length < 100) break;
  }
  grantsMemo = out;
  return out;
}

// ---------- OpenAlex (free scholarly index; used instead of Semantic Scholar unless S2_API_KEY is set) ----------
const OA = 'https://api.openalex.org/works';
function oaWork(w) {
  return {
    title: w.display_name, year: w.publication_year, url: w.doi || w.id, citations: w.cited_by_count,
    venue: w.primary_location?.source?.display_name || '',
    authors: (w.authorships || []).map((a) => ({ name: a.author?.display_name, id: a.author?.id })).filter((a) => a.name),
  };
}
/** Boolean search over titles and abstracts, e.g. '"situational awareness" AND evaluation AND ("language model" OR LLM)'. */
export async function openalexSearch(query, { fromYear = null, perPage = 20 } = {}) {
  const filter = [`title_and_abstract.search:${query}`, fromYear ? `from_publication_date:${fromYear}-01-01` : null].filter(Boolean).join(',');
  const url = `${OA}?filter=${encodeURIComponent(filter)}&per-page=${perPage}&sort=cited_by_count:desc&select=id,doi,display_name,publication_year,authorships,cited_by_count,primary_location`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 14, minIntervalMs: 250 });
  return { ok: r.status === 200, status: r.status, url: `https://openalex.org/works?filter=${encodeURIComponent(filter)}`, total: r.data?.meta?.count ?? null, papers: (r.data?.results || []).map(oaWork) };
}
export async function openalexTitle(title, { perPage = 3 } = {}) {
  const words = norm(title).split(' ').filter((w) => w.length > 3).slice(0, 10);
  if (!words.length) return { ok: false, papers: [] };
  const url = `${OA}?filter=${encodeURIComponent(`title.search:${words.join(' ')}`)}&per-page=${perPage}&select=id,doi,display_name,publication_year,authorships,cited_by_count,primary_location`;
  const r = await fetchCached(url, { maxAgeHours: 24 * 14, minIntervalMs: 250 });
  return { ok: r.status === 200, status: r.status, url, papers: (r.data?.results || []).map((w) => { const x = oaWork(w); return { ...x, authors: x.authors.map((a) => a.name) }; }) };
}
/** Title search: Semantic Scholar if a key is set, else OpenAlex. Same return shape. */
export async function paperTitleSearch(title, opts) {
  return process.env.S2_API_KEY ? s2SearchPaper(title, opts) : openalexTitle(title, { perPage: opts?.limit || 3 });
}
