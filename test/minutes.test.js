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
    gate: { passed: false, verified_signals: [], checks: [{ label: 'Ask is specified', result: 'pass' }, { label: 'Verified track record', result: 'fail' }, { label: 'External reliability check', result: 'n/a' }] },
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
  assert.deepEqual(e.waived_checks, []);
  const waived = evidenceOf({ opportunity: { amount: { min: 5000 } }, gate: { passed: true, verified_signals: [], checks: [{ id: 'track', label: 'Verified track record', result: 'pass' }] }, fit: { score: 0.5 } });
  assert.deepEqual(waived.waived_checks, ['Verified track record']);
  assert.equal(waived.min_ask, 5000);
  assert.equal(waived.track_on_research, false);
  assert.equal(e.research_claims, 0);
  // Statements research quoted from the application count as the applicant's claims too; a track record resting only
  // on research findings is flagged.
  const res = evidenceOf({
    opportunity: { claims: [{ text: 'a' }], _research: { ran_at: 'x', claims: { claims: [{ span: 'b' }, { span: 'c' }], tally: { supported: 2 } } } },
    gate: { passed: true, verified_signals: [{ kind: 'claim supported by tool research' }], checks: [{ id: 'track', label: 'Verified track record', result: 'pass' }] },
    fit: { score: 0.7 },
  });
  assert.equal(res.applicant_claims, 1);
  assert.equal(res.research_claims, 2);
  assert.equal(res.track_on_research, true);
  const ref = evidenceOf({ opportunity: { _research: { ran_at: 'x', claims: { tally: { 'partly supported': 2 }, claims: [
    { verdict: 'partly supported', reason: 'A public record matches the work cited, but it does not clearly name the applicant.' },
    { verdict: 'partly supported', reason: 'Independent records confirm part of it.' }] } } }, gate: { passed: true, checks: [] }, fit: { score: 0.5 } });
  assert.equal(ref.research.reference_only, 1);
  assert.equal(evidenceOf(null), null);
});
