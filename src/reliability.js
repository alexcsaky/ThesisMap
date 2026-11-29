// Reliability layer: background client for an external reliability-score API.
// Written against the public contract at https://etaklabs.com/developers (POST /v1/reports -> 200 report
// or 202 job; GET /v1/reports/{id} to poll). Reports can take 10-25 minutes, so calls run in the background,
// results are cached, and the interface never waits on them.
//
// Configuration (environment variables, never committed):
//   RELIABILITY_API_URL   e.g. https://etaklabs.com   (unset = stub: nothing is called, status "not connected")
//   RELIABILITY_API_KEY   bearer key
//   RELIABILITY_CHECK_INDIVIDUALS=1   also check lead individuals (off by default: most applicants have little public record)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from './cache.js';

const DIR = join(CACHE_DIR, 'reliability');
mkdirSync(DIR, { recursive: true });
const POLL_MS = 60_000;
const TIMEOUT_MS = 30 * 60_000;
const CACHE_DAYS = 14;
const MAX_CONCURRENT = 2;
const MIN_RESOLVED = 5; // fewer resolved claims than this = "little public record"

const base = () => (process.env.RELIABILITY_API_URL || '').replace(/\/$/, '');
export const configured = () => Boolean(base());

const keyOf = (name) => createHash('sha1').update(name.trim().toLowerCase()).digest('hex').slice(0, 16);
const fileOf = (name) => join(DIR, `${keyOf(name)}.json`);
function read(name) { try { return JSON.parse(readFileSync(fileOf(name), 'utf8')); } catch { return null; } }
function write(rec) { writeFileSync(fileOf(rec.subject), JSON.stringify(rec, null, 1)); }

const queue = [];
let running = 0;

/** Subjects worth checking for an opportunity: the organisation first, then bodies the application cites. */
export function subjectsFor(o) {
  const subs = [];
  if (o.who?.org?.name) subs.push({ name: o.who.org.name, url: o.who.org.website || o.who.website || null, role: 'applicant organisation' });
  for (const org of o.cited?.orgs || []) subs.push({ name: org, url: null, role: 'cited by the application' });
  if (process.env.RELIABILITY_CHECK_INDIVIDUALS === '1' && o.who?.name && !o.who?.org) subs.push({ name: o.who.name, url: o.who.website || null, role: 'lead (individual)' });
  const seen = new Set();
  return subs.filter((s) => { const k = s.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}

export function status(name) {
  if (!configured()) return { subject: name, status: 'not_configured', label: 'Reliability API not connected' };
  const r = read(name);
  if (!r) return { subject: name, status: 'not_requested', label: 'Not checked yet' };
  if (r.status === 'complete' && r.fetched_at && (Date.now() - Date.parse(r.fetched_at)) / 864e5 > CACHE_DAYS) return { ...r, stale: true };
  return r;
}

/** Enqueue a background check. Never blocks. */
export function request(subject) {
  if (!configured()) return status(subject.name);
  const cur = read(subject.name);
  if (cur && ['queued', 'running', 'complete', 'little_public_record'].includes(cur.status) && !(cur.status === 'complete' && (Date.now() - Date.parse(cur.fetched_at)) / 864e5 > CACHE_DAYS)) return cur;
  const rec = { subject: subject.name, url: subject.url, role: subject.role, status: 'queued', label: 'Queued (reports take 10 to 25 minutes)', requested_at: new Date().toISOString() };
  write(rec);
  queue.push(subject);
  pump();
  return rec;
}

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const s = queue.shift();
    running++;
    run(s).catch((e) => write({ ...(read(s.name) || { subject: s.name }), status: 'error', label: `Error: ${e.message}` })).finally(() => { running--; pump(); });
  }
}

async function call(path, init = {}) {
  const res = await fetch(base() + path, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.RELIABILITY_API_KEY || ''}`, ...(init.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function run(s) {
  const started = Date.now();
  let rec = { ...(read(s.name) || {}), subject: s.name, status: 'running', label: 'Report running in the background' };
  write(rec);
  let r = await call('/v1/reports', { method: 'POST', body: JSON.stringify({ name: s.name, urls: s.url ? [s.url] : [] }) });
  if (r.status === 202 && r.body.poll) {
    const poll = r.body.poll;
    rec.job_id = r.body.job_id; write(rec);
    while (Date.now() - started < TIMEOUT_MS) {
      await new Promise((ok) => setTimeout(ok, POLL_MS));
      r = await call(poll);
      if (r.body.status === 'complete' || r.body.report) break;
      if (r.body.status === 'failed' || r.status >= 400) break;
    }
  }
  write(interpret(s, r));
}

/** Turn an API response into our record. Low evidence becomes "little public record", not a score. */
export function interpret(s, r) {
  const fetched_at = new Date().toISOString();
  const rep = r.body?.report;
  if (!rep) return { subject: s.name, status: r.status === 404 ? 'little_public_record' : 'error', label: r.status === 404 ? 'Little public record' : `No report (HTTP ${r.status})`, fetched_at };
  const sc = rep.score || rep.scores?.overall || {};
  const n = sc.n_resolved ?? 0;
  const conf = typeof sc.confidence === 'object' ? sc.confidence.level : sc.confidence;
  if (n < MIN_RESOLVED || conf === 'low' || sc.score == null) {
    return { subject: s.name, status: 'little_public_record', label: 'Little public record', n_resolved: n, confidence: conf || null, report_url: r.body.html_url ? base() + r.body.html_url : null, fetched_at };
  }
  return { subject: s.name, status: 'complete', label: `Score ${Math.round(sc.score)} / 100 (${conf} confidence, ${n} resolved claims)`, score: Math.round(sc.score), interval_80: sc.interval_80 || null, confidence: conf, n_resolved: n, report_url: r.body.html_url ? base() + r.body.html_url : null, method_version: rep.method_version || null, fetched_at };
}

/** For the gate: a single status for an opportunity, based on its primary subject. */
export const reliabilityAdapter = {
  lookupFor(o) {
    const subs = subjectsFor(o);
    if (!subs.length) return { subject: o.who?.name || o.title, status: 'little_public_record', label: 'Little public record (no organisation or cited bodies to check)' };
    const primary = subs[0];
    const st = status(primary.name);
    if (st.status === 'complete') return { ...st, score: st.score };
    return st;
  },
};

export function statusesFor(o) {
  return subjectsFor(o).map((s) => ({ ...s, ...status(s.name) }));
}
