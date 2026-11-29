#!/usr/bin/env node
// Back-test of the quality gate's core assumption: teams with a verified track record (and asks in
// proportion to it) deliver more often. Ground truth is Manifund history, read through its documented
// public API (https://manifund.org/docs) and its MCP server. Every fetch goes through fetchCached
// (URL and fetch date recorded in data/cache/), at the existing polite request intervals.
//
//   node scripts/backtest.js            writes data/eval/backtest.json
//
// The gate logic mirrors `gate` in src/ranking.js, with signals reconstructed AS OF each project's
// creation date (no leakage from later funding, reports or endorsements). See docs/evaluation.md.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchCached, ROOT } from '../src/cache.js';
import { rankingConfig } from '../src/config.js';
import { manifundComments, manifundUser, allGrants } from '../src/research/tools.js';

export const AS_OF = '2026-11-29';
export const WINDOW = { from: '2023-01-01T00:00:00Z', to: '2025-06-01T00:00:00Z' };
export const AIS_SLUGS = ['tais', 'ai-gov', 'ais-fieldbuilding', 'ais-advocacy'];
export const FUNDED_STAGES = new Set(['active', 'complete']);
export const MIN_AGE_MONTHS = 9;

export const LABEL_RULE = [
  'Applies only to funded projects (Manifund stage "active" or "complete"). Comments come from the Manifund MCP tool get_comments; each comment has special_type "progress update", "final report" or null.',
  'delivered: at least one comment with special_type "final report", OR stage "complete" and at least one "progress update".',
  `no_report: funded, created more than ${MIN_AGE_MONTHS} months before ${AS_OF}, with no "final report" and no "progress update" comment at all.`,
  'in_progress: everything else that is funded (for example, active with progress updates but no final report). Excluded from rates but counted.',
  'unclear: the comments could not be fetched. Excluded from rates but counted.',
  'Delivery rate = delivered / (delivered + no_report). This is a reporting proxy: a report is not proof of quality or impact, and a missing report is not proof of failure.',
].join(' ');

const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Wilson score interval for k successes out of n trials (default 95%). Returns [lo, hi], or [null, null] when n = 0. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [null, null];
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [round(Math.max(0, centre - half)), round(Math.min(1, centre + half))];
}

function monthsBefore(iso, months) {
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00Z' : ''));
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.getTime();
}

/**
 * Outcome label for one project. `comments` is the array from get_comments, or null if it could not be fetched.
 * Returns 'not_funded' | 'other_stage' | 'unclear' | 'delivered' | 'no_report' | 'in_progress'.
 */
export function labelOutcome(project, comments, { asOf = AS_OF, minAgeMonths = MIN_AGE_MONTHS } = {}) {
  if (project.stage === 'not funded') return 'not_funded';
  if (!FUNDED_STAGES.has(project.stage)) return 'other_stage';
  if (!Array.isArray(comments)) return 'unclear';
  const finalReport = comments.some((c) => c.special_type === 'final report');
  const updates = comments.filter((c) => c.special_type === 'progress update').length;
  if (finalReport || (project.stage === 'complete' && updates >= 1)) return 'delivered';
  const oldEnough = Date.parse(project.created_at) < monthsBefore(asOf, minAgeMonths);
  if (oldEnough && updates === 0) return 'no_report';
  return 'in_progress';
}

const money = (n) => (n == null ? 'n/a' : `$${Math.round(n).toLocaleString('en-GB')}`);

/**
 * The gate from src/ranking.js, re-implemented over as-of signals.
 *   asOf.prior_manifund: [{ slug, title, created_at, stage, received_usd }]  (creator's earlier projects)
 *   asOf.prior_grants:   [{ amount, date, source, text, url }]               (third-party, not self-reported)
 *   ask: minimum ask in USD (min_funding, else funding_goal), or null
 * Endorsements and reliability scores have no historical record, so they are never present.
 */
