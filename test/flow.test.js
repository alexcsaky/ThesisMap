// End-to-end flow test: persona through elicitation, ranking, map, comparison and gaps on real cached data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPersona } from '../src/persona.js';
import { rank } from '../src/ranking.js';
import { classifyOpportunity } from '../src/classify.js';
import { sessionTemplates } from '../src/elicitation.js';
import { buildMap, compareFirstRead, findGaps } from '../src/results.js';

test('persona runs the whole flow to results', async () => {
  const s = await runPersona();
  assert.equal(s.stage, 'results');
  assert.ok(s.first_read?.locked, 'first read locked');
  assert.ok(s.statements.find((x) => x.kind === 'goal').text.startsWith('I want to make it less likely'), 'verbatim goal');
  const opps = JSON.parse(readFileSync('data/opportunities.json', 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
  const tm = sessionTemplates(s);
  const funder = { ...s.funder, _templateById: Object.fromEntries(tm.map((t) => [t.id, t])) };
  const r = rank(opps, funder);
  assert.ok(r.shortlist.length > 0, 'shortlist non-empty');
  for (const x of r.shortlist) { assert.ok(Array.isArray(x.gate.checks)); assert.ok(typeof x.fit.score === 'number'); }
  const map = buildMap(s, r);
  assert.ok(map.nodes.some((n) => n.kind === 'belief' && n.text === s.statements[0].text), 'map shows verbatim words');
  const cmp = compareFirstRead(s, r);
  assert.ok(cmp.first_read.text);
  const gaps = findGaps(s, r, opps, JSON.parse(readFileSync('data/library/gap-plans.json', 'utf8')));
  assert.ok(Array.isArray(gaps));
  globalThis.__out = { s, r, map, cmp, gaps };
  console.log(JSON.stringify({
    templates: s.funder.templates, matches: s.matches.slice(0, 4).map((m) => [m.template, m.score]),
    counts: r.counts, fallback: r.fallback_used,
    top: r.shortlist.slice(0, 8).map((x) => [x.opportunity.title.slice(0, 60), x.gate.passed, x.fit.score, x.fit.paths[0]?.intervention]),
    cmp: { agree: cmp.agree.map((a) => a.id), tool_only: cmp.tool_only.map((a) => a.id), funder_only: cmp.funder_only.map((a) => a.id), named: cmp.named.length },
    gaps: gaps.map((g) => [g.title, g.supply_passing, g.people.length]),
    mapNodes: map.nodes.length, mapEdges: map.edges.length,
  }, null, 1));
});
