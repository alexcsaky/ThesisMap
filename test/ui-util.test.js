// Display helpers of the committee interface (public/js/util.js): plain ES module, importable in node.
// They decide how a diligence result is named, so they are tested like engine code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateLabel, reasonText, unmd, esc, checkState } from '../public/js/util.js';

const track = (evidence) => ({ id: 'track', label: 'Verified track record', result: 'pass', reason: `${evidence.length} verified signals: ${evidence.map((e) => e.kind).join(', ')}.`, evidence });

test('gate labels: failed, waived, passed on research, passed', () => {
  assert.equal(gateLabel({ passed: false, checks: [] }).text, 'Failed');
  const waived = { passed: true, checks: [{ id: 'track', result: 'pass' }], verified_signals: [] };
  assert.equal(checkState(waived.checks[0], waived), 'waived');
  assert.equal(gateLabel(waived).text, 'Passed with waiver');
  const research = [{ kind: 'claim supported by tool research' }, { kind: 'claim supported by tool research' }];
  assert.equal(gateLabel({ passed: true, checks: [track(research)], verified_signals: research }).text, 'Passed on research');
  const mixed = [{ kind: 'platform funding' }, { kind: 'claim supported by tool research' }];
  assert.equal(gateLabel({ passed: true, checks: [track(mixed)], verified_signals: mixed }).text, 'Passed');
});

test('tool research is never called verified in the track-record reason', () => {
  const research = [{ kind: 'claim supported by tool research' }, { kind: 'claim supported by tool research' }];
  assert.ok(!/verified signal/.test(reasonText(track(research))));
  assert.match(reasonText(track(research)), /no verified record/);
  const mixed = [{ kind: 'platform funding' }, { kind: 'claim supported by tool research' }];
  assert.match(reasonText(track(mixed)), /verified records or research findings/);
  const plain = { reason: '3 verified signals: prior grant, endorsement, endorsement.' };
  assert.equal(reasonText(plain), plain.reason);
});

test('applicant text loses markdown but keeps its words, and stays escaped', () => {
  assert.equal(unmd('See <https://a.example/x> --- then **bold** and [a link](https://b.example)'), 'See https://a.example/x · then bold and a link');
  assert.equal(esc(unmd('<script>x</script>')), '&lt;script&gt;x&lt;/script&gt;');
});