export function gateAsOf({ ask, prior_manifund = [], prior_grants = [] }, gcfg) {
  const g = gcfg;
  const tr = g.track_record_signals;
  const checks = [];
  if (g.require_ask_specified) {
    checks.push(ask ? { id: 'ask', result: 'pass', reason: `Asks ${money(ask)} minimum.` } : { id: 'ask', result: 'fail', reason: 'No amount on the listing.' });
  }
  const verifiedGrants = prior_grants.filter((x) => x.amount == null || x.amount >= g.min_prior_grant_usd);
  const donations = prior_manifund.filter((p) => FUNDED_STAGES.has(p.stage) && p.received_usd > 0);
  const donationTotal = donations.reduce((a, p) => a + p.received_usd, 0);
  const signals = [];
  if (tr.verified_prior_grant) for (const x of verifiedGrants) signals.push({ kind: 'prior grant', text: x.text, url: x.url });
  if (tr.platform_donations && donationTotal >= g.min_platform_donations_usd) signals.push({ kind: 'platform funding', text: `${donations.length} earlier funded Manifund project(s), ${money(donationTotal)} transferred`, url: `https://manifund.org/projects/${donations[0].slug}` });

  const largestVerified = Math.max(0, ...verifiedGrants.map((x) => x.amount || 0), signals.some((s) => s.kind === 'platform funding') ? donationTotal : 0);
  if (ask) {
    if (largestVerified > 0) {
      const ratio = ask / largestVerified;
      checks.push({ id: 'absorb', result: ratio <= g.max_ask_to_largest_verified_funding_ratio ? 'pass' : 'fail', reason: `Ask ${money(ask)} is ${ratio.toFixed(1)}× the largest verified funding (${money(largestVerified)}); limit ${g.max_ask_to_largest_verified_funding_ratio}×.` });
    } else {
      checks.push({ id: 'absorb', result: ask <= g.max_ask_without_verified_record_usd ? 'pass' : 'fail', reason: `No verified funding history; ask ${money(ask)} vs ${money(g.max_ask_without_verified_record_usd)} limit for unproven teams.` });
    }
  }
  checks.push(signals.length >= g.min_verified_track_record_signals
    ? { id: 'track', result: 'pass', reason: `${signals.length} verified signal(s): ${signals.map((s) => s.kind).join(', ')}.` }
    : { id: 'track', result: g.unknown_is === 'pass' ? 'unknown' : 'fail', reason: 'Little public record as of creation: no earlier funded Manifund project and no third-party grant found.' });
  const passed = checks.every((c) => c.result === 'pass' || (c.result === 'unknown' && g.unknown_is === 'pass'));
  return { passed, checks, has_signal: signals.length > 0, signals };
}

/** Two-sided Fisher exact test for a 2x2 table [[a, b], [c, d]] (sum of probabilities no larger than the observed one). */
export function fisherExact(a, b, c, d) {
  const lf = (n) => { let x = 0; for (let i = 2; i <= n; i++) x += Math.log(i); return x; };
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  const p = (x) => Math.exp(lf(r1) + lf(r2) + lf(c1) + lf(n - c1) - lf(n) - lf(x) - lf(r1 - x) - lf(c1 - x) - lf(r2 - c1 + x));
  const obs = p(a);
  let total = 0;
  for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) { const px = p(x); if (px <= obs * (1 + 1e-9)) total += px; }
  return round(Math.min(1, total), 4);
}
const fisherFor = (s) => fisherExact(s.pass.delivered, s.pass.no_report, s.fail.delivered, s.fail.no_report);

/** Summary of a group of labelled rows: n counts only delivered + no_report. */
export function summarise(rows) {
  const delivered = rows.filter((r) => r.label === 'delivered').length;
  const noReport = rows.filter((r) => r.label === 'no_report').length;
  const n = delivered + noReport;
  return { n, delivered, no_report: noReport, rate: n ? round(delivered / n) : null, ci: wilson(delivered, n), in_progress_or_unclear: rows.filter((r) => r.label === 'in_progress' || r.label === 'unclear').length };
}

export function askBucket(ask) {
  if (ask == null) return 'no ask';
  if (ask < 10000) return '<10k';
  if (ask < 50000) return '10-50k';
  return '50k+';
}

// ---------- name matching for third-party grants ----------
const nameKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
/** Names a grant record attributes the money to: recipient.name, plus the person a funder names in the grant title
 *  ("LTFF 2025 Q4 - Jane Doe", "SFF-2025 - Jane Doe", "Operating support for X (Jane Doe)"). Exact matches only. */
