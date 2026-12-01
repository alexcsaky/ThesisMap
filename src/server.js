// ThesisMap server: one Node process, no build step. Serves the UI from public/ and a JSON API.
// Run: npm start  (PORT defaults to 3000)
import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { ROOT } from './cache.js';
import { loadLibrary } from './library.js';
import { classifyOpportunity } from './classify.js';
import { rank } from './ranking.js';
import { rankingConfig } from './config.js';
import { newSession, advance, sessionTemplates, matchTemplates } from './elicitation.js';
import { buildMap, compareFirstRead, findGaps } from './results.js';
import { saveSession, loadSession, listSessions, privateApps, privateTalent } from './store.js';
import { uploadApplications, uploadTalent, privateOpportunities, toOpportunity } from './private.js';
import { reliabilityAdapter, statusesFor, request as requestReliability, configured as reliabilityConfigured, subjectsFor } from './reliability.js';
import { llmStatus } from './llm.js';
import { runPersona, personaInput, PERSONA } from './persona.js';
import { loadAllResearch, enqueueResearch, researchState, researchProgress } from './research/runner.js';
import { draftRfp } from './research/gaps.js';
import { buildPortfolio, othersLikely } from './portfolio.js';
import { evaluationSummary, blindSetCsv, importRatings } from './evaluation.js';
import { pipelineRows, overviewFigures } from './console.js';

const PORT = Number(process.env.PORT || 3000);
const PUB = join(ROOT, 'public');
const OPP_FILE = join(ROOT, 'data', 'opportunities.json');
const PLANS = JSON.parse(readFileSync(join(ROOT, 'data', 'library', 'gap-plans.json'), 'utf8'));

// Keyed on the file's mtime, but never trusts a zero: some hosts give every file an mtime of 0, and a cache that starts
// at 0 would then never load the file. Load whenever nothing is loaded yet, or the mtime changed.
let oppCache = { mtime: null, data: null };
/** When the public listings were last fetched from the platforms (the file's build time if no listing says). */
function listingsFetchedAt() {
  const po = publicOpportunities();
  return po.opportunities.reduce((m, o) => (o.fetched_at && (!m || o.fetched_at > m) ? o.fetched_at : m), null) || po.generated_at;
}
function publicOpportunities() {
  if (!existsSync(OPP_FILE)) return { generated_at: null, opportunities: [], sources: {} };
  const m = statSync(OPP_FILE).mtimeMs;
  if (!oppCache.data || m !== oppCache.mtime) {
    const d = JSON.parse(readFileSync(OPP_FILE, 'utf8'));
    for (const o of d.opportunities) o._ivs = classifyOpportunity(o);
    oppCache = { mtime: m, data: d };
  }
  return oppCache.data;
}
let researchMemo = { at: 0, data: {} };
function research() {
  if (Date.now() - researchMemo.at > 15000) researchMemo = { at: Date.now(), data: loadAllResearch() };
  return researchMemo.data;
}
function allOpportunities() {
  const R = research();
  const priv = privateOpportunities().map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  return [...publicOpportunities().opportunities, ...priv].map((o) => { o._research = R[o.id] || null; return o; });
}
// What the card shows from research (kept compact).
function researchView(o) {
  const r = o._research;
  if (!r) return { state: researchState(o.id), progress: researchProgress(o.id) };
  return { state: researchState(o.id), progress: researchProgress(o.id), ran_at: r.ran_at, llm: r.llm?.enabled ? r.llm.worker_model || r.llm.model : null, claims: r.claims, delivery: r.delivery, structure: r.structure, review: r.review };
}

function funderFor(s) {
  const tmpl = sessionTemplates(s);
  return { ...s.funder, _templateById: Object.fromEntries(tmpl.map((t) => [t.id, t])) };
}

