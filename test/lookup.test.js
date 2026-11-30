// Lookup of any open opportunity (additive endpoints GET /api/opportunities and GET /api/sessions/:id/opportunities/:oppId).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchOpportunities, placeIn } from '../src/lookup.js';

const opps = [
  { id: 'a', title: 'Modelling Cooperation in Multi-Agent Systems', source_label: 'grantmaking.ai', who: { org: { name: 'CaML' } }, what: 'Simulations', amount: { min: 10000, ideal: 50000 }, _research: { ran_at: 'x', llm: { enabled: true } } },
  { id: 'b', title: 'Interpretability reading group', source_label: 'Manifund', who: { name: 'Lydia' }, what: 'A reading group on cooperation', _research: { ran_at: 'x', llm: { enabled: false } } },
  { id: 'c', title: 'Évaluations de sécurité', source_label: 'Manifund', who: { name: 'Zoé' }, what: 'Evals', _research: null },
];

test('searchOpportunities matches words across fields, ranks title hits first', () => {
  const r = searchOpportunities(opps, 'cooperation');
  assert.deepEqual(r.map((x) => x.id), ['a', 'b']);
  assert.equal(r[0].researched, 'claude');
  assert.equal(r[1].researched, 'rules');
  assert.equal(r[0].org, 'CaML');
  assert.equal('score' in r[0], false);
});

test('searchOpportunities filters by research and ignores accents', () => {
  assert.deepEqual(searchOpportunities(opps, '', { researched: 'claude' }).map((x) => x.id), ['a']);
  assert.deepEqual(searchOpportunities(opps, '', { researched: 'any' }).map((x) => x.id).sort(), ['a', 'b']);
  assert.deepEqual(searchOpportunities(opps, 'evaluations securite').map((x) => x.id), ['c']);
  assert.equal(searchOpportunities(opps, '', { limit: 2 }).length, 2);
});

test('placeIn reports shortlist rank, failed close match or neither', () => {
  const ranked = { shortlist: [{ id: 'x' }, { id: 'y' }], gate_failed_close: [{ id: 'z' }] };
  assert.deepEqual(placeIn(ranked, 'y'), { list: 'shortlist', rank: 2 });
  assert.deepEqual(placeIn(ranked, 'z'), { list: 'gate_failed_close', rank: null });
  assert.deepEqual(placeIn(ranked, 'q'), { list: 'other', rank: null });
});
