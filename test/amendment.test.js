// Challenge outcome "accepted amendment" (additive reply choice): the funder adopts the consensus view after the
// counter-position is put to them. Their words are kept; the step counts as agreed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSession, advance } from '../src/elicitation.js';
import { personaInput } from '../src/persona.js';

test('a challenged departure can be withdrawn as an accepted amendment', async () => {
  const s = newSession({ persona: 'demo' });
  let crux = 0, guard = 0;
  // Play the persona until the first challenge.
  while (!(s.stage === 'crux' && s.turns.at(-1).sub === 'challenge') && guard++ < 40) {
    const inp = personaInput(s, crux);
    if (s.stage === 'crux') crux++;
    await advance(s, inp);
  }
  const ch = s.turns.at(-1);
  assert.equal(ch.sub, 'challenge');
  assert.ok(ch.chips.some((c) => c.choice === 'accept'), 'offers the accept choice');
  assert.ok(ch.chips.some((c) => c.choice === 'skip'), 'still offers skip');
  const { template, step } = ch.ref;
  await advance(s, { choice: 'accept', text: '' });
  const ft = s.funder.templates.find((t) => t.id === template);
  assert.equal(ft.steps[step], 'agree');
  const st = s.statements.at(-1);
  assert.equal(st.kind, 'crux_amendment');
  assert.equal(st.ref.step, step);
  assert.equal(s.pending_challenge, null);
  assert.ok(s.inferences.at(-1).text.startsWith('Position revised after the challenge'));
  // Typed words are stored verbatim.
  const s2 = newSession({ persona: 'demo' });
  crux = 0; guard = 0;
  while (!(s2.stage === 'crux' && s2.turns.at(-1).sub === 'challenge') && guard++ < 40) {
    const inp = personaInput(s2, crux);
    if (s2.stage === 'crux') crux++;
    await advance(s2, inp);
  }
  await advance(s2, { choice: 'accept', text: 'Fair point; I will go with the standard view.' });
  assert.equal(s2.statements.at(-1).text, 'Fair point; I will go with the standard view.');
});