function slim(r) {
  const o = r.opportunity;
  return {
    id: r.id, fallback: !!r.fallback, excluded: r.excluded,
    opportunity: { id: o.id, title: o.title, what: o.what, who: o.who, amount: o.amount, source: o.source, source_label: o.source_label, source_url: o.source_url, also_listed: o.also_listed || [], fetched_at: o.fetched_at, closes_at: o.closes_at || null, claims: o.claims, signals: o.signals, platform_tags: o.platform_tags, private: !!o.private, cited: o.cited },
    gate: r.gate, fit: r.fit,
    interventions: Object.fromEntries(Object.entries(r.interventions).sort((a, b) => b[1].score - a[1].score).slice(0, 4)),
    reliability: statusesFor(o),
    research: researchView(o),
  };
}

function results(s) {
  const opps = allOpportunities();
  const ranked = rank(opps, funderFor(s), reliabilityAdapter);
  const map = buildMap(s, ranked);
  const comparison = compareFirstRead(s, ranked);
  const gaps = findGaps(s, ranked, opps, PLANS);
  // Background reliability checks for what is shown (never blocks).
  if (reliabilityConfigured()) for (const r of ranked.shortlist) for (const sub of subjectsFor(r.opportunity)) requestReliability(sub);
  const shownIds = ranked.shortlist.map((r) => r.id);
  if (JSON.stringify(s.shown.at(-1)?.ids) !== JSON.stringify(shownIds)) {
    s.shown.push({ at: new Date().toISOString(), ids: shownIds, items: ranked.shortlist.map((r, i) => ({ id: r.id, title: r.opportunity.title, rank: i + 1, gate_passed: r.gate.passed, gate_by_exception: !!(r.gate.passed && r.gate.little_public_record), fit: r.fit.score, fallback: !!r.fallback })), fallback_used: ranked.fallback_used, config: { gate: ranked.config_snapshot.gate, fit: ranked.config_snapshot.fit } });
    s.events.push({ at: new Date().toISOString(), type: 'results_shown', n: shownIds.length });
    saveSession(s);
  }
  return {
    counts: ranked.counts, fallback_used: ranked.fallback_used,
    shortlist: ranked.shortlist.map(slim),
    gate_failed_close: ranked.gate_failed_close.map(slim),
    map, comparison, gaps,
    portfolio: buildPortfolio(ranked, funderFor(s), sessionTemplates(s)),
    templates: sessionTemplates(s),
    data_as_of: publicOpportunities().generated_at,
  };
}

// ---------- HTTP plumbing ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.csv': 'text/csv', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.webm': 'video/webm', '.png': 'image/png' };
function send(res, code, body, type = 'application/json') {
  let payload = type === 'application/json' ? JSON.stringify(body) : body;
  const headers = { 'content-type': type, 'cache-control': 'no-store' };
  // Compress text responses when the client accepts it (results payloads are a few hundred KB; demos may run on poor wifi).
  const accepts = /\bgzip\b/.test(res.req?.headers?.['accept-encoding'] || '');
  if (accepts && !/woff2|png|webm/.test(type) && Buffer.byteLength(payload) > 2048) {
    payload = gzipSync(payload);
    headers['content-encoding'] = 'gzip';
    headers.vary = 'accept-encoding';
  }
  res.writeHead(code, headers);
  res.end(payload);
}
async function body(req) {
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > 5e6) throw Object.assign(new Error('The request body is over 5 MB.'), { status: 413 }); }
  if (!data) return {};
  try { return JSON.parse(data); } catch {
    // A caller's mistake, not a server fault: answer 400 with a plain reason.
    throw Object.assign(new Error('The request body is not valid JSON.'), { status: 400 });
  }
}
function csvEscape(v) { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

function logRows(sessions) {
  const rows = [];
  for (const s of sessions) {
    const base = { session: s.id, started: s.created_at, persona: s.persona || '', templates: s.funder.templates.map((t) => `${t.id}:${t.status}`).join(' '), typical_grant: s.funder.money.typical_grant?.best || '', first_read: s.first_read?.text || '' };
    if (!s.decisions.length) rows.push({ ...base, decision_at: '', option: '', decision: '', amount: '', note: '', tool_rank: '', gate_passed: '', gate_by_exception: '' });
    for (const d of s.decisions) rows.push({ ...base, decision_at: d.at, option: d.title, decision: d.decision, amount: d.amount || '', note: d.note || '', tool_rank: d.tool_rank ?? '', gate_passed: d.gate_passed ?? '', gate_by_exception: d.gate_at_decision ? !!d.gate_at_decision.by_exception : '' });
  }
  return rows;
}

const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });

