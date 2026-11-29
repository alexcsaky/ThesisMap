// Back-test helpers: Wilson interval, outcome labels and the as-of gate, on fixtures (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, labelOutcome, gateAsOf, askBucket, grantRecipientNames, summarise, fisherExact } from '../scripts/backtest.js';
import { rankingConfig } from '../src/config.js';

test('Wilson interval matches reference values', () => {
  assert.deepEqual(wilson(0, 0), [null, null]);
  // 8 of 10: reference Wilson 95% interval is about [0.490, 0.943]
  const [lo, hi] = wilson(8, 10);
  assert.ok(Math.abs(lo - 0.490) < 0.002, `lo ${lo}`);
  assert.ok(Math.abs(hi - 0.943) < 0.002, `hi ${hi}`);
  // 0 of 20 has a lower bound of 0 and an upper bound of about 0.161
  const [lo0, hi0] = wilson(0, 20);
  assert.equal(lo0, 0);
  assert.ok(Math.abs(hi0 - 0.161) < 0.002, `hi ${hi0}`);
  // all successes: upper bound 1
  assert.equal(wilson(5, 5)[1], 1);
});

const old = '2024-03-01T00:00:00Z';
const recent = '2026-10-01T00:00:00Z';
const fr = { special_type: 'final report', created_at: '2025-01-01T00:00:00Z' };
const pu = { special_type: 'progress update', created_at: '2024-09-01T00:00:00Z' };
const plain = { special_type: null, created_at: '2024-05-01T00:00:00Z' };

test('label: final report means delivered, whatever the stage', () => {
  assert.equal(labelOutcome({ stage: 'active', created_at: old }, [plain, fr]), 'delivered');
  assert.equal(labelOutcome({ stage: 'complete', created_at: old }, [fr]), 'delivered');
});

test('label: complete with a progress update is delivered; active with one is in progress', () => {
  assert.equal(labelOutcome({ stage: 'complete', created_at: old }, [pu]), 'delivered');
  assert.equal(labelOutcome({ stage: 'active', created_at: old }, [pu]), 'in_progress');
});

test('label: old funded project with no report or update is no_report; a recent one is in progress', () => {
  assert.equal(labelOutcome({ stage: 'active', created_at: old }, [plain]), 'no_report');
  assert.equal(labelOutcome({ stage: 'complete', created_at: old }, []), 'no_report');
  assert.equal(labelOutcome({ stage: 'active', created_at: recent }, []), 'in_progress');
});

test('label: unfunded, other stages and missing comments are kept apart', () => {
  assert.equal(labelOutcome({ stage: 'not funded', created_at: old }, []), 'not_funded');
  assert.equal(labelOutcome({ stage: 'proposal', created_at: old }, []), 'other_stage');
  assert.equal(labelOutcome({ stage: 'active', created_at: old }, null), 'unclear');
});

test('as-of gate: no record fails under the default config, passes the absorb check only when small', () => {
  const g = rankingConfig().gate;
  const r = gateAsOf({ ask: 20000 }, g);
  assert.equal(r.passed, g.unknown_is === 'pass');
  assert.equal(r.has_signal, false);
  const lenient = gateAsOf({ ask: 20000 }, { ...g, unknown_is: 'pass' });
  assert.equal(lenient.passed, true);
  const big = gateAsOf({ ask: 500000 }, { ...g, unknown_is: 'pass' });
  assert.equal(big.passed, false);
});

test('as-of gate: earlier funded Manifund project counts, and the ask must be in proportion', () => {
  const g = { ...rankingConfig().gate, max_ask_to_largest_verified_funding_ratio: 4, min_platform_donations_usd: 1000 };
  const prior = [{ slug: 'a', stage: 'complete', created_at: '2023-01-01', received_usd: 10000 }];
  assert.equal(gateAsOf({ ask: 30000, prior_manifund: prior }, g).passed, true);
  assert.equal(gateAsOf({ ask: 50000, prior_manifund: prior }, g).passed, false);
  // an earlier project that was never funded is not a signal
  assert.equal(gateAsOf({ ask: 5000, prior_manifund: [{ ...prior[0], stage: 'not funded' }] }, g).has_signal, false);
  // a third-party grant counts
  assert.equal(gateAsOf({ ask: 30000, prior_grants: [{ amount: 20000, text: 'LTFF - X' }] }, g).passed, true);
  // no ask fails
  assert.equal(gateAsOf({ ask: null, prior_grants: [{ amount: 20000 }] }, g).passed, false);
});

test('helpers: ask buckets, grant recipient names, summaries', () => {
  assert.equal(askBucket(9999), '<10k');
  assert.equal(askBucket(10000), '10-50k');
  assert.equal(askBucket(50000), '50k+');
  assert.deepEqual(grantRecipientNames({ source: 'ltff', name: 'LTFF 2025 Q4 - Jane Doe', recipient: { name: 'A film project' } }).sort(), ['a film project', 'jane doe']);
  assert.deepEqual(grantRecipientNames({ source: 'manifund', name: 'Bob - Thing', recipient: { name: 'Thing' } }), ['thing']);
  const s = summarise([{ label: 'delivered' }, { label: 'no_report' }, { label: 'in_progress' }]);
  assert.equal(s.n, 2);
  assert.equal(s.rate, 0.5);
  assert.equal(s.in_progress_or_unclear, 1);
});

test('Fisher exact test matches reference values', () => {
  assert.ok(Math.abs(fisherExact(3, 1, 1, 3) - 0.4857) < 0.001);
  assert.equal(fisherExact(5, 5, 5, 5), 1);
  assert.ok(fisherExact(10, 0, 0, 10) < 0.0001);
});
