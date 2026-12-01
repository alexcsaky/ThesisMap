// Console views: pipeline rows and overview figures are read-only summaries of rank().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPersona } from '../src/persona.js';
import { rank, gate as gateOf } from '../src/ranking.js';
import { classifyOpportunity } from '../src/classify.js';
import { sessionTemplates } from '../src/elicitation.js';
import { pipelineRows, overviewFigures } from '../src/console.js';

// A port the operating system says is free, so a test server never collides with another server on this machine.
async function freePort() {
  const net = await import('node:net');
  return new Promise((resolve) => { const srv = net.createServer(); srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
}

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
    if (x.best) assert.ok(Array.isArray(x.best.evidence) && x.best.evidence.length <= 4, 'best path carries the words it rests on');
    if (x.research) assert.ok(Number.isInteger(x.research.cited_only) && x.research.cited_only <= (x.research.tally?.['partly supported'] || 0), 'cited-only verdicts are a subset of partly supported');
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

test('a thesis can be named over HTTP, the name is listed, and bad JSON is a 400', async () => {
  const { spawn } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: mkdtempSync(join(tmpdir(), 'tm-name-')) };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/api/status`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)); }
    const s = await (await fetch(`${base}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    const r = await (await fetch(`${base}/api/sessions/${s.id}/name`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '  Q1   loss-of-control round ' }) })).json();
    assert.equal(r.name, 'Q1 loss-of-control round');
    const st = await (await fetch(`${base}/api/status`)).json();
    assert.ok(st.data.listings_fetched_at === null || !Number.isNaN(Date.parse(st.data.listings_fetched_at)), 'status says when the listings were fetched');
    const list = await (await fetch(`${base}/api/sessions`)).json();
    assert.equal(list.find((x) => x.id === s.id).name, 'Q1 loss-of-control round');
    // Malformed JSON is the caller's mistake: 400 with a reason, not a 500.
    const bad = await fetch(`${base}/api/v1/match`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"statements": [' });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /not valid JSON/);
    const wrongShape = await fetch(`${base}/api/v1/match`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'labs lose control' }) });
    assert.equal(wrongShape.status, 400);
    const ok = await (await fetch(`${base}/api/v1/match`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ statements: ['models pretend to be aligned in testing'] }) })).json();
    assert.ok(Array.isArray(ok.matches) && ok.matches.length > 0);
  } finally { child.kill(); }
});

test('a pushback card carries the title and author of the position it cites', async () => {
  const { runPersona } = await import('../src/persona.js');
  const s = await runPersona();
  const deps = s.turns.map((t) => t.departure).filter(Boolean);
  assert.ok(deps.length > 0, 'the persona meets at least one pushback');
  for (const d of deps.filter((x) => x.source)) {
    assert.ok('source_title' in d && 'source_author' in d);
  }
  assert.ok(deps.some((d) => d.source_author), 'at least one pushback names who argues it');
});

