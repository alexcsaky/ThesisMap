// Offline tests for the research agents' deterministic parts, the portfolio and the gate integration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractClaimsRules, refsFrom } from '../src/research/claims.js';
import { labelOutcome } from '../src/research/delivery.js';
import { readStructureRules } from '../src/research/structure.js';
import { specificity } from '../src/research/review.js';
import { gapVerdict } from '../src/research/gaps.js';
import { othersLikely, buildPortfolio, sensitivity } from '../src/portfolio.js';
import { gate, rank } from '../src/ranking.js';
import { rankingConfig } from '../src/config.js';
import { runPersona } from '../src/persona.js';
import { classifyOpportunity } from '../src/classify.js';
import { sessionTemplates } from '../src/elicitation.js';

test('claim extraction keeps checkable claims, skips plans and absences', () => {
  const c = extractClaimsRules('We will build a benchmark next year. I have applied for funding from LTFF, still pending. Our paper "Simple probes can catch sleeper agents" was published at NeurIPS 2024. Code: https://github.com/acme/probe-kit.');
  assert.deepEqual(c.map((x) => x.type).sort(), ['code', 'publication']);
  assert.deepEqual(refsFrom('see arXiv 2401.05566v2 and doi 10.1007/s11098-024-02143-5').arxiv, ['2401.05566']);
  // Escaped markdown DOIs and bioRxiv version suffixes are normalised (these caused false "contradicted" verdicts).
  assert.deepEqual(refsFrom('Paper: https://doi\\.org/10\\.5281/zenodo\\.24081591 and 10.64898/2026.11.10.765136v1').dois, ['10.5281/zenodo.24081591', '10.64898/2026.11.10.765136']);
});

test('delivery outcome labels follow the back-test rule', () => {
  const now = Date.parse('2026-11-29');
  assert.equal(labelOutcome({ stage: 'active', created_at: '2025-01-01', comments: [{ special_type: 'final report' }] }, now).label, 'delivered (reported)');
  assert.equal(labelOutcome({ stage: 'active', created_at: '2025-01-01', comments: [] }, now).label, 'no report');
  assert.equal(labelOutcome({ stage: 'active', created_at: '2026-10-01', comments: [] }, now).label, 'in progress');
  assert.equal(labelOutcome({ stage: 'not funded', created_at: '2025-01-01', comments: [] }, now).label, 'not funded');
});

test('structured reading maps sentences to template steps with quotes', () => {
  const r = readStructureRules('We will build linear probes that detect when a model behaves well during testing but differently in deployment. Behavioural testing alone fails to detect deceptive models, so interpretability is needed.');
  const keys = Object.keys(r.step_support);
  assert.ok(keys.length >= 1);
  assert.ok(r.steps[0].span.length > 10);
});

test('specificity rewards milestones, numbers and success criteria', () => {
  assert.ok(specificity('Milestone 1 by March: 3 papers. Month 2: 200 tasks. How will we know it worked: we will measure accuracy.').score > specificity('We want to do research.').score);
});

test('gap verdicts distinguish active areas from likely gaps', () => {
  assert.equal(gapVerdict({ papers_total: 500, recent_grants: { n: 10, total_usd: 1e6 } }).level, 'active elsewhere');
  assert.equal(gapVerdict({ papers_total: 3, recent_grants: { n: 0, total_usd: 0 } }).level, 'likely gap');
});

test('others-likely-to-fund uses public signals only', () => {
  const o = { amount: { min: 10000 }, signals: { platform_funding: [{ pending: true, amount: 8000 }], endorsements: [{}, {}] } };
  const r = othersLikely(o);
  assert.equal(r.level, 'high');
  assert.ok(r.reasons.length >= 2);
});

