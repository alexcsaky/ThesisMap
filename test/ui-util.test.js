// Display helpers of the committee interface (public/js/util.js): plain ES module, importable in node.
// They decide how a diligence result is named, so they are tested like engine code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateLabel, reasonText, unmd, esc, checkState, refOnly, scenarioLabel } from '../public/js/util.js';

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

test('a cited reference alone is told apart from support, and scenario labels keep their meaning', () => {
  assert.equal(refOnly({ verdict: 'partly supported', reason: 'A public record matches the work cited, but it does not clearly name the applicant.' }), true);
  assert.equal(refOnly({ verdict: 'partly supported', reason: 'The page the claim cites exists; its content was not checked.' }), true);
  assert.equal(refOnly({ verdict: 'partly supported', reason: 'Independent SFF records show three grants.' }), false);
  assert.equal(refOnly({ verdict: 'supported', reason: 'does not clearly name the applicant' }), false);
  // With no stance known, the engine's label is shown as it is.
  const l = 'If you are wrong about "Model becomes situationally aware" (Scheming / deceptive alignment)';
  assert.equal(scenarioLabel(l), l);
  assert.equal(scenarioLabel('If Scheming / deceptive alignment is not a real risk'), 'If Scheming / deceptive alignment is not a real risk');
});

test('the funder\'s stance on a step: amendment only when it is their latest word', async () => {
  const { state, stanceOn } = await import('../public/js/state.js');
  const st = (kind, choice, step = 's1') => ({ kind, text: kind, ref: { template: 't', step, choice } });
  const session = (steps, statements) => ({ funder: { templates: [{ id: 't', status: 'confirmed', steps }] }, statements });
  state.session = session({ s1: 'agree' }, [st('crux', 'differs'), st('crux_amendment', 'accept')]);
  assert.equal(stanceOn('t', 's1'), 'amended');
  // A later challenge on the same step reopened it: the dissent stands.
  state.session = session({ s1: 'depart' }, [st('crux', 'differs'), st('crux_amendment', 'accept'), st('crux', 'differs')]);
  assert.equal(stanceOn('t', 's1'), 'depart');
  // Free text the tool read as agreement is not a plain concurrence.
  state.session = session({ s1: 'agree' }, [st('crux', null)]);
  assert.equal(stanceOn('t', 's1'), 'own_words');
  state.session = session({ s1: 'agree' }, [st('crux', 'same')]);
  assert.equal(stanceOn('t', 's1'), 'agree');
  state.session = null;
});
