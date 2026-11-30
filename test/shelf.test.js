// Shelf summary: GET /api/sessions keeps its original fields and adds the opening line verbatim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPersona } from '../src/persona.js';
import { sessionSummary } from '../src/shelf.js';

test('session summary keeps the original list fields and adds the verbatim opening line', async () => {
  const s = await runPersona();
  const x = sessionSummary(s);
  for (const k of ['id', 'created_at', 'stage', 'persona', 'decisions']) assert.ok(k in x, `keeps ${k}`);
  assert.equal(x.decisions, s.decisions.length);
  assert.equal(x.opening, s.statements.find((st) => st.kind === 'goal').text, 'opening is the goal statement, verbatim');
  assert.equal(x.first_read_at, s.first_read.at);
  assert.ok(!x.templates.includes('automated-ai-rnd'), 'rejected templates are left out');
});

test('session summary copes with a session that has not started', () => {
  const x = sessionSummary({ id: 'x', created_at: '2026-11-30T00:00:00Z', stage: 'goal', persona: null, decisions: [], statements: [], funder: { templates: [] } });
  assert.equal(x.opening, null);
  assert.equal(x.first_read_at, null);
  assert.deepEqual(x.templates, []);
});
