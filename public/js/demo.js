// Demo funder: plays the fictional persona's scripted answers through the normal reply endpoint,
// so nothing is short-circuited. The answers come from GET /api/sessions/:id/persona-next.
import { $, api } from './util.js';
import { state, emit, startSession, reply } from './state.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Pacing (ms). Slow enough to read the mandate assembling; the whole run takes a little over a minute.
export const PACE = { think: 1600, crux: 3000, confirm: 3200, beforeSend: 650, typeStep: 3, typeDelay: 24 };
// Automated checks (scripts/ui-check.js) set window.__THESISMAP_FAST before load to run the same flow quickly.
if (globalThis.__THESISMAP_FAST) Object.assign(PACE, { think: 60, crux: 60, confirm: 80, beforeSend: 20, typeStep: 40, typeDelay: 4 });

async function typeInto(text) {
  const el = $('#input');
  if (!el) return;
  el.value = '';
  for (let i = 0; i < text.length; i += PACE.typeStep) {
    if (!state.demo) return;
    el.value = text.slice(0, i + PACE.typeStep);
    el.scrollTop = el.scrollHeight;
    await sleep(PACE.typeDelay);
  }
}

export function stopDemo() { if (state.demo) { state.demo = false; emit('demo'); } }

export async function playDemo() {
  if (state.demo) return;
  state.demo = true; emit('demo');
  try {
    await startSession('demo');
    let guard = 0;
    while (state.session.stage !== 'results' && guard++ < 40 && state.demo) {
      await sleep(state.session.stage === 'crux' ? PACE.crux : PACE.think);
      if (!state.demo) break;
      const inp = await api(`/api/sessions/${state.session.id}/persona-next`);
      if (inp.done) break;
      if (state.session.stage === 'confirm') {
        state.statuses = inp.statuses;
        emit('statuses');
        await sleep(PACE.confirm);
        if (!state.demo) break;
        await reply({ statuses: inp.statuses });
        continue;
      }
      if (inp.text) await typeInto(inp.text);
      if (!state.demo) break;
      await sleep(PACE.beforeSend);
      await reply(inp);
      if ($('#input')) $('#input').value = '';
    }
  } finally {
    state.demo = false; emit('demo');
  }
}
