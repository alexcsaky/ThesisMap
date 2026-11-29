import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, rank } from '../src/ranking.js';
import { rankingConfig } from '../src/config.js';
import { parseGrantSize, parseAmounts, parseConstraints } from '../src/elicitation.js';
import { parseCSV, toOpportunity } from '../src/private.js';
import { interpret, subjectsFor } from '../src/reliability.js';
import { classify } from '../src/classify.js';

const base = (over = {}) => ({
  id: 'x', title: 'Interpretability probes for deception', what: 'mechanistic interpretability of deception', text: 'mechanistic interpretability linear probe deception detection',
  amount: { min: 20000, ideal: 40000 }, who: { name: 'A', kind: 'unknown' }, signals: { prior_grants: [], endorsements: [], platform_funding: [] }, claims: [], cited: { orgs: [] }, platform_tags: [], ...over,
});
const funder = { templates: [{ id: 'scheming', status: 'confirmed', steps: {} }], money: { typical_grant: { best: 30000 } }, constraints: {} };

test('gate fails an unproven team asking for a lot, and says why', () => {
  const g = gate(base({ amount: { min: 500000 } }), rankingConfig(), null);
  assert.equal(g.passed, false);
  assert.ok(g.little_public_record);
  assert.ok(g.checks.find((c) => c.id === 'absorb').reason.includes('No verified funding history'));
});

test('gate passes with a verified prior grant in proportion to the ask', () => {
  const g = gate(base({ signals: { prior_grants: [{ status: 'verified', amount: 15000, text: 'X → Y', source_url: 'https://e.org' }], endorsements: [], platform_funding: [] } }), rankingConfig(), null);
  assert.equal(g.passed, true);
});

test('claimed prior grants do not count as track record', () => {
  const g = gate(base({ signals: { prior_grants: [{ status: 'claimed by applicant', amount: 15000, text: 'self-reported' }], endorsements: [], platform_funding: [] } }), rankingConfig(), null);
  assert.equal(g.checks.find((c) => c.id === 'track').result, 'fail');
});

test('fallback: when nothing that fits passes the gate, best fits are shown flagged', () => {
  const r = rank([base({ _ivs: classify({ title: 'mechanistic interpretability deception detection linear probe' }) })], funder);
  assert.equal(r.fallback_used, true);
  assert.equal(r.shortlist.length, 1);
  assert.equal(r.shortlist[0].fallback, true);
  assert.equal(r.shortlist[0].gate.passed, false);
});

test('money parsing', () => {
  assert.deepEqual(parseGrantSize('$15k to $100k, usually about $40k'), { low: 15000, high: 100000, best: 40000 });
  assert.deepEqual(parseAmounts('about 2 years, $1.5m total'), [1500000]);
  const c = parseConstraints('No lobbying. Maximum ask $250k. Only UK charities.');
  assert.equal(c.max_ask_usd, 250000);
  assert.deepEqual(c.exclude_keywords, ['lobby']);
});

test('private CSV upload becomes a claimed-by-applicant record', () => {
  const rows = parseCSV('title,summary,amount_min,prior_funding,prior_funding_verified\n"Probe, test",does evals,20000,50000,\n');
  const o = toOpportunity(rows[0], 0);
  assert.equal(o.title, 'Probe, test');
  assert.equal(o.signals.prior_grants.length, 0, 'unverified prior funding is not a verified signal');
  assert.ok(o.claims.every((c) => c.status === 'claimed by applicant'));
});

test('reliability: little evidence becomes "little public record", not a score', () => {
  const r = interpret({ name: 'Org' }, { status: 200, body: { report: { score: { score: 80, n_resolved: 2, confidence: 'low' } } } });
  assert.equal(r.status, 'little_public_record');
  const ok = interpret({ name: 'Org' }, { status: 200, body: { report: { score: { score: 72.4, n_resolved: 40, confidence: 'medium' } }, html_url: '/v1/reports/rep_1/html' } });
  assert.equal(ok.status, 'complete');
  assert.equal(ok.score, 72);
});

test('reliability subjects are organisations and cited bodies, not lone individuals by default', () => {
  const subs = subjectsFor(base({ who: { name: 'Jane Doe', org: null }, cited: { orgs: ['METR'] } }));
  assert.deepEqual(subs.map((s) => s.name), ['METR']);
});
