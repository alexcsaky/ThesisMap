// Minutes: evidence snapshot stored with each decision (additive field).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceOf } from '../src/minutes.js';

test('evidenceOf summarises gate, fit, records, claims and research', () => {
  const r = {
    opportunity: {
      claims: [{ text: 'We will ship a benchmark' }, { text: '' }],
      signals: { prior_grants: [{ status: 'verified' }], platform_funding: [{ status: 'claimed by applicant' }], endorsements: [{ status: 'verified' }] },
      _research: { ran_at: '2026-11-29T00:00:00Z', llm: { enabled: false }, claims: { tally: { supported: 1 } } },
    },
    gate: { passed: false, checks: [{ label: 'Ask is specified', result: 'pass' }, { label: 'Verified track record', result: 'fail' }, { label: 'External reliability check', result: 'n/a' }] },
    fit: { score: 0.81234 },
  };
  const e = evidenceOf(r, '2026-11-30T00:00:00Z');
  assert.equal(e.gate_passed, false);
  assert.deepEqual(e.gate_checks, { pass: 1, fail: 1, unknown: 0, not_applicable: 1 });
  assert.deepEqual(e.failed_checks, ['Verified track record']);
  assert.equal(e.fit, 0.812);
  assert.equal(e.verified_records, 2);
  assert.equal(e.applicant_claims, 1);
  assert.equal(e.research.tally.supported, 1);
  assert.equal(e.research.with_claude, false);
  assert.equal(e.data_as_of, '2026-11-30T00:00:00Z');
  assert.equal(evidenceOf(null), null);
});
