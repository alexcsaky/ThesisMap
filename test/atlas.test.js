// Atlas endpoints (additive): live map during the conversation and the non-saving crux what-if.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSession, advance } from '../src/elicitation.js';
import { runPersona } from '../src/persona.js';
import { liveMap, whatIfSession } from '../src/atlas.js';

test('live map shows verbatim words and labelled candidate threat models before confirmation', async () => {
  const s = newSession();
  await advance(s, { text: 'I want to stop labs losing control of AI that is smarter than us.' });
  await advance(s, { text: 'Models learn to pretend to be aligned in testing, then once deployed they pursue hidden goals.' });
  await advance(s, { choice: 'skip' });
  assert.equal(s.stage, 'confirm');
  const m = liveMap(s);
  const belief = m.nodes.find((n) => n.kind === 'belief' && n.statement_kind === 'goal');
  assert.equal(belief.text, 'I want to stop labs losing control of AI that is smarter than us.');
  const cands = m.nodes.filter((n) => n.kind === 'template');
  assert.ok(cands.length > 0, 'candidate templates shown');
  assert.ok(cands.every((n) => n.status === 'candidate' && n.inference === true), 'candidates labelled as inference');
  assert.ok(m.edges.every((e) => m.nodes.some((n) => n.id === e.from) && m.nodes.some((n) => n.id === e.to)), 'edges connect real nodes');
  assert.ok(!m.nodes.some((n) => n.kind === 'option'), 'no options before the first read');
});

test('live map after the persona has steps with stances and no options', async () => {
  const s = await runPersona();
  const m = liveMap(s);
  assert.equal(m.candidates.length, 0);
  assert.ok(m.nodes.some((n) => n.kind === 'step' && n.state === 'depart'));
  assert.ok(!m.nodes.some((n) => n.kind === 'option'));
});

test('what-if flips a copy and leaves the session unchanged', async () => {
  const s = await runPersona();
  const before = JSON.stringify(s);
  const ft = s.funder.templates.find((t) => Object.values(t.steps).includes('depart'));
  const stepId = Object.entries(ft.steps).find(([, v]) => v === 'depart')[0];
  const { session: copy, applied } = whatIfSession(s, [`${ft.id}:${stepId}`, 'nope:s1']);
  assert.equal(JSON.stringify(s), before, 'original untouched');
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0], { template: ft.id, step: stepId, from: 'depart', to: 'agree' });
  assert.equal(copy.funder.templates.find((t) => t.id === ft.id).steps[stepId], 'agree');
  assert.equal(copy.statements.length, s.statements.length, 'words unchanged in the copy');
});

test('what-if ignores steps that do not exist and repeated flips', async () => {
  const s = await runPersona();
  const ft = s.funder.templates.find((t) => Object.values(t.steps).includes('depart'));
  const stepId = Object.entries(ft.steps).find(([, v]) => v === 'depart')[0];
  const { session: copy, applied } = whatIfSession(s, [`${ft.id}:nonexistent`, `${ft.id}:${stepId}`, `${ft.id}:${stepId}`]);
  assert.equal(applied.length, 1, 'only the real step, once');
  assert.equal(copy.funder.templates.find((t) => t.id === ft.id).steps[stepId], 'agree', 'flipped, not flipped back');
});