route('GET', '/api/status', () => {
  const lib = loadLibrary();
  const po = publicOpportunities();
  return {
    llm: llmStatus(),
    reliability: { configured: reliabilityConfigured(), note: reliabilityConfigured() ? 'Checks run in the background; results cached 14 days.' : 'Not connected. Set RELIABILITY_API_URL and RELIABILITY_API_KEY to enable.' },
    library: { templates: lib.templates.length, interventions: lib.interventions.length },
    // generated_at is when the file was built (possibly from cached responses); listings_fetched_at is when the listings
    // themselves were last fetched from the platforms, which is what "fetched" should mean on screen.
    data: { generated_at: po.generated_at, listings_fetched_at: listingsFetchedAt(), sources: po.sources, count: po.opportunities.length },
    private: { applications: privateApps.list().length, talent: privateTalent.list().length },
  };
});
route('GET', '/api/library', () => loadLibrary());
route('GET', '/api/config', () => rankingConfig());
route('POST', '/api/sessions', async (req) => { const b = await body(req); return saveSession(newSession({ persona: b.persona || null })); });
route('GET', '/api/sessions', () => listSessions().map((s) => ({ id: s.id, created_at: s.created_at, stage: s.stage, persona: s.persona, decisions: s.decisions.length, name: s.name || null })).sort((a, b) => b.created_at.localeCompare(a.created_at)));
// Additive: a label for a thesis, so a team can tell its theses apart. The funder's statements are untouched.
route('POST', '/api/sessions/:id/name', async (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const b = await body(req);
  const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  s.name = name || null;
  s.events.push({ at: new Date().toISOString(), type: 'renamed', name: s.name });
  return saveSession(s);
});
// Additive: the funder removes a filter the tool inferred from their words (for example from a summary correction).
// Their statements stay verbatim; the removal is logged as an event so the decision log shows it.
route('POST', '/api/sessions/:id/filters/remove', async (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const b = await body(req);
  const c = (s.funder.constraints ||= {});
  const kind = String(b.kind || '');
  const value = b.value == null ? null : String(b.value);
  let removed = false;
  if (kind === 'intervention' && (c.exclude_interventions || []).includes(value)) { c.exclude_interventions = c.exclude_interventions.filter((x) => x !== value); removed = true; }
  else if (kind === 'keyword' && (c.exclude_keywords || []).includes(value)) { c.exclude_keywords = c.exclude_keywords.filter((x) => x !== value); removed = true; }
  else if (kind === 'organisations_only' && c.organisations_only) { c.organisations_only = false; removed = true; }
  else if (kind === 'max_ask' && c.max_ask_usd) { c.max_ask_usd = null; removed = true; }
  if (!removed) return { error: 'No such filter is in force.', _code: 400 };
  s.events.push({ at: new Date().toISOString(), type: 'filter_removed', kind, value });
  return saveSession(s);
});
route('GET', '/api/sessions/:id', (req, p) => loadSession(p.id) || { error: 'not found', _code: 404 });
route('POST', '/api/sessions/:id/reply', async (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const b = await body(req);
  if ((b.text != null && typeof b.text !== 'string') || (b.choice != null && typeof b.choice !== 'string')) return { error: '"text" and "choice", if given, must be strings.', _code: 400 };
  await advance(s, b);
  return saveSession(s);
});
route('GET', '/api/sessions/:id/results', (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  if (!s.first_read) return { error: 'Record your first read before seeing recommendations.', _code: 409 };
  return results(s);
});
route('POST', '/api/sessions/:id/decision', async (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const b = await body(req);
  // A caller's mistake is answered as such rather than logged: the decision must be fund, maybe or pass, for a known option.
  if (!['fund', 'maybe', 'pass'].includes(b.decision)) return { error: 'decision must be "fund", "maybe" or "pass".', _code: 400 };
  if (b.amount != null && b.amount !== '' && !(Number.isFinite(Number(b.amount)) && Number(b.amount) >= 0)) return { error: 'amount must be a number of dollars, 0 or more, or left out.', _code: 400 };
  const shown = s.shown.at(-1)?.items || [];
  const item = shown.find((x) => x.id === b.opportunity_id);
  const opp = allOpportunities().find((o) => o.id === b.opportunity_id);
  if (!opp && !item) return { error: 'opportunity_id does not match any open listing or private application.', _code: 400 };
  // Additive: the gate result for this option at the moment of the decision, for any option (gate_passed above stays
  // what the shortlist showed, null when the option was not on it).
  let gateAt = null;
  if (s.first_read && opp) {
    try { const r = rankFor(s).all?.find((x) => x.id === b.opportunity_id); if (r) gateAt = { passed: r.gate.passed, little_public_record: !!r.gate.little_public_record, by_exception: !!(r.gate.passed && r.gate.little_public_record && r.gate.checks.some((c) => c.id === 'track' && c.result === 'pass')) }; } catch { gateAt = null; }
  }
  s.decisions.push({ at: new Date().toISOString(), opportunity_id: b.opportunity_id, title: opp?.title || b.opportunity_id, decision: b.decision, amount: b.amount || null, note: b.note || '', tool_rank: item?.rank ?? null, gate_passed: item?.gate_passed ?? null, fallback: item?.fallback ?? null, in_shortlist: !!item, gate_at_decision: gateAt });
  s.events.push({ at: new Date().toISOString(), type: 'decision', decision: b.decision, opportunity_id: b.opportunity_id });
  return saveSession(s);
});
route('GET', '/api/sessions/:id/export', (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  return { exported_at: new Date().toISOString(), format: 'thesismap-decision-log/v1', session: s };
});
route('GET', '/api/log/export', (req, p, url) => {
  const sessions = listSessions();
  if (url.searchParams.get('format') === 'csv') {
    const rows = logRows(sessions);
    const keys = Object.keys(rows[0] || { session: '' });
    return { _raw: [keys.join(','), ...rows.map((r) => keys.map((k) => csvEscape(r[k])).join(','))].join('\n'), _type: 'text/csv' };
  }
  return { exported_at: new Date().toISOString(), format: 'thesismap-decision-log/v1', sessions };
});
// An upload replaces what is loaded, so a malformed or empty one is refused rather than wiping the stack (DELETE clears it).
function uploadProblem(b) {
  if (!['csv', 'json'].includes(b.format)) return '"format" must be "csv" or "json".';
  if (typeof b.content !== 'string' || !b.content.trim()) return '"content" must be the file\'s text. To remove what is loaded, use DELETE.';
  if (b.format === 'json') { try { const d = JSON.parse(b.content); const rows = Array.isArray(d) ? d : d.applications || d.rows || []; if (!rows.length) return 'The JSON holds no rows (an array, or { "rows": [...] }).'; } catch { return 'The content is not valid JSON.'; } }
  else if (b.content.trim().split(/\r?\n/).filter((l) => l.trim()).length < 2) return 'The CSV has a header but no rows.';
  return null;
}
route('POST', '/api/private/applications', async (req) => { const b = await body(req); const bad = uploadProblem(b); return bad ? { error: bad, _code: 400 } : uploadApplications(b); });
route('DELETE', '/api/private/applications', () => { privateApps.save([]); return { count: 0 }; });
route('POST', '/api/private/talent', async (req) => { const b = await body(req); const bad = uploadProblem(b); return bad ? { error: bad, _code: 400 } : uploadTalent(b); });
route('DELETE', '/api/private/talent', () => { privateTalent.save([]); return { count: 0 }; });
route('GET', '/api/reliability/:id', (req, p) => {
  const o = allOpportunities().find((x) => x.id === decodeURIComponent(p.id));
  return o ? { configured: reliabilityConfigured(), subjects: statusesFor(o) } : { error: 'not found', _code: 404 };
});
route('POST', '/api/research/:id', (req, p) => {
  const opps = allOpportunities();
  const o = opps.find((x) => x.id === decodeURIComponent(p.id));
  return o ? { state: enqueueResearch(o, opps) } : { error: 'not found', _code: 404 };
});
route('GET', '/api/research/:id', (req, p) => {
  researchMemo.at = 0;
  const o = allOpportunities().find((x) => x.id === decodeURIComponent(p.id));
  return o ? researchView(o) : { error: 'not found', _code: 404 };
});
route('POST', '/api/sessions/:id/rfp', async (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const b = await body(req);
  const r = results(s);
  const gap = r.gaps[Number(b.index) || 0];
  return gap ? draftRfp(gap, s.funder) : { error: 'no such gap', _code: 404 };
});
// ---------- console views (additive; read-only summaries of the same ranking) ----------
function rankFor(s) { return rank(allOpportunities(), funderFor(s), reliabilityAdapter); }
function withFirstRead(p, fn) {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  if (!s.first_read) return { error: 'Record your first read before seeing recommendations.', _code: 409 };
  return fn(s);
}
route('GET', '/api/sessions/:id/pipeline', (req, p, url) => withFirstRead(p, (s) => {
  const ranked = rankFor(s);
  const scope = url.searchParams.get('scope') === 'all' ? 'all' : 'close';
  return { counts: ranked.counts, fallback_used: ranked.fallback_used, data_as_of: listingsFetchedAt(), budget: s.funder.money?.total_budget || null, typical_grant: s.funder.money?.typical_grant?.best || null, scope, rows: pipelineRows(ranked, s, { scope }) };
}));
route('GET', '/api/sessions/:id/overview', (req, p) => withFirstRead(p, (s) => overviewFigures(rankFor(s), s, { dataAsOf: listingsFetchedAt(), templates: sessionTemplates(s) })));
route('GET', '/api/sessions/:id/opportunities/:oid', (req, p) => withFirstRead(p, (s) => {
  const ranked = rankFor(s);
  const oid = decodeURIComponent(p.oid);
  const r = ranked.all.find((x) => x.id === oid);
  if (!r) return { error: 'not found', _code: 404 };
  const i = ranked.shortlist.findIndex((x) => x.id === oid);
  const close = !r.excluded && r.fit.score >= ranked.config_snapshot.fit.close_match_threshold;
  return { ...slim(i >= 0 ? ranked.shortlist[i] : r), shortlist_rank: i >= 0 ? i + 1 : null, close_match: close, fit_threshold: ranked.config_snapshot.fit.close_match_threshold, others_likely: othersLikely(r.opportunity) };
}));
route('GET', '/api/eval', () => evaluationSummary());
route('GET', '/api/eval/blind-set', (req, p, url) => {
  const s = [...listSessions()].filter((x) => x.first_read).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!s) return { error: 'Complete one session first: the blind set is drawn from options close to that funder.', _code: 409 };
  const ranked = rank(allOpportunities(), funderFor(s), reliabilityAdapter);
  return { _raw: blindSetCsv(ranked, Number(url.searchParams.get('n')) || 20), _type: 'text/csv' };
});
route('POST', '/api/eval/ratings', async (req) => { const b = await body(req); const r = await importRatings(typeof b.content === 'string' ? b.content : '', typeof b.rater === 'string' && b.rater.trim() ? b.rater : 'anonymous'); return r?.error ? { ...r, _code: 400 } : r; });
route('POST', '/api/persona', async () => { const s = await runPersona(); return saveSession(s); });
route('GET', '/api/persona', () => ({ id: PERSONA.id, name: PERSONA.name, description: PERSONA.description }));
// Next scripted answer for the demo persona; the UI then sends it through the normal reply endpoint.
route('GET', '/api/sessions/:id/persona-next', (req, p) => {
  const s = loadSession(p.id);
  if (!s) return { error: 'not found', _code: 404 };
  const cruxIndex = s.turns.filter((t) => t.role === 'funder' && t.stage === 'crux').length;
  return personaInput(s, cruxIndex) || { done: true };
});