test('a funder can remove an inferred filter, and it is logged', async () => {
  const { spawn } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'tm-filter-'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: dir };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  const post = async (u, b) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/api/status`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)); }
    const s = await (await post('/api/sessions', {})).json();
    // Walk to the constraints step and state two constraints in the funder's words.
    let cur = s;
    for (let i = 0; i < 30 && cur.stage !== 'constraints'; i++) {
      const st = cur.stage;
      const b = st === 'goal' ? { text: 'Tell when models deceive their evaluators.' } : st === 'worry' ? { text: 'Models look aligned in testing and pursue other goals once deployed.' } : st === 'confirm' ? { statuses: Object.fromEntries((cur.matches || []).slice(0, 1).map((m) => [m.template, 'fits'])) } : st === 'grant_size' ? { text: 'Usually $30k.' } : st === 'budget' ? { text: '$300k.' } : { choice: 'skip' };
      cur = await (await post(`/api/sessions/${s.id}/reply`, b)).json();
    }
    cur = await (await post(`/api/sessions/${s.id}/reply`, { text: 'No lobbying. Maximum ask $150k.' })).json();
    assert.deepEqual(cur.funder.constraints.exclude_keywords, ['lobby']);
    assert.equal(cur.funder.constraints.max_ask_usd, 150000);
    const r = await (await post(`/api/sessions/${s.id}/filters/remove`, { kind: 'max_ask' })).json();
    assert.equal(r.funder.constraints.max_ask_usd, null);
    assert.deepEqual(r.funder.constraints.exclude_keywords, ['lobby'], 'other filters stay');
    assert.ok(r.events.some((e) => e.type === 'filter_removed' && e.kind === 'max_ask'));
    assert.ok(r.statements.some((x) => x.kind === 'constraints' && x.text === 'No lobbying. Maximum ask $150k.'), 'the funder\'s words are untouched');
    const bad = await post(`/api/sessions/${s.id}/filters/remove`, { kind: 'max_ask' });
    assert.equal(bad.status, 400);
    // A decision records the gate result at that moment for any option, shortlisted or not.
    let st = r;
    for (let i = 0; i < 10 && st.stage !== 'results'; i++) st = await (await post(`/api/sessions/${s.id}/reply`, st.stage === 'first_read' ? { text: 'Interpretability, about $40k.' } : { choice: 'ok' })).json();
    const pl = await (await fetch(`${base}/api/sessions/${s.id}/pipeline?scope=all`)).json();
    const far = pl.rows.find((x) => !x.shortlist_rank);
    const after = await (await post(`/api/sessions/${s.id}/decision`, { opportunity_id: far.id, decision: 'maybe' })).json();
    const d = after.decisions.at(-1);
    assert.equal(d.in_shortlist, false);
    assert.equal(typeof d.gate_at_decision?.passed, 'boolean');
    assert.equal(d.gate_at_decision.passed, far.gate.passed);
    // A caller's mistakes get a 400 and are not logged.
    const n0 = after.decisions.length;
    assert.equal((await post(`/api/sessions/${s.id}/decision`, { opportunity_id: far.id, decision: 'yolo' })).status, 400);
    assert.equal((await post(`/api/sessions/${s.id}/decision`, { opportunity_id: 'no-such-option', decision: 'pass' })).status, 400);
    assert.equal((await post(`/api/sessions/${s.id}/decision`, { opportunity_id: far.id, decision: 'fund', amount: 'lots' })).status, 400);
    assert.equal((await (await fetch(`${base}/api/sessions/${s.id}`)).json()).decisions.length, n0);
    // What was shown is logged with whether each option passed the gate by exception (additive).
    const res = await (await fetch(`${base}/api/sessions/${s.id}/results`)).json();
    const logged = (await (await fetch(`${base}/api/sessions/${s.id}`)).json()).shown.at(-1).items;
    assert.ok(logged.length && logged.every((x) => typeof x.gate_by_exception === 'boolean'));
    for (const x of logged) { const row = res.shortlist.find((y) => y.id === x.id); if (row) assert.equal(x.gate_by_exception, !!(row.gate.passed && row.gate.little_public_record)); }
  } finally { child.kill(); }
});

test('a pass by exception is marked as such in the gate record, and the check is not called verified', () => {
  const cfg = JSON.parse(readFileSync(new URL('../config/ranking.json', import.meta.url), 'utf8'));
  const small = cfg.gate.small_ask_without_record_usd;
  const o = { id: 'x', title: 'A small first ask', amount: { min: small, ideal: small }, signals: {}, claims: [] };
  const g = gateOf(o, cfg, null);
  const track = g.checks.find((c) => c.id === 'track');
  assert.equal(g.passed, true);
  assert.equal(g.little_public_record, true);
  assert.equal(track.by_exception, true);
  assert.equal(track.label, 'Track record');
  assert.ok(!g.checks.some((c) => /verified track record/i.test(c.label)));
});

test('a crux reply with no words and an unrecognised choice is a skip, not an undefined stance', async () => {
  const { newSession, advance } = await import('../src/elicitation.js');
  const s = newSession({});
  for (let i = 0; i < 30 && s.stage !== 'crux'; i++) {
    const st = s.stage;
    await advance(s, st === 'goal' ? { text: 'Tell when models deceive their evaluators.' } : st === 'worry' ? { text: 'Models look aligned in testing and pursue other goals once deployed.' } : st === 'confirm' ? { statuses: Object.fromEntries((s.matches || []).slice(0, 1).map((m) => [m.template, 'fits'])) } : { choice: 'skip' });
  }
  assert.equal(s.stage, 'crux');
  const before = s.crux_pos;
  await advance(s, { choice: 'agree' });
  assert.ok(!s.inferences.some((x) => /undefined/.test(x.text)), 'no undefined stance');
  assert.ok(s.crux_pos > before || s.stage !== 'crux', 'moves on as a skip');
});

test('/api/v1/rank answers a funder with no known threat model with a 400, not an empty shortlist', async () => {
  const { spawn } = await import('node:child_process');
  const port = await freePort();
  const child = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, PORT: String(port), THESISMAP_ANTHROPIC_API_KEY: '', ANTHROPIC_API_KEY: '' }, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${base}/api/status`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const post = (b) => fetch(`${base}/api/v1/rank`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ funder: { templates: [{ id: 'nope', status: 'confirmed' }] } })).status, 400);
    const ok = await post({ funder: { templates: [{ id: 'scheming', status: 'confirmed', steps: {} }] } });
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).shortlist.length > 0);
  } finally { child.kill(); }
});

test('malformed uploads, ratings and replies are 400s, and a bad upload leaves the private stack alone', async () => {
  const { spawn } = await import('node:child_process');
  const { mkdtempSync, mkdirSync, cpSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  // A throwaway copy so the private stack on this machine is untouched.
  const dir = mkdtempSync(join(tmpdir(), 'tm-val-'));
  for (const d of ['src', 'public', 'config', 'data/library', 'data/research', 'data/eval']) cpSync(d, join(dir, d), { recursive: true });
  for (const f of ['data/opportunities.json', 'package.json']) cpSync(f, join(dir, f));
  mkdirSync(join(dir, 'data/local'), { recursive: true });
  const port = await freePort();
  const child = spawn(process.execPath, ['src/server.js'], { cwd: dir, env: { ...process.env, PORT: String(port), THESISMAP_ANTHROPIC_API_KEY: '', ANTHROPIC_API_KEY: '' }, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  const post = (p, b) => fetch(`${base}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${base}/api/status`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const good = await post('/api/private/applications', { format: 'csv', content: 'title,summary,amount_min\nA test,Interpretability work,5000\n' });
    assert.equal(good.status, 200);
    assert.equal((await good.json()).count, 1);
    for (const b of [{}, { format: 'xml', content: 'x' }, { format: 'csv', content: 'title,summary\n' }, { format: 'json', content: '{not json' }, { format: 'json', content: '[]' }]) {
      assert.equal((await post('/api/private/applications', b)).status, 400, JSON.stringify(b));
    }
    const st = await (await fetch(`${base}/api/status`)).json();
    assert.equal(st.private.applications, 1, 'a refused upload does not replace what is loaded');
    assert.equal((await post('/api/eval/ratings', {})).status, 400);
    const s = await (await post('/api/sessions', {})).json();
    assert.equal((await post(`/api/sessions/${s.id}/reply`, { text: 123 })).status, 400);
  } finally { child.kill(); (await import('node:fs')).rmSync(dir, { recursive: true, force: true }); }
});