export function grantRecipientNames(g) {
  const names = new Set();
  if (g.recipient?.name) names.add(nameKey(g.recipient.name));
  const title = g.name || '';
  const dash = title.lastIndexOf(' - ');
  if (dash > 0 && g.source !== 'manifund') names.add(nameKey(title.slice(dash + 3)));
  const paren = title.match(/\(([^()]+)\)\s*$/);
  if (paren && g.source !== 'manifund') names.add(nameKey(paren[1]));
  names.delete('');
  return [...names];
}
export const isSelfReported = (g) => /self/i.test(g.reporterKind || '') || /self/i.test(g.provenanceLabel || '');

// ---------- main ----------
async function main() {
  const t0 = Date.now();
  const cfg = rankingConfig();
  const log = (...a) => console.error(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);

  // Count real network requests (fetchCached only calls fetch on a cache miss).
  const netByHost = {};
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, opts) => { const h = new URL(url).hostname; netByHost[h] = (netByHost[h] || 0) + 1; return realFetch(url, opts); };
  const calls = { manifund_v0_pages: 0, mcp_get_comments: 0, mcp_get_user: 0, mcp_failures: 0 };
  const limitations = [];

  // 1. Page backwards through the public project list, from WINDOW.to to the beginning of Manifund.
  const all = [];
  let before = WINDOW.to;
  for (let page = 0; page < 200; page++) {
    const url = `https://manifund.org/api/v0/projects?before=${encodeURIComponent(before)}`;
    const r = await fetchCached(url, { maxAgeHours: 24 * 30 });
    calls.manifund_v0_pages++;
    if (!Array.isArray(r.data)) { limitations.push(`Project list page ${page + 1} failed (HTTP ${r.status}); history before ${before} is missing.`); break; }
    all.push(...r.data);
    if (r.data.length < 100) break;
    before = r.data[r.data.length - 1].created_at;
  }
  log(`project list: ${all.length} projects back to ${all.at(-1)?.created_at}`);
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const receivedUsd = (p) => (p?.txns || []).filter((t) => t.amount > 0 && (!t.token || t.token === 'USD')).reduce((s, t) => s + t.amount, 0);

  const inWindow = all.filter((p) => p.created_at >= WINDOW.from && p.created_at < WINDOW.to);
  const slugCounts = {};
  for (const p of inWindow) for (const c of p.causes || []) slugCounts[c.slug] = (slugCounts[c.slug] || 0) + 1;
  const ais = inWindow.filter((p) => (p.causes || []).some((c) => AIS_SLUGS.includes(c.slug)));
  const stageCounts = {};
  for (const p of ais) stageCounts[p.stage] = (stageCounts[p.stage] || 0) + 1;
  log(`window: ${inWindow.length} projects, ${ais.length} AI-safety, stages ${JSON.stringify(stageCounts)}`);

  // Only ordinary grants are labelled. Impact certificates and prize-essay entries (type "cert", e.g. the AI Worldviews
  // and ChinaTalk essay contests) are finished work at submission and carry no reporting norm; "dummy" is internal.
  const typeCounts = {};
  for (const p of ais) typeCounts[`${p.type}|${p.stage}`] = (typeCounts[`${p.type}|${p.stage}`] || 0) + 1;
  const nonGrantFunded = ais.filter((p) => FUNDED_STAGES.has(p.stage) && p.type !== 'grant');
  let funded = ais.filter((p) => FUNDED_STAGES.has(p.stage) && p.type === 'grant');
  const cap = Number(process.env.BACKTEST_MAX_FUNDED || 0);
  log(`labelling ${funded.length} funded grants; ${nonGrantFunded.length} funded certificates/other types excluded`);
  if (cap && funded.length > cap) {
    limitations.push(`Scope reduced to the ${cap} most recent funded projects (BACKTEST_MAX_FUNDED); ${funded.length - cap} older ones not labelled.`);
    funded = funded.slice(0, cap);
  }

  // MCP helpers with one retry and memoisation.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function mcp(fn, arg, kind) {
    for (let attempt = 0; attempt < 2; attempt++) {
      calls[kind]++;
      const r = await fn(arg).catch((e) => ({ ok: false, error: e.message }));
      if (r.ok && r.data != null && typeof r.data !== 'string') return r.data;
      if (r.ok && typeof r.data === 'string') return null;
      if (/No (user|project) found/i.test(r.error || '')) return null;
      calls.mcp_failures++;
      if (attempt === 0) await sleep(8000);
    }
    return null;
  }
  const commentsMemo = new Map();
  const getComments = async (slug) => { if (!commentsMemo.has(slug)) commentsMemo.set(slug, await mcp(manifundComments, slug, 'mcp_get_comments')); return commentsMemo.get(slug); };
  const userMemo = new Map();
  const getUser = async (u) => { if (!u) return null; if (!userMemo.has(u)) userMemo.set(u, await mcp(manifundUser, u, 'mcp_get_user')); return userMemo.get(u); };

  // 2. Third-party grants (grantmaking.ai database), indexed by recipient name.
  const grants = await allGrants();
  const grantIndex = new Map();
  let grantsUsable = 0;
  for (const g of grants) {
    if (g.source === 'manifund' || isSelfReported(g)) continue; // Manifund money is counted from Manifund itself
    grantsUsable++;
    for (const n of grantRecipientNames(g)) { if (!grantIndex.has(n)) grantIndex.set(n, []); grantIndex.get(n).push(g); }
  }
  log(`grants: ${grants.length} in database, ${grantsUsable} third-party (not Manifund, not self-reported)`);

  // 3. Label and reconstruct signals for each funded project.
  const rows = [];
  let i = 0;
  for (const p of funded) {
    i++;
    if (i % 20 === 0) log(`project ${i}/${funded.length}`);
    const url = `https://manifund.org/projects/${p.slug}`;
    const comments = await getComments(p.slug);
    const label = labelOutcome(p, comments);
    const username = p.profiles?.username;
    const fullName = p.profiles?.full_name || '';
    const user = await getUser(username);
    const priorProjects = (user?.projects || []).filter((q) => q.slug !== p.slug && Date.parse(q.created_at) < Date.parse(p.created_at));
    const prior_manifund = [];
    for (const q of priorProjects) {
      const listed = bySlug.get(q.slug);
      const entry = { slug: q.slug, title: q.title, created_at: q.created_at, stage: q.stage, received_usd: receivedUsd(listed), final_report_before: false };
      if (FUNDED_STAGES.has(q.stage)) {
        const qc = await getComments(q.slug);
        entry.final_report_before = Array.isArray(qc) && qc.some((c) => c.special_type === 'final report' && Date.parse(c.created_at) < Date.parse(p.created_at));
      }
      prior_manifund.push(entry);
    }
    const key = nameKey(fullName);
    const prior_grants = (key.split(' ').length >= 2 ? grantIndex.get(key) || [] : [])
      .filter((g) => g.dateAwarded && Date.parse(g.dateAwarded) < Date.parse(p.created_at))
      .map((g) => ({ amount: g.amount != null && !g.amountHidden ? Number(g.amount) : null, date: g.dateAwarded, source: g.source, text: g.name, url: g.sourceUrl || g.webUrl }));
    const ask = p.min_funding || p.funding_goal || null;
    rows.push({
      slug: p.slug, title: p.title, url, created_at: p.created_at, stage: p.stage, creator: fullName || username, username,
      causes: (p.causes || []).map((c) => c.slug), ask, ask_bucket: askBucket(ask), received_usd: receivedUsd(p),
      label, comments_fetched: Array.isArray(comments),
      n_progress_updates: Array.isArray(comments) ? comments.filter((c) => c.special_type === 'progress update').length : null,
      has_final_report: Array.isArray(comments) ? comments.some((c) => c.special_type === 'final report') : null,
      user_fetched: !!user,
      prior_manifund, prior_grants,
      prior_funded: prior_manifund.filter((q) => FUNDED_STAGES.has(q.stage)).length,
      prior_final_reports: prior_manifund.filter((q) => q.final_report_before).length,
    });
  }

  // 4. Gate per project (default config and sensitivity variants).
  const gateWith = (r, gcfg) => gateAsOf({ ask: r.ask, prior_manifund: r.prior_manifund, prior_grants: r.prior_grants }, gcfg);
  for (const r of rows) {
    const g = gateWith(r, cfg.gate);
    r.gate_pass = g.passed;
    r.has_verified_signal = g.has_signal;
    r.gate_reasons = g.checks.filter((c) => c.result !== 'pass').map((c) => c.reason);
    r.gate_checks = g.checks;
  }
  const split = (pred) => ({ pass: summarise(rows.filter(pred)), fail: summarise(rows.filter((r) => !pred(r))) });
  const sensitivity = [];
  const variants = [];
  for (const unknown_is of ['fail', 'pass']) for (const v of [25000, 60000, 100000]) variants.push({ param: 'max_ask_without_verified_record_usd', value: v, unknown_is });
  for (const v of [2, 4, 8]) variants.push({ param: 'max_ask_to_largest_verified_funding_ratio', value: v, unknown_is: 'fail' });
  for (const v of [2, 4, 8]) variants.push({ param: 'max_ask_to_largest_verified_funding_ratio', value: v, unknown_is: 'pass' });
  for (const vr of variants) {
    const gcfg = { ...cfg.gate, [vr.param]: vr.value, unknown_is: vr.unknown_is };
    const res = rows.map((r) => gateWith(r, gcfg).passed);
    sensitivity.push({ param: vr.param, value: vr.value, unknown_is: vr.unknown_is, ...split((r) => res[rows.indexOf(r)]) });
  }

  // 5. Examples for audit: up to 20 per group, labelled outcomes first, alternating delivered / no report.
  const pick = (group) => {
    const d = group.filter((r) => r.label === 'delivered');
    const n = group.filter((r) => r.label === 'no_report');
    const rest = group.filter((r) => r.label !== 'delivered' && r.label !== 'no_report');
    const out = [];
    while (out.length < 20 && (d.length || n.length)) { if (d.length) out.push(d.shift()); if (n.length && out.length < 20) out.push(n.shift()); }
    while (out.length < 20 && rest.length) out.push(rest.shift());
    return out.map((r) => ({
      title: r.title, url: r.url, created_at: r.created_at.slice(0, 10), creator: r.creator, ask: r.ask, label: r.label, gate_pass: r.gate_pass,
      reasons: r.gate_checks.map((c) => `${c.id}: ${c.result} (${c.reason})`),
      prior_funded_manifund: r.prior_funded, prior_final_reports: r.prior_final_reports, prior_third_party_grants: r.prior_grants.length,
    }));
  };

  const counts = {
    delivered: rows.filter((r) => r.label === 'delivered').length,
    no_report: rows.filter((r) => r.label === 'no_report').length,
    in_progress: rows.filter((r) => r.label === 'in_progress').length,
    unclear: rows.filter((r) => r.label === 'unclear').length,
    not_funded_excluded: ais.filter((p) => p.stage === 'not funded').length,
    other_stage_excluded: ais.filter((p) => p.stage !== 'not funded' && !FUNDED_STAGES.has(p.stage)).length,
    funded_non_grant_excluded: nonGrantFunded.length,
    funded_ai_safety_grants: funded.length,
    ai_safety_in_window: ais.length,
  };

  const usersFailed = rows.filter((r) => !r.user_fetched).length;
  if (usersFailed) limitations.push(`${usersFailed} project creators could not be looked up on Manifund (get_user), so their earlier projects are missing and they count as having no Manifund record.`);
  if (counts.unclear) limitations.push(`${counts.unclear} funded projects had no readable comments (get_comments failed) and are labelled unclear.`);
  limitations.push(
    'Outcome is a reporting proxy: a final report or progress update shows the team reported back, not that the work was good. A missing report is not proof of failure; some teams report elsewhere (papers, blogs, email to the donor).',
    'Only Manifund projects of type "grant" are labelled. Funded impact certificates and prize-essay entries (type "cert", mostly the 2023 AI Worldviews and 2024 ChinaTalk essay contests) are excluded: the essay is the deliverable, they have no ask and no reporting norm, and including them would make the gate look better than it is (they all fail it and none has a report).',
    'Among grants, Manifund stage "complete" almost always coincides with a final report, so in practice the label is "posted a final report" versus "posted nothing at all".',
    'Survivorship and selection: only projects that were funded on Manifund are labelled, and all of them already passed a regrantor or donor\'s judgement. The test says nothing about projects nobody funded.',
    'Endorsements and external reliability scores are not available historically, so the reconstructed gate uses only two signal types: an earlier funded Manifund project (transfers ≥ min_platform_donations_usd) and an earlier third-party grant (≥ min_prior_grant_usd).',
    'The live gate also counts money already moved to the listing itself. That cannot be known at creation time and is deliberately not used here.',
    'Earlier Manifund projects are judged by their current stage and all-time transfers; a few may have been funded only after the project under test was created (slight leakage in favour of the gate). Earlier final reports are dated, so those are strictly as-of.',
    'Third-party grants come from the grantmaking.ai database (LTFF, SFF, Coefficient Giving and others), which is incomplete, and matching is exact on the creator\'s full name only, so many real prior grants are missed (false "no record").',
    'Organisation accounts and individuals share one record per Manifund user; team members other than the creator are not checked.',
    'With unknown_is = "fail" (the shipped default), a project with no verified signal fails the track-record check regardless of ask, so max_ask_without_verified_record_usd has no effect on the default gate. Its sensitivity rows are therefore also shown with unknown_is = "pass".',
  );

  const out = {
    generated_at: new Date().toISOString(),
    label_rule: LABEL_RULE,
    limitations,
    counts,
    by_gate: split((r) => r.gate_pass),
    by_prior_signal: (() => { const s = split((r) => r.has_verified_signal); return { yes: s.pass, no: s.fail }; })(),
    by_ask: Object.fromEntries(['<10k', '10-50k', '50k+', 'no ask'].map((b) => [b, summarise(rows.filter((r) => r.ask_bucket === b))])),
    by_prior_final_report: (() => { const s = split((r) => r.prior_final_reports > 0); return { yes: s.pass, no: s.fail }; })(),
    by_gate_within_ask: Object.fromEntries(['<10k', '10-50k', '50k+'].map((b) => [b, { pass: summarise(rows.filter((r) => r.ask_bucket === b && r.gate_pass)), fail: summarise(rows.filter((r) => r.ask_bucket === b && !r.gate_pass)) }])),
    significance: {
      _note: 'Two-sided Fisher exact p-values for delivered vs no_report between the two groups. Small samples: read as indicative only.',
      by_gate: fisherFor(split((r) => r.gate_pass)),
      by_prior_signal: fisherFor(split((r) => r.has_verified_signal)),
    },
    sensitivity,
    examples: { pass: pick(rows.filter((r) => r.gate_pass)), fail: pick(rows.filter((r) => !r.gate_pass)) },
    meta: {
      as_of: AS_OF,
      window: WINDOW,
      ai_safety_cause_slugs_used: AIS_SLUGS,
      cause_slugs_seen_in_window: slugCounts,
      ai_safety_stage_counts: stageCounts,
      ai_safety_type_stage_counts: typeCounts,
      funded_non_grant_excluded: nonGrantFunded.map((p) => ({ title: p.title, url: `https://manifund.org/projects/${p.slug}`, type: p.type, causes: (p.causes || []).map((c) => c.slug) })),
      gate_config: cfg.gate,
      run_seconds: Math.round((Date.now() - t0) / 1000),
      api_calls: { ...calls, network_requests_by_host: netByHost, network_requests_total: Object.values(netByHost).reduce((a, b) => a + b, 0), grantmaking_grants_loaded: grants.length, grantmaking_grants_third_party: grantsUsable },
      api_calls_note: 'manifund_v0_pages and mcp_* count calls made by this script (cache hits included); network_requests_* count real HTTP requests (cache misses). The difference is served from data/cache/.',
      sources: { manifund_api: 'https://manifund.org/api/v0/projects (documented at https://manifund.org/docs)', manifund_mcp: 'https://manifund.org/api/mcp (get_comments, get_user)', grants: 'https://app.grantmaking.ai/api/v1/grants' },
    },
    projects: rows.map(({ gate_checks, ...r }) => ({ ...r, prior_manifund: r.prior_manifund.map((q) => ({ slug: q.slug, stage: q.stage, created_at: q.created_at?.slice(0, 10), received_usd: q.received_usd, final_report_before: q.final_report_before })) })),
  };
  await mkdir(join(ROOT, 'data', 'eval'), { recursive: true });
  await writeFile(join(ROOT, 'data', 'eval', 'backtest.json'), JSON.stringify(out, null, 1));
  globalThis.fetch = realFetch;
  log(`done in ${out.meta.run_seconds}s: ${JSON.stringify(counts)}`);
  log(`gate pass: ${JSON.stringify(out.by_gate.pass)}  fail: ${JSON.stringify(out.by_gate.fail)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