// ---------- integration points for other grantmaking software (stateless) ----------
route('GET', '/api/v1/templates', () => { const l = loadLibrary(); return { templates: l.templates, interventions: l.interventions }; });
route('POST', '/api/v1/match', async (req) => {
  const b = await body(req);
  if (!Array.isArray(b.statements) || !b.statements.some((t) => String(t ?? '').trim())) return { error: 'Expected a "statements" array holding the funder\'s own words.', _code: 400 };
  const statements = b.statements.map((t, i) => ({ id: `q${i + 1}`, text: String(t) }));
  return { matches: await matchTemplates(statements) };
});
route('POST', '/api/v1/rank', async (req) => {
  // Body: { funder: { templates:[{id,status,steps}], money:{typical_grant:{best}}, constraints:{} }, opportunities?: [records], include_public?: true }
  const b = await body(req);
  // A funder with no known threat model would rank nothing and look like an empty pipeline; say what is expected instead.
  const known = new Set(loadLibrary().templates.map((t) => t.id));
  const tpls = b.funder && typeof b.funder === 'object' && Array.isArray(b.funder.templates) ? b.funder.templates : null;
  if (!tpls || !tpls.some((t) => t && known.has(t.id))) return { error: `Expected "funder.templates": an array of { id, status, steps } using template ids from GET /api/v1/templates (${[...known].join(', ')}).`, _code: 400 };
  if (b.opportunities != null && !Array.isArray(b.opportunities)) return { error: '"opportunities", if given, must be an array of records.', _code: 400 };
  const extra = (b.opportunities || []).map((r, i) => { const o = r.id && r.amount ? r : toOpportunity(r, i); return { ...o, _ivs: classifyOpportunity(o) }; });
  const pool = [...(b.include_public === false ? [] : publicOpportunities().opportunities), ...extra];
  const ranked = rank(pool, b.funder || {}, reliabilityAdapter);
  return { counts: ranked.counts, fallback_used: ranked.fallback_used, shortlist: ranked.shortlist.map(slim) };
});

