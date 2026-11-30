// Demo persona: a fictional funder whose scripted answers are typed through the normal reply endpoint.
import { $, sleep, store } from './util.js';
import { state, emit, newSession, reply, api } from './api.js';
import { navigate, toast } from './shell.js';

// Pacing multiplier: 1 is presentation speed. scripts/ui-check.js sets a smaller value.
const speed = () => { const v = Number(store.get('thesismap.demoSpeed')); return v > 0 ? v : 1; };
const wait = (ms) => sleep(ms * speed());

async function typeInto(text) {
  const el = $('#th-input');
  if (!el) return;
  el.value = '';
  const step = speed() < 1 ? 12 : 3;
  for (let i = 0; i < text.length; i += step) { if (!state.demo) return; el.value = text.slice(0, i + step); el.dispatchEvent(new Event('input')); el.scrollTop = el.scrollHeight; await wait(26); }
}
async function sendDemo(input) {
  state.sending = true; emit('sending');
  try { await reply(input); } finally { state.sending = false; emit('sending'); const el = $('#th-input'); if (el) { el.value = ''; el.style.height = ''; } }
}

export async function playDemo() {
  if (state.demo) return;
  state.demo = true;
  emit('demo');
  try {
    await newSession('demo');
    navigate('thesis');
    toast('Playing the demo persona: a fictional funder', { kind: 'info' });
    let guard = 0;
    while (state.demo && state.session.stage !== 'results' && guard++ < 40) {
      // Dwell longer where there is more to read: crux cards and pushback, the summary, the first-read prompt.
      const DWELL = { crux: 2800, summary: 3600, first_read: 2400, confirm: 1200 };
      await wait(DWELL[state.session.stage] || 1500);
      if (!state.demo) break;
      const inp = await api(`/api/sessions/${state.session.id}/persona-next`);
      if (inp.done) break;
      if (state.session.stage === 'confirm') {
        // Mark each threat model the way the persona would, visibly, then continue.
        for (const [id, v] of Object.entries(inp.statuses || {})) {
          state.statuses[id] = v;
          const b = document.querySelector(`.tm-opt[data-id="${CSS.escape(id)}"] .seg button[data-v="${v}"]`);
          b?.closest('.seg')?.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          await wait(700);
        }
        await wait(1200);
        await sendDemo({ statuses: inp.statuses });
        continue;
      }
      if (inp.text) await typeInto(inp.text);
      if (!state.demo) break;
      await wait(500);
      await sendDemo(inp);
    }
    if (state.demo && state.session.stage === 'results') {
      await wait(2600);
      if (state.demo) navigate('overview');
    }
  } catch (e) {
    console.error(e);
    toast(e.message || 'The demo stopped', { kind: 'error' });
  } finally {
    state.demo = false;
    emit('demo');
  }
}
export function stopDemo() { if (state.demo) { state.demo = false; emit('demo'); toast('Demo stopped'); } }
