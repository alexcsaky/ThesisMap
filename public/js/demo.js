// Guided demo: a fictional funder (src/persona.js) answers through the normal reply endpoint, and the story is told in
// beats. On each beat the page dims except the region that matters and a short caption says what is happening; the
// conversation steps between beats run quickly and quietly. Nothing is short-circuited: every answer goes through the
// same API a real funder uses, and every figure on screen is real.
import { $, sleep, store, num } from './util.js';
import { state, emit, newSession, reply, api, getPipeline } from './api.js';
import { navigate, href, toast, newThesis } from './shell.js';
import { startTour, endTour, beat, lift, setWaiting, finish, tourActive } from './tour.js';

// Pacing multiplier: 1 is presentation speed. scripts/ui-check.js sets a smaller value.
const speed = () => { const v = Number(store.get('thesismap.demoSpeed')); return v > 0 ? v : 1; };
const wait = (ms) => sleep(ms * speed());

// On a phone the conversation and the thesis panel are two panes: show the one a beat points at.
const pane = (which) => () => { const b = document.querySelector(`.th-switch [data-pane="${which}"]`); if (b && b.offsetParent && b.getAttribute('aria-pressed') !== 'true') b.click(); };
const openDet = (id) => () => { const d = document.getElementById(id); if (d && !d.open) d.open = true; };

export const BEATS = {
  goal: { route: '#/thesis', sel: '#th-scroll .turn.funder .bubble', caption: 'A funder says, in their own words, what they want to change.', prepare: pane('convo') },
  words: { route: '#/thesis', sel: '#th-panel [data-sec="change"]', caption: 'Their words are kept exactly as written, never paraphrased.', prepare: pane('panel'), block: 'start' },
  models: { route: '#/thesis', sel: '.confirm-card', caption: 'The tool matches threat models, labelled as its own inference.', prepare: pane('convo') },
  crux: { route: '#/thesis', sel: '.crux-card:not(.is-past)', backSel: '.crux-card', caption: 'At each crux: the standard argument, and who makes it.', prepare: pane('convo') },
  pushback: { route: '#/thesis', sel: '.pushback-card', caption: 'They disagree. The tool pushes back with a published view.', prepare: pane('convo') },
  lock: { route: '#/thesis', sel: '.locked-card', caption: 'Before any recommendation, they say what they would fund. Locked.', prepare: pane('convo') },
  funnel: { route: '#/overview', sel: '.ov-funnel', caption: () => { const c = state.overview?.counts; return c ? `${num(c.total)} open asks: ${num(c.close_matches)} fit their thesis, ${num(c.passing_close)} pass the quality gate.` : 'Open asks narrowed down: fit to their thesis, then the quality gate.'; }, block: 'start', settle: 1800 },
  compare: { route: '#/overview', sel: '.ov-cmp', caption: 'Their first read, set against the tool’s shortlist.' },
  gate: { sel: '#op-det-gate', caption: 'One shortlisted option: the quality gate, check by check, with reasons.', prepare: openDet('op-det-gate'), block: 'start' },
  fit: { sel: '.op-blk-fit', caption: 'Fit to their thesis is scored separately, after the gate.' },
  claims: { sel: '#op-det-claims', caption: 'Every claim shows its status, verified or claimed, and its source.', prepare: openDet('op-det-claims'), block: 'start' },
};
const ORDER = ['goal', 'words', 'models', 'crux', 'pushback', 'lock', 'funnel', 'compare', 'gate', 'fit', 'claims'];
const TOTAL = ORDER.length + 1; // plus "Your turn"

async function send(input) {
  state.sending = true; emit('sending'); setWaiting(true);
  try { await reply(input); } finally { state.sending = false; emit('sending'); setWaiting(false); const el = $('#th-input'); if (el) { el.value = ''; el.style.height = ''; } }
}
const show = async (id, extra = {}) => { if (state.demo) await beat({ id, ...BEATS[id], ...extra }); };

export async function playDemo() {
  if (state.demo) return;
  state.demo = true;
  emit('demo');
  try {
    await newSession('demo');
    navigate('thesis');
    startTour({ beats: TOTAL, exit: () => stopDemo() });
    let cruxSeen = false, pushbackSeen = false, guard = 0;
    while (state.demo && state.session.stage !== 'results' && guard++ < 50) {
      const s = state.session;
      const inp = await api(`/api/sessions/${s.id}/persona-next`);
      if (inp.done || !state.demo) break;
      const stage = s.stage;
      if (stage === 'confirm') {
        await show('models');
        if (!state.demo) break;
        // Mark each threat model the way the persona would, visibly, then continue.
        for (const [id, v] of Object.entries(inp.statuses || {})) {
          state.statuses[id] = v;
          const b = document.querySelector(`.tm-opt[data-id="${CSS.escape(id)}"] .seg button[data-v="${v}"]`);
          b?.closest('.seg')?.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          await wait(250);
        }
        lift();
        await send({ statuses: inp.statuses });
        continue;
      }
      if (stage === 'crux' && !cruxSeen && !s.pending_challenge) { cruxSeen = true; await show('crux'); lift(); if (!state.demo) break; }
      await wait(stage === 'goal' ? 600 : 250);
      await send(inp);
      if (!state.demo) break;
      if (stage === 'goal') { await show('goal'); await show('words'); lift(); }
      if (stage === 'crux' && state.session.pending_challenge && !pushbackSeen && lastTool()?.departure) { pushbackSeen = true; await show('pushback'); lift(); }
      if (stage === 'first_read') { await show('lock'); lift(); }
    }
    if (!state.demo) return;
    navigate('overview');
    await show('funnel');
    await show('compare');
    lift();
    if (!state.demo) return;
    // Shortlist option 3: a verified platform record and tool research, the fullest example (option 1 passes by exception).
    const p = await getPipeline(true);
    const row = p?.rows?.find((r) => r.shortlist_rank === 3) || p?.rows?.find((r) => r.shortlist_rank);
    if (row) {
      navigate('pipeline', row.id);
      const route = href('pipeline', row.id);
      await show('gate', { route });
      await show('fit', { route });
      await show('claims', { route });
    }
    if (!state.demo) return;
    finish({
      title: 'Your turn',
      actions: [
        { label: 'Start a thesis', primary: true, run: async () => { stopDemo({ quiet: true }); await newThesis(); } },
        { label: 'Explore this one', run: () => stopDemo({ quiet: true }) },
      ],
    });
  } catch (e) {
    console.error(e);
    stopDemo({ quiet: true });
    toast(`Demo stopped: ${e.message || 'something failed'}`, { kind: 'error' });
  }
}
function lastTool() { return [...(state.session?.turns || [])].reverse().find((t) => t.role === 'tool'); }

export function stopDemo({ quiet = false } = {}) {
  const was = state.demo || tourActive();
  state.demo = false;
  endTour();
  emit('demo');
  if (was && !quiet) toast('Demo stopped');
}
