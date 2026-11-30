// Console views: pipeline rows and overview figures are read-only summaries of rank().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPersona } from '../src/persona.js';
import { rank } from '../src/ranking.js';
import { classifyOpportunity } from '../src/classify.js';
import { sessionTemplates } from '../src/elicitation.js';
import { pipelineRows, overviewFigures } from '../src/console.js';

async function setup() {
  const s = await runPersona();
  const opps = JSON.parse(readFileSync('data/opportunities.json', 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  const tm = sessionTemplates(s);
  const funder = { ...s.funder, _templateById: Object.fromEntries(tm.map((t) => [t.id, t])) };
  return { s, tm, r: rank(opps, funder) };
}

test('pipeline rows cover every close match with gate and fit kept separate', async () => {
  const { s, r } = await setup();
  const rows = pipelineRows(r, s);
  assert.equal(rows.length, r.counts.close_matches);
  assert.equal(rows.filter((x) => x.gate.passed).length, r.counts.passing_close);
  assert.equal(rows.filter((x) => x.shortlist_rank).length, r.shortlist.length);
  for (const x of rows) {
    assert.equal(typeof x.gate.passed, 'boolean');
    assert.ok(Array.isArray(x.gate.checks));
    assert.equal(typeof x.fit.score, 'number');
    assert.ok(!('score' in x.gate), 'gate has no score');
  }
  // Shortlist rank 1 is the top of the shortlist.
  assert.equal(rows.find((x) => x.shortlist_rank === 1).id, r.shortlist[0].id);
});

test('overview figures add up and reflect decisions', async () => {
  const { s, r, tm } = await setup();
  s.decisions.push({ at: new Date().toISOString(), opportunity_id: r.shortlist[0].id, title: 't', decision: 'fund', amount: 12000 });
  const o = overviewFigures(r, s, { dataAsOf: '2026-11-30T00:00:00Z', templates: tm, now: Date.parse('2026-11-30T08:00:00Z') });
  assert.equal(o.counts.close_matches, r.counts.close_matches);
  assert.equal(o.counts.shortlist, r.shortlist.length);
  assert.equal(o.split.reduce((a, t) => a + t.close, 0), r.counts.close_matches);
  assert.equal(o.decisions.fund, 1);
  assert.equal(o.money.committed, 12000);
  assert.equal(o.decisions.shortlist_outstanding, r.shortlist.length - 1);
  assert.equal(o.money.budget, s.funder.money.total_budget);
  assert.equal(o.money.shortlist_min_ask, r.shortlist.reduce((a, x) => a + (x.opportunity.amount?.min || 0), 0));
});

test('research progress is null for an idle option (additive field)', async () => {
  const { researchProgress, researchState } = await import('../src/research/runner.js');
  assert.equal(researchProgress('no-such-id'), null);
  assert.equal(researchState('no-such-id'), 'not run');
});

test('others-likely-to-fund is a bounded probability with reasons', async () => {
  const { othersLikely } = await import('../src/portfolio.js');
  const x = othersLikely({ amount: { min: 10000 }, signals: { platform_funding: [{ amount: 12000 }], endorsements: [{}, {}] } });
  assert.ok(x.p > 0 && x.p <= 0.9);
  assert.equal(x.level, 'high');
  assert.equal(x.reasons.length, 2);
  assert.equal(othersLikely({}).level, 'low');
});

test('pipeline scope=all covers every open listing and flags close matches', async () => {
  const { s, r } = await setup();
  const all = pipelineRows(r, s, { scope: 'all' });
  assert.equal(all.length, r.counts.total);
  assert.equal(all.filter((x) => x.close_match).length, r.counts.close_matches);
  for (const x of all) assert.ok(Array.isArray(x.interventions));
});
