// Runs the research agents for one application and stores the result in data/research/<id>.json, with the
// method used, timings and when it ran. Results are cached; the interface reads them and never waits.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, STATE_DIR, fetchCached } from '../cache.js';
import { manifundProject } from './tools.js';
import { checkClaims } from './claims.js';
import { checkDelivery } from './delivery.js';
import { readStructure } from './structure.js';
import { runPanel } from './review.js';
import { classifyOpportunity } from '../classify.js';
import { llmStatus, usage, costUsd } from '../llm.js';

// Committed results live in data/research. When hosted (THESISMAP_STATE_DIR), new runs are written to the
// persistent state directory and override the committed copy.
export const RESEARCH_DIR = join(ROOT, 'data', 'research');
const WRITE_DIR = STATE_DIR ? join(STATE_DIR, 'research') : RESEARCH_DIR;
mkdirSync(WRITE_DIR, { recursive: true });
const safe = (id) => `${id.replace(/[^a-z0-9_.-]+/gi, '_')}.json`;
const fileFor = (id) => join(WRITE_DIR, safe(id));

export function loadResearch(id) {
  for (const dir of [WRITE_DIR, RESEARCH_DIR]) {
    const p = join(dir, safe(id));
    if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  }
  return null;
}
export function loadAllResearch() {
  const out = {};
  for (const dir of [...new Set([RESEARCH_DIR, WRITE_DIR])]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && !x.startsWith('_'))) {
      try { const r = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (r.id) out[r.id] = r; } catch { /* skip */ }
    }
  }
  return out;
}

/** The application's full public text (the committed record only keeps an excerpt). */
export async function fullText(o) {
  if (o.source === 'grantmaking.ai' && o.api_url) {
    const a = (await fetchCached(o.api_url, { maxAgeHours: 72 })).data?.data || {};
    const pid = (o.source_url.match(/\/projects\/([0-9a-f-]+)/) || [])[1];
    const p = pid ? (await fetchCached(`https://app.grantmaking.ai/api/v1/projects/${pid}`, { maxAgeHours: 72 })).data?.data || {} : {};
    return [a.title, a.oneLiner, a.summary, a.theoryOfImpact, a.fundingUse, p.descriptionFull, p.trackRecord].filter(Boolean).join('\n\n');
  }
  if (o.source === 'manifund') {
    const slug = (o.source_url || '').split('/projects/')[1];
    const r = slug ? await manifundProject(slug) : null;
    const d = r?.ok ? r.data : null;
    if (d && typeof d === 'object') return [d.title, d.blurb, d.description].filter(Boolean).join('\n\n');
    if (typeof d === 'string') return d;
  }
  return o.text || '';
}

export async function researchOpportunity(o, allOpps, { parts = ['claims', 'delivery', 'structure', 'review'], onStage = null } = {}) {
  const started = Date.now();
  const before = { ...usage };
  onStage?.('text');
  const text = await fullText(o);
  const ctx = { lead_name: o.who?.lead_name || (o.who?.org ? null : o.who?.name), org_name: o.who?.org?.name || null };
  const ivs = o._ivs || classifyOpportunity(o);
  const prev = loadResearch(o.id) || {};
  const out = { claims: null, delivery: null, structure: null, review: null, ...prev, id: o.id, title: o.title, source_url: o.source_url, ran_at: new Date().toISOString(), llm: llmStatus(), text_chars: text.length, parts_run: parts };
  const step = async (name, fn) => { onStage?.(name); try { out[name] = await fn(); } catch (e) { out[name] = { error: e.message }; } };
  if (parts.includes('claims')) await step('claims', () => checkClaims(text, ctx));
  if (parts.includes('delivery')) await step('delivery', () => checkDelivery(o));
  if (parts.includes('structure')) await step('structure', () => readStructure(text));
  if (parts.includes('review')) await step('review', () => runPanel(o, text, ivs, allOpps));
  out.seconds = Math.round((Date.now() - started) / 1000);
  out.llm_usage = { calls: usage.calls - before.calls, input_tokens: usage.input_tokens - before.input_tokens, output_tokens: usage.output_tokens - before.output_tokens, web_searches: usage.web_searches - before.web_searches };
  out.llm_usage.cost_usd_list = costUsd(out.llm_usage);
  writeFileSync(fileFor(o.id), JSON.stringify(out, null, 1));
  return out;
}

// ---------- background queue for the server ----------
const queue = [];
const state = new Map(); // id -> 'queued' | 'running' | 'done' | 'error'
const progress = new Map(); // id -> { stage, stages_done[], started_at } while queued or running (additive, for the UI)
let running = false;
export function researchState(id) { return state.get(id) || (loadResearch(id) ? 'done' : 'not run'); }
/** Which stage a queued or running job is on: text, claims, delivery, structure, review. Null when idle. */
export function researchProgress(id) { const p = progress.get(id); return p && ['queued', 'running'].includes(state.get(id)) ? { ...p, stages_done: [...p.stages_done], position: state.get(id) === 'queued' ? queue.findIndex((x) => x.id === id) + 1 : 0 } : null; }
export function enqueueResearch(o, allOpps) {
  if (['queued', 'running'].includes(state.get(o.id))) return state.get(o.id);
  state.set(o.id, 'queued');
  progress.set(o.id, { stage: 'queued', stages_done: [], started_at: null, queued_at: new Date().toISOString() });
  queue.push(o);
  pump(allOpps);
  return 'queued';
}
async function pump(allOpps) {
  if (running) return;
  running = true;
  while (queue.length) {
    const o = queue.shift();
    state.set(o.id, 'running');
    const pr = progress.get(o.id) || { stages_done: [] };
    pr.started_at = new Date().toISOString();
    const onStage = (st) => { if (pr.stage && pr.stage !== 'queued' && !pr.stages_done.includes(pr.stage)) pr.stages_done.push(pr.stage); pr.stage = st; };
    progress.set(o.id, pr);
    try { await researchOpportunity(o, allOpps, { onStage }); state.set(o.id, 'done'); } catch (e) { console.warn('[research]', o.id, e.message); state.set(o.id, 'error'); }
  }
  running = false;
}