test('research signals: delivery failure fails the gate; small asks pass without a record', () => {
  const cfg = rankingConfig();
  const base = { id: 'x', title: 't', amount: { min: 30000 }, who: {}, signals: { prior_grants: [{ status: 'verified', amount: 20000, text: 'g' }], endorsements: [], platform_funding: [] }, cited: { orgs: [] } };
  const poor = gate({ ...base, _research: { delivery: { delivered: 0, no_report: 2, rate: 0, summary: '0 of 2' } } }, cfg, null);
  assert.equal(poor.checks.find((c) => c.id === 'delivery').result, 'fail');
  assert.equal(poor.passed, false);
  const small = gate({ ...base, amount: { min: 5000 }, signals: { prior_grants: [], endorsements: [], platform_funding: [] } }, cfg, null);
  assert.equal(small.checks.find((c) => c.id === 'track').result, 'pass');
  assert.ok(small.little_public_record);
});

test('portfolio stays within budget and stress-tests crux positions', async () => {
  const s = await runPersona();
  const opps = JSON.parse(readFileSync('data/opportunities.json', 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  const tm = sessionTemplates(s);
  const funder = { ...s.funder, _templateById: Object.fromEntries(tm.map((t) => [t.id, t])) };
  const pf = buildPortfolio(rank(opps, funder), funder, tm);
  assert.equal(pf.status, 'ok');
  assert.ok(pf.allocated <= pf.budget);
  assert.ok(pf.items.length > 0);
  assert.ok(pf.scenarios.length > 0);
  // Additive field: every scenario carries the re-scored fit of every grant, consistent with holds and drops.
  for (const sc of pf.scenarios) {
    assert.equal(sc.changes.length, pf.items.length);
    for (const d of sc.drops) assert.equal(sc.changes.find((c) => c.id === d.id).to, d.to);
    assert.equal(sc.holds + sc.drops.length, sc.of);
  }
});

test('sensitivity re-scores any ranked item under the same belief reversals as the portfolio', async () => {
  const s = await runPersona();
  const opps = JSON.parse(readFileSync('data/opportunities.json', 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  const tm = sessionTemplates(s);
  const funder = { ...s.funder, _templateById: Object.fromEntries(tm.map((t) => [t.id, t])) };
  const ranked = rank(opps, funder);
  const pf = buildPortfolio(ranked, funder, tm);
  const sens = sensitivity([...ranked.shortlist, ...ranked.gate_failed_close], funder, tm);
  assert.equal(sens.scenarios.length, pf.scenarios.length);
  assert.deepEqual(new Set(sens.scenarios.map((x) => x.label)), new Set(pf.scenarios.map((x) => x.label)));
  for (const r of ranked.shortlist) assert.equal(sens.items[r.id].length, sens.scenarios.length);
  // Consistent with the portfolio for grants it allocated.
  for (const sc of pf.scenarios) {
    const k = sens.scenarios.findIndex((x) => x.label === sc.label);
    for (const c of sc.changes) assert.equal(sens.items[c.id][k].to, c.to);
  }
});

test('waiver-capped portfolio keeps waived passes within the small-ask ceiling, and the default is unchanged', async () => {
  const s = await runPersona();
  const opps = JSON.parse(readFileSync('data/opportunities.json', 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  const tm = sessionTemplates(s);
  const funder = { ...s.funder, _templateById: Object.fromEntries(tm.map((t) => [t.id, t])) };
  const ranked = rank(opps, funder);
  const base = buildPortfolio(ranked, funder, tm);
  const again = buildPortfolio(ranked, funder, tm, {});
  assert.deepEqual(again, base);
  assert.ok(!('capped_by_waiver' in base.items[0]));
  const capped = buildPortfolio(ranked, funder, tm, { waiverCap: true });
  const lim = JSON.parse(readFileSync('config/ranking.json', 'utf8')).gate.small_ask_without_record_usd;
  const byId = Object.fromEntries(ranked.shortlist.map((r) => [r.id, r]));
  for (const it of capped.items) {
    const g = byId[it.id].gate;
    const waived = !(g.verified_signals || []).length && g.checks.some((c) => c.id === 'track' && c.result === 'pass');
    if (waived) assert.ok(it.amount <= Math.max(lim, byId[it.id].opportunity.amount?.min || 0), `${it.title} capped`);
  }
  assert.ok(capped.allocated <= capped.budget);
});
