// JSON API client and the shared client-side state. Same-origin, relative URLs only.
import { store } from './util.js';

export async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  // Some listings carry the literal text "null" where a field was empty upstream; treat it as missing, never show it.
  const data = await res.text().then((t) => (t ? JSON.parse(t, (k, v) => (v === 'null' ? null : v)) : {})).catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}

const listeners = new Set();
export const state = {
  session: null,     // current session (thesis)
  library: null,     // { templates, interventions, templateById }
  status: null,      // /api/status
  results: null,     // /results payload for the current session
  pipeline: null,    // /pipeline payload
  overview: null,    // /overview payload
  demo: false,       // demo persona running
  statuses: {},      // template confirm selections in progress
};
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const emit = (what) => listeners.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } });

export const hasFirstRead = () => !!state.session?.first_read;
export const sid = () => state.session?.id;

export async function loadStatus() { state.status = await api('/api/status'); emit('status'); return state.status; }
/** Status for screens that only decorate with it: never throws. If /api/status fails, a screen still renders, with
 *  figures shown as "—" and `unavailable: true` so it can say so in one line. */
export const STATUS_UNAVAILABLE = Object.freeze({ unavailable: true, data: { count: null, sources: {}, generated_at: null, listings_fetched_at: null }, llm: { enabled: false }, reliability: { configured: false, note: 'Status unavailable' }, library: { templates: null, interventions: null }, private: { applications: 0, talent: 0 } });
export async function loadStatusSafe() { try { return state.status || (await loadStatus()); } catch (e) { console.warn('status unavailable', e); return STATUS_UNAVAILABLE; } }
export async function loadLibrary() {
  if (state.library) return state.library;
  const lib = await api('/api/library');
  state.library = { ...lib, templateById: Object.fromEntries(lib.templates.map((t) => [t.id, t])), interventionById: Object.fromEntries(lib.interventions.map((i) => [i.id, i])) };
  return state.library;
}
export const templateName = (id) => (id === 'own-chain' ? 'Your own chain' : state.library?.templateById?.[id]?.name || id);

function clearDerived() { state.results = null; state.pipeline = null; state.overview = null; }

export function setSession(s) {
  const changedId = state.session?.id !== s?.id;
  const gotFirstRead = !state.session?.first_read && s?.first_read;
  state.session = s;
  if (changedId || gotFirstRead) clearDerived();
  if (s?.id) store.set('thesismap.session', s.id);
  emit('session');
}
export async function newSession(persona = null) {
  state.statuses = {};
  const s = await api('/api/sessions', { method: 'POST', body: { persona } });
  setSession(s);
  return s;
}
export async function openSession(id) {
  const s = await api(`/api/sessions/${encodeURIComponent(id)}`);
  setSession(s);
  return s;
}
export async function reply(input) {
  const s = await api(`/api/sessions/${sid()}/reply`, { method: 'POST', body: input });
  setSession(s);
  return s;
}

export async function getResults(force = false) {
  if (!hasFirstRead()) return null;
  if (!state.results || force) {
    state.results = await api(`/api/sessions/${sid()}/results`);
    // The server records what was shown; refresh the session so decisions and "shown" stay in step.
    state.session = await api(`/api/sessions/${sid()}`);
    emit('counts');
  }
  return state.results;
}
export async function getPipeline(force = false) {
  if (!hasFirstRead()) return null;
  // Every open listing, flagged close_match; the views default to close matches and "All open" shows the rest.
  if (!state.pipeline || force) { state.pipeline = await api(`/api/sessions/${sid()}/pipeline?scope=all`); emit('counts'); }
  return state.pipeline;
}
export async function getOverview(force = false) {
  if (!hasFirstRead()) return null;
  if (!state.overview || force) { state.overview = await api(`/api/sessions/${sid()}/overview`); emit('counts'); } // the sidebar shows the close-match count
  return state.overview;
}
export const getOpportunity = (oid) => api(`/api/sessions/${sid()}/opportunities/${encodeURIComponent(oid)}`);

/** Record a decision. Makes sure the results were shown first, so the log keeps the tool's rank. */
export async function decide(opportunityId, decision, amount = null, note = '') {
  if (!state.results) await getResults();
  const s = await api(`/api/sessions/${sid()}/decision`, { method: 'POST', body: { opportunity_id: opportunityId, decision, amount, note } });
  state.session = s;
  state.pipeline = null; state.overview = null;
  emit('decision');
  return s;
}
export const latestDecision = (oid) => [...(state.session?.decisions || [])].reverse().find((d) => d.opportunity_id === oid) || null;

// When the listings were last fetched from the platforms (falls back to when the data file was built).
export const listingsFetchedAt = (fallback) => state.status?.data?.listings_fetched_at || fallback || state.status?.data?.generated_at || null;

// The filters actually in force for a thesis, read from the constraint fields the ranking uses (a correction can add
// exclusions without updating the 'applied' wording, so never rely on that list alone).
export function filterItems(session) {
  const c = session?.funder?.constraints || {};
  const ivName = (id) => state.library?.interventions?.find((x) => x.id === id)?.name || String(id).replace(/_/g, ' ');
  const out = [];
  for (const id of c.exclude_interventions || []) out.push({ kind: 'intervention', value: id, label: `Exclude ${ivName(id)} work` });
  for (const k of c.exclude_keywords || []) out.push({ kind: 'keyword', value: k, label: `Exclude listings that mention “${k}”` });
  if (c.organisations_only) out.push({ kind: 'organisations_only', value: null, label: 'Organisations only' });
  if (c.max_ask_usd) out.push({ kind: 'max_ask', value: null, label: `Maximum ask $${Number(c.max_ask_usd).toLocaleString('en-US')}` });
  return out;
}
export const filtersInForce = (session) => filterItems(session).map((x) => x.label);
// The funder removes a filter the tool inferred; rankings are recomputed on the next view.
export async function removeFilter(kind, value) {
  const s = await api(`/api/sessions/${sid()}/filters/remove`, { method: 'POST', body: { kind, value } });
  state.results = null; state.pipeline = null; state.overview = null;
  setSession(s);
  return s;
}