// Access control for hosted use: set THESISMAP_PASSWORD and every request needs HTTP Basic auth with that
// password (any user name). Unset (local use) means open.
const PASSWORD = process.env.THESISMAP_PASSWORD || '';
const digest = (s) => createHash('sha256').update(s).digest();
function authorised(req) {
  if (!PASSWORD) return true;
  const m = (req.headers.authorization || '').match(/^Basic\s+(.+)$/i);
  if (!m) return false;
  const pass = Buffer.from(m[1], 'base64').toString('utf8').split(':').slice(1).join(':');
  return timingSafeEqual(digest(pass), digest(PASSWORD));
}

createServer(async (req, res) => {
  if (!authorised(req)) {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="ThesisMap", charset="UTF-8"', 'content-type': 'text/plain' });
    return res.end('ThesisMap: sign in with the password you were given (any user name).');
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      for (const r of routes) {
        const m = req.method === r.method && url.pathname.match(r.re);
        if (!m) continue;
        const out = await r.fn(req, m.groups || {}, url);
        if (out?._raw) return send(res, 200, out._raw, out._type);
        if (out && out._code) { const { _code, ...rest } = out; return send(res, _code, rest); }
        return send(res, 200, out);
      }
      return send(res, 404, { error: 'no such endpoint' });
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (path === '/' || !extname(path)) path = '/index.html';
    const file = join(PUB, path);
    if (!file.startsWith(PUB) || !existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, readFileSync(file), MIME[extname(file)] || 'application/octet-stream');
  } catch (e) {
    const st = e.status >= 400 && e.status < 500 ? e.status : 500; // a caller's mistake keeps its 4xx; anything else is a server fault
    if (st === 500) console.error(e);
    send(res, st, { error: e.message });
  }
}).listen(PORT, () => console.log(`ThesisMap on http://localhost:${PORT}  (LLM: ${llmStatus().enabled ? 'on' : 'off'}; reliability API: ${reliabilityConfigured() ? 'on' : 'stub'})`));
