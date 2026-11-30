// Application state and every call to the JSON API. Views read from `state` and call these actions.
import { api, store, setStanceLookup } from './util.js';

export const state = {
  session: null, results: null, library: null, status: null, config: null,
  demo: false, statuses: {}, resultsError: null, busy: false,
  extra: {}, // opportunities outside the shortlist, fetched for their committee papers
  routeSeq: 0, // increases on every navigation: a slow fetch checks it before painting
  capWaived: true, // size waived passes within the small-ask ceiling (the allocation the gate supports); the allocation screen can switch it off
};

// The allocation shown everywhere: by default the one with waived passes sized within the small-ask ceiling.
export const portfolio = () => {
  const R = state.results;
  if (!R) return null;
  return state.capWaived && R.portfolio_waiver_capped?.status === 'ok' ? R.portfolio_waiver_capped : R.portfolio;
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export const emit = (what) => listeners.forEach((fn) => fn(what));

export async function loadStatus() { state.status = await api('/api/status'); emit('status'); return state.status; }
export async function loadLibrary() {
  const lib = await api('/api/library');
  state.library = { ...lib, templateById: Object.fromEntries(lib.templates.map((t) => [t.id, t])) };
  return state.library;
}
export async function loadConfig() { try { state.config = await api('/api/config'); } catch { state.config = null; } return state.config; }

export async function startSession(persona = null) {
  state.results = null; state.statuses = {}; state.resultsError = null; state.extra = {};
  state.session = await api('/api/sessions', { method: 'POST', body: { persona } });
  state.results = null; state.resultsError = null; state.extra = {}; state.statuses = {}; state.capWaived = true;
  store.set('thesismap.session', state.session.id);
  emit('session');
  return state.session;
}

export async function resumeSession(id) {
  let s;
  try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); }
  catch { return null; }
  state.session = s;
  state.results = null; state.resultsError = null; state.extra = {}; state.statuses = {}; state.capWaived = true;
  store.set('thesismap.session', id);
  emit('session');
  if (state.session.first_read) await loadResults();
  return state.session;
}
// Guards for async work: the answer belongs to the session it was asked for, or it is dropped.
const same = (id) => state.session?.id === id;

export async function reply(input) {
  if (!state.session || state.busy) return;
  const id = state.session.id;
  state.busy = true; emit('busy');
  let s;
  try {
    s = await api(`/api/sessions/${id}/reply`, { method: 'POST', body: input });
  } finally { state.busy = false; emit('busy'); }
  if (!same(id)) return;
  state.session = s;
  emit('session');
  if (state.session.first_read && !state.results) await loadResults();
}

export async function loadResults() {
  if (!state.session?.first_read) return null;
  const id = state.session.id;
  try {
    const r = await api(`/api/sessions/${id}/results`);
    const s = await api(`/api/sessions/${id}`);
    if (!same(id)) return null;
    state.results = r; state.session = s;
    state.resultsError = null;
  } catch (e) { if (!same(id)) return null; state.resultsError = e.message; }
  emit('results');
  return state.results;
}

export async function decide(opportunityId, decision, amount, note) {
  const id = state.session.id;
  const s = await api(`/api/sessions/${id}/decision`, { method: 'POST', body: { opportunity_id: opportunityId, decision, amount, note } });
  if (!same(id)) return;
  state.session = s;
  emit('decision');
}

// ---------- lookups ----------
export const hasFirstRead = () => !!state.session?.first_read;
export const allItems = () => (state.results ? [...state.results.shortlist, ...state.results.gate_failed_close] : []);
export const findItem = (id) => allItems().find((x) => x.id === id) || state.extra[id] || null;
/** Fetch any open opportunity ranked against this mandate (for a paper outside the shortlist). */
export async function fetchItem(id) {
  const sid = state.session.id;
  const r = await api(`/api/sessions/${sid}/opportunities/${encodeURIComponent(id)}`);
  if (!same(sid)) throw new Error('The session changed.');
  state.extra[id] = r;
  return r;
}
export const decisionFor = (id) => [...(state.session?.decisions || [])].reverse().find((d) => d.opportunity_id === id) || null;
export const templateName = (id) => (id === 'own-chain' ? 'Your own chain' : state.library?.templateById?.[id]?.name || id);
export function stepLabel(templateId, stepId) {
  const t = state.library?.templateById?.[templateId] || state.results?.templates?.find((x) => x.id === templateId);
  return t?.steps?.find((s) => s.id === stepId)?.label || stepId;
}
export function rankOf(id) {
  const i = state.results?.shortlist.findIndex((x) => x.id === id);
  return i >= 0 ? i + 1 : null;
}
export function parseAmount(raw) {
  const m = String(raw || '').match(/([\d.,]+)\s*(k|m)?/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (isNaN(n)) return null;
  return n * (m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : 1);
}

// The funder's position on a step, looked up by the names a scenario label carries (for scenario wording).
setStanceLookup((templateName, stepLabel) => {
  const t = state.library?.templates?.find((x) => x.name === templateName);
  const step = t?.steps?.find((x) => x.label === stepLabel);
  return step ? stanceOn(t.id, step.id) : null;
});

// How the funder stands on a step: the engine's weight state, refined by what they actually said. An accepted
// amendment and a free-text answer the tool read as agreement are told apart from a plain concurrence.
export function stanceOn(templateId, stepId) {
  const ft = state.session?.funder?.templates?.find((x) => x.id === templateId);
  const st = ft?.steps?.[stepId] || null;
  const said = (kind) => (state.session?.statements || []).filter((x) => x.kind === kind && x.ref?.template === templateId && x.ref?.step === stepId).at(-1);
  const c = said('crux');
  const a = said('crux_amendment');
  // Amended only if the amendment is the funder's latest word on this step (a later challenge may reopen it).
  const order = (x) => (state.session?.statements || []).indexOf(x);
  if (a && st === 'agree' && (!c || order(a) > order(c))) return 'amended';
  if (st === 'agree' && c && !c.ref?.choice) return 'own_words';
  return st;
}

// The paper to open first: the best-evidenced one in the pipeline (full diligence, most verified records), not
// necessarily rank 1, which may have passed only by the small-ask waiver.
export function firstPaperId() {
  const list = state.results?.shortlist || [];
  const ver = (o) => ['prior_grants', 'platform_funding', 'endorsements'].flatMap((k) => o.signals?.[k] || []).filter((v) => v.status === 'verified' && v.kind !== 'origin').length;
  const full = list.filter((x) => x.gate.passed && (x.gate.verified_signals || []).length && (x.gate.verified_signals || []).some((v) => !/tool research/i.test(v.kind || '')));
  const best = [...full].sort((a, b) => ver(b.opportunity) - ver(a.opportunity) || list.indexOf(a) - list.indexOf(b))[0];
  return (best || list[0])?.id || null;
}
