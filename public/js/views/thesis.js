// Thesis: the conversation on the left, the live thesis panel on the right (Rogo-style).
// The server owns the conversation (src/elicitation.js); this view renders turns and posts replies.
import { $, $$, esc, link, money, fmtTime, fmtDateTime, stanceLabel, phraseChip, saidVerbatim } from '../util.js';
import { icon, brandMark } from '../icons.js';
import { state, onChange, emit, reply, newSession, templateName, filtersInForce, filterItems, removeFilter } from '../api.js';
import { toast } from '../shell.js';

const PHASES = [
  { id: 'goal', label: 'Goal', stages: ['goal'] },
  { id: 'worry', label: 'Worry', stages: ['worry', 'worry_more'] },
  { id: 'models', label: 'Threat models', stages: ['confirm'] },
  { id: 'cruxes', label: 'Cruxes', stages: ['crux'] },
  { id: 'money', label: 'Grants', stages: ['past', 'grant_size', 'budget', 'constraints'] },
  { id: 'summary', label: 'Summary', stages: ['summary'] },
  { id: 'first', label: 'First read', stages: ['first_read', 'results'] },
];
// What each crux choice records, on hover.
const CHIP_TITLE = { same: 'Records that you agree with the standard view on this step', partly: 'Records that you partly differ; you are asked why', differs: 'Records that you differ on this step; you are asked why', reject: 'Records that you reject how the step is framed; you are asked how you would frame it', skip: 'Leaves this step unanswered' };
// Placeholders say what to type; the server's hint examples become the placeholder where they help.
const PLACEHOLDER = { first_read: 'What would you fund today, and how much?', grant_size: 'e.g. $20k to $150k, usually $50k', budget: 'e.g. about $400k this year', summary: 'Type a correction, or choose Looks right', crux: 'Type your answer, or choose above' };

let seen = new Set();        // panel items already shown (for the arrival animation)
let seenFor = null;
let rendered = 0;            // turns rendered in the conversation
let renderedFor = null;

export async function render(host) {
  if (!state.session) await newSession();
  host.innerHTML = `
  <div class="th-head">
    <h1>Thesis</h1>
    <div class="th-steps"><div class="th-steplabel" id="th-steplabel" aria-hidden="true"></div><ol class="stepper th-stepper" id="th-stepper" aria-label="Progress"></ol></div>
    <button class="btn ghost icon" data-new aria-label="New thesis" title="New thesis">${icon('plus')}</button>
  </div>
  <div class="seg th-switch" role="tablist" aria-label="Show">
    <button type="button" role="tab" data-pane="convo" aria-pressed="true" aria-selected="true">Conversation</button>
    <button type="button" role="tab" data-pane="panel" aria-pressed="false" aria-selected="false">Your thesis</button>
  </div>
  <div class="th-grid" data-pane="convo">
    <section class="card th-convo" aria-label="Conversation">
      <div class="th-scroll" id="th-scroll"><div class="th-turns" id="th-turns" aria-live="polite" aria-relevant="additions"></div><div class="th-typing hidden" id="th-typing" aria-hidden="true"><span class="ava">${brandMark}</span><span class="dots"><i></i><i></i><i></i></span></div></div>
      <form class="th-composer" id="th-composer" autocomplete="off">
        <div class="th-chips" id="th-chips"></div>
        <div class="th-inputrow" id="th-inputrow">
          <label class="sr-only" for="th-input">Your reply</label>
          <textarea id="th-input" class="textarea" rows="2" placeholder="Type your answer" aria-keyshortcuts="Enter Shift+Enter"></textarea>
          <button type="submit" class="btn primary" id="th-send">${icon('arrowRight')}<span>Send</span></button>
        </div>
        <div class="th-hint hidden" id="th-hint" role="status"></div>
      </form>
    </section>
    <aside class="th-panel" id="th-panel" aria-label="Your thesis so far" tabindex="0"></aside>
  </div>`;
  // The conversation fills the screen below the header (laptop or phone), so the reply box is visible without scrolling.
  const fitConvo = (e) => {
    const c = $('.th-convo', host);
    if (!host.isConnected || !c) { removeEventListener('resize', fitConvo); ro?.disconnect(); return; }
    if (!c.offsetParent) return; // hidden behind the "Your thesis" tab: keep the last size
    if (e?.type === 'resize' && /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName || '')) return; // an on-screen keyboard is open: keep the size steady while typing
    host.style.setProperty('--th-convo-h', `${Math.max(380, Math.round(innerHeight - (c.getBoundingClientRect().top + scrollY) - 12))}px`);
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitConvo()) : null;
  ['.th-head', '.th-switch'].forEach((sel) => { const el = $(sel, host); if (el) ro?.observe(el); });
  fitConvo(); addEventListener('resize', fitConvo);
  $('[data-new]', host).addEventListener('click', async () => { if (state.demo) (await import('../demo.js')).stopDemo(); seen = new Set(); await newSession(); toast('New thesis started'); requestAnimationFrame(() => $('#th-input')?.focus()); });
  // The first read is irreversible: it needs a second, deliberate click (or Ctrl/Cmd+Enter) to lock.
  let armed = false;
  const disarm = () => { if (!armed) return; armed = false; const b = $('#th-send'); if (b) { b.classList.remove('is-armed'); b.innerHTML = `${icon('lock')}<span>Lock first read</span>`; } $('#th-hint')?.classList.add('hidden'); };
  $('#th-composer', host).addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#th-input').value.trim();
    if (!t) return;
    if (state.session?.stage === 'first_read' && !state.demo && !armed && !e.submitter?.dataset?.confirmed) {
      armed = true;
      const b = $('#th-send');
      b.classList.add('is-armed');
      b.innerHTML = `${icon('lock')}<span>Confirm lock</span>`;
      const h = $('#th-hint'); h.textContent = 'Press again to lock. It cannot be edited.'; h.classList.remove('hidden');
      b.focus();
      return;
    }
    armed = false;
    $('#th-send')?.classList.remove('is-armed');
    // A typed "skip" (or "that's it", "idk", "n/a"...) where a Skip chip is on offer means the chip, not a statement to keep
    // as the funder's words; likewise "looks right" at the summary. Anything longer is sent as typed.
    const chips = ((state.session && lastTool(state.session))?.chips || []).map((c) => c.choice);
    const stage = state.session?.stage;
    const norm = t.toLowerCase().replace(/[’']/g, "'").replace(/[.!]+$/, '').trim();
    if (stage !== 'first_read' && chips.includes('skip') && /^(skip|skip it|skip this|idk|i don't know|dunno|n\/a|na|none|nothing|nothing to add|nothing else|no more|that's it|thats it|nah,? that'?s it|nope,? that'?s it|no constraints|prefer not to say)$/.test(norm)) { send({ choice: 'skip' }); return; }
    if (stage === 'summary' && chips.includes('ok') && /^(looks right|looks good|that's right|thats right|correct|yes|ok|okay|fine|all good|that's it|thats it)$/.test(norm)) { send({ choice: 'ok' }); return; }
    send({ text: t });
  });
  $('#th-input', host).addEventListener('input', disarm);
  $('#th-input', host).addEventListener('input', (e) => saveDraft(e.target.value));
  const grow = () => { const ta = $('#th-input'); if (!ta) return; ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight + 2)}px`; };
  $('#th-input', host).addEventListener('input', grow);
  $('#th-input', host).addEventListener('keydown', (e) => {
    // Enter sends, Shift+Enter is a new line. At the first read, Enter arms the lock and a second press confirms.
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    $('#th-composer').requestSubmit();
  });
  // Phones and narrow windows: the conversation and the thesis panel are two panes with a switch.
  host.querySelectorAll('.th-switch button').forEach((b) => b.addEventListener('click', () => {
    host.querySelector('.th-grid').dataset.pane = b.dataset.pane;
    host.querySelectorAll('.th-switch button').forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.setAttribute('aria-selected', String(on)); });
    if (b.dataset.pane === 'convo') scrollDown();
  }));
  rendered = 0; renderedFor = null;
  // Keep the latest turn in view when the conversation box changes size, unless the funder has scrolled away to read.
  const sc = $('#th-scroll', host);
  ['wheel', 'touchmove'].forEach((ev) => sc.addEventListener(ev, () => { userScrolled = true; }, { passive: true }));
  sc.addEventListener('keydown', (e) => { if (/^(Arrow|Page|Home|End| )/.test(e.key)) userScrolled = true; });
  const keep = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!userScrolled) placeAt(keepAt, true); }) : null;
  keep?.observe(sc);
  keep?.observe($('#th-turns', host));
  draw(true);
  // Remove a filter the tool inferred (the panel's "Remove" buttons). Logged on the server; the funder's words stay as they are.
  host.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unfilter]');
    if (!b) return;
    b.disabled = true;
    try { await removeFilter(b.dataset.unfilter, b.dataset.value || null); toast('Filter removed'); }
    catch (err) { b.disabled = false; toast(err.message || 'Could not remove the filter', { kind: 'error' }); }
  });
  const off = onChange((what) => { if (what === 'session' || what === 'sending' || what === 'decision') draw(what === 'session'); });
  if (!state.demo) {
    const ta = $('#th-input');
    const d = loadDraft();
    if (ta && d && !ta.value && state.session?.stage !== 'results') { ta.value = d; ta.dispatchEvent(new Event('input')); }
    setTimeout(() => $('#th-input')?.focus({ preventScroll: true }), 50);
  }
  return () => { off(); keep?.disconnect(); };
}

// ---------- unsent draft (this browser only; a convenience, never the record) ----------
const draftKey = () => (state.session ? `thesismap.draft.${state.session.id}` : null);
function saveDraft(v) { const k = draftKey(); if (!k) return; try { if (v.trim()) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage unavailable */ } }
function loadDraft() { const k = draftKey(); if (!k) return ''; try { return localStorage.getItem(k) || ''; } catch { return ''; } }

// ---------- sending ----------
export async function send(input) {
  if (!state.session || state.sending) return;
  state.sending = true; emit('sending');
  try { await reply(input); const ta = $('#th-input'); if (ta) { ta.value = ''; ta.style.height = ''; } saveDraft(''); }
  catch (e) { toast(e.message || 'Could not send', { kind: 'error' }); }
  finally { state.sending = false; emit('sending'); if (!state.demo) restoreFocus(); }
}
// After a reply, focus goes back to the reply box; where there is none, to the stage's next control (a threat-model
// choice, or See results once locked). Focus the funder moved outside the conversation (the panel, the sidebar) stays put.
function restoreFocus() {
  const a = document.activeElement;
  const inConvo = !a || a === document.body || !a.isConnected || a.offsetParent === null || !!a.closest('.th-convo');
  if (!inConvo) return;
  if (state.session?.stage === 'results') { $('#th-go')?.focus({ preventScroll: true }); return; }
  const ta = $('#th-input');
  if (ta && ta.offsetParent && !ta.disabled) { ta.focus({ preventScroll: true }); return; }
  const live = [...document.querySelectorAll('#th-turns .turn[data-live="1"]')].at(-1) || [...document.querySelectorAll('#th-turns .turn.tool')].at(-1);
  const target = [...(live?.querySelectorAll('button:not([disabled]), a[href], input, select, textarea, [tabindex="0"]') || [])].find((el) => el.offsetParent !== null && !el.closest("details:not([open])"));
  target?.focus({ preventScroll: true });
}

// ---------- drawing ----------
function lastTool(s) { return [...s.turns].reverse().find((t) => t.role === 'tool'); }

let lastStage = null;
function draw(sessionChanged) {
  const s = state.session;
  if (!s || !$('#th-turns')) return;
  // The moment the first read locks, let the Overview know it should play its arrival.
  if (lastStage && lastStage !== 'results' && s.stage === 'results') { try { sessionStorage.setItem('thesismap.justLocked', s.id); } catch { /* storage unavailable */ } }
  lastStage = s.stage;
  if (renderedFor !== s.id) { rendered = 0; renderedFor = s.id; $('#th-turns').innerHTML = ''; }
  if (seenFor !== s.id) { seen = new Set(); seenFor = s.id; }
  drawStepper(s);
  if (sessionChanged) drawTurns(s);
  drawComposer(s);
  drawPanel(s);
  $('#th-typing').classList.toggle('hidden', !state.sending);
  if (state.sending && !sessionChanged) scrollDown(); // the typing indicator; a reply that adds turns places its own scroll
}

function phaseIndex(stage) { return Math.max(0, PHASES.findIndex((p) => p.stages.includes(stage))); }
function drawStepper(s) {
  const cur = phaseIndex(s.stage);
  const ft = s.funder?.templates || [];
  const ownOnly = ft.some((t) => t.id === 'own-chain') && !ft.some((t) => t.id !== 'own-chain' && ['confirmed', 'partly'].includes(t.status)) && !s.turns.some((t) => t.card?.type === 'crux');
  const done = s.stage === 'results';
  const lbl = $('#th-steplabel');
  if (lbl) lbl.textContent = done ? 'Locked' : `${cur + 1}/${PHASES.length} · ${PHASES[cur].label}`;
  $('#th-stepper').innerHTML = PHASES.map((p, i) => {
    const cls = done || i < cur ? 'done' : i === cur ? 'current' : '';
    const n = cls === 'done' ? icon(i === PHASES.length - 1 ? 'lock' : 'check') : i + 1;
    const crux = p.id === 'cruxes' && cls === 'current' ? [...s.turns].reverse().find((t) => t.card?.type === 'crux')?.card : null;
    // With only the funder's own chain there is no standard argument, so no cruxes were asked: say so rather than tick it silently.
    const noCrux = p.id === 'cruxes' && cls === 'done' && ownOnly;
    return `<li class="${cls}"${i === cur && !done ? ' aria-current="step"' : ''}${noCrux ? ' title="None asked: your own chain has no standard argument to test"' : ''}><span class="n">${n}</span><span>${esc(p.label)}${crux ? ` <span class="faint">${esc(crux.n)}/${esc(crux.of)}</span>` : ''}${noCrux ? ' <span class="faint">none</span>' : ''}</span></li>`;
  }).join('');
}

function drawTurns(s) {
  const box = $('#th-turns');
  const live = lastTool(s);
  // Previously-live interactive turns become static once the conversation moves on.
  $$('.turn[data-live="1"]', box).forEach((el) => { const t = s.turns[Number(el.dataset.i)]; if (t !== live || s.turns.at(-1) !== live) el.outerHTML = turnHtml(t, Number(el.dataset.i), false); });
  let html = '';
  for (let i = rendered; i < s.turns.length; i++) html += turnHtml(s.turns[i], i, s.turns[i] === live && i === s.turns.length - 1, rendered > 0);
  if (html) box.insertAdjacentHTML('beforeend', html);
  const first = rendered === 0;
  const added = s.turns.length - rendered;
  rendered = s.turns.length;
  wireLive(s);
  if (first || added <= 0) { scrollDown(first); keepAt = 'bottom'; return; }
  // A new tool turn: bring its top into view, so a long crux or pushback card is read from the start, not cut off.
  const tools = $$('.turn.tool', box);
  const last = tools[tools.length - 1];
  const sc = $('#th-scroll');
  if (!last || !sc) { scrollDown(); return; }
  keepAt = last;
  requestAnimationFrame(() => placeAt(last));
}
// Where the conversation should rest: the bottom, or the top of the newest tool turn (so a long card reads from its
// start). The view re-applies it when the box changes size (fonts, the composer's chips, the window), so the latest
// turn stays in view after every re-render.
let keepAt = 'bottom';
let userScrolled = false;
function placeAt(el, instant = false) {
  const sc = $('#th-scroll');
  if (!sc) return;
  userScrolled = false;
  if (instant) sc.style.scrollBehavior = 'auto';
  const bottom = sc.scrollHeight - sc.clientHeight;
  sc.scrollTop = el && el !== 'bottom' && el.isConnected ? Math.max(0, Math.min(bottom, el.offsetTop - 16)) : sc.scrollHeight;
  if (instant) requestAnimationFrame(() => { sc.style.scrollBehavior = ''; });
}
function scrollDown(instant = false) { keepAt = 'bottom'; requestAnimationFrame(() => placeAt('bottom', instant)); }

function turnHtml(t, i, live, animate = false) {
  const anim = animate ? ' arrive' : '';
  if (t.role === 'funder') {
    const skipped = t.text === '(skipped)';
    return `<div class="turn funder${anim}" data-i="${i}"><div class="bubble" data-content>${skipped ? '<span class="muted">Skipped</span>' : `<span class="words">${esc(t.text)}</span>`}</div><div class="turn-meta"><span class="sr-only">You, </span>${fmtTime(t.at)}</div></div>`;
  }
  let body = '';
  const c = t.card;
  // The crux card names the step itself, and the confirm card asks its own one-line question, so their lead-ins go.
  if (t.departure && t.sub === 'challenge') body = pushbackHtml(t);
  else if (c?.type === 'crux') body = '';
  else if (c?.type === 'template_confirm') body = '<p class="tool-text">Which of these fit your account?</p>';
  else body = `<p class="tool-text">${esc(t.text)}</p>`;
  if (c?.type === 'crux') body += cruxHtml(c, t, live);
  if (c?.type === 'template_confirm') body += confirmHtml(c, live);
  if (c?.type === 'summary') body += `<div class="th-card summary-card">${summaryHtml(state.session)}</div>`;
  if (t.stage === 'first_read' && !t.card) body += firstReadPrompt(live);
  if (t.stage === 'results') body += lockedHtml(state.session);
  return `<div class="turn tool${anim}" data-i="${i}" data-live="${live ? 1 : 0}"><span class="ava">${brandMark}</span><div class="tool-body">${body}</div></div>`;
}

// The standard view, who argues it (linked) and the crux question. The view and question are library text quoted
// from sources (content, not interface). Once answered, the card folds to its step name; the detail is one click away.
function cruxHtml(c, t, live = true) {
  const src = c.source;
  const where = `<span class="faint">${esc(c.template_name)} ›</span> ${esc(c.step_label)}`;
  const body = `<div class="crux-lbl">Standard view</div>
    <p class="crux-view" data-content>${esc(c.standard_view)}</p>
    <div class="crux-src" title="Who argues this">${icon('book')}<span><span class="sr-only">Who argues this: </span>${src ? `<span data-content>${link(src.url, String(src.title || '').replace(/^New report:\s*/i, ''))}</span>${src.author ? ` <span class="muted">· ${esc(src.author)}</span>` : ''}` : '<span class="muted">ThesisMap library</span>'}</span></div>
    <div class="crux-q"><div class="crux-lbl">Crux</div><p data-content>${esc(c.question)}</p></div>`;
  if (!live) return `<details class="th-card crux-card is-past"><summary class="crux-where">${where}</summary>${body}</details>`;
  return `<div class="th-card crux-card">
    <div class="crux-where">${where}</div>
    ${body}
  </div>${t.followup ? `<p class="tool-text follow">${esc(t.followup)}</p>` : ''}`;
}

function pushbackHtml(t) {
  const d = t.departure;
  const tail = t.text.match(/(What is your reasoning|How would you frame)[^]*$/)?.[0] || 'What is your reasoning, and what would change your mind about this step?';
  const stance = t.ref ? state.session?.funder?.templates?.find((x) => x.id === t.ref.template)?.steps?.[t.ref.step] : null;
  const opener = /^Noted that you reject/.test(t.text) ? t.text.replace(/\s*How would you frame[^]*$/, '') : stance === 'partly' ? 'That partly differs from the standard argument.' : 'That differs from the standard argument.';
  return `<p class="tool-text">${esc(opener)}</p>
  <div class="th-card pushback-card">
    <div class="crux-top"><span class="pb-label">${icon('flag')}Pushback</span>${d.source ? '' : '<span class="faint xs">No source yet</span>'}</div>
    <blockquote class="pb-view">${esc(d.view)}</blockquote>
    ${d.implication ? `<p class="pb-impl"><span class="muted">If you're right:</span> ${esc(d.implication)}</p>` : ''}
    ${d.source ? `<div class="crux-src" title="Who argues this">${icon('book')}<span><span class="sr-only">Who argues this: </span>${link(d.source, d.source_title || (() => { try { return new URL(d.source).hostname.replace(/^www\./, ''); } catch { return d.source; } })())}${d.source_author ? ` <span class="muted">· ${esc(d.source_author)}</span>` : ''}</span></div>` : ''}
  </div>
  <p class="tool-text follow">${esc(tail)}</p>`;
}

function confirmHtml(c, live) {
  const best = Math.max(0, ...c.options.map((o) => o.score || 0));
  // When nothing matches well, say so: the library covers loss of control only, and a weak match should not pass for a fit.
  const weak = best < 0.4 ? `<div class="callout warn th-weak" title="The library covers loss-of-control threat models: ${esc((state.library?.templates || []).map((t) => t.name).join(', '))}">${icon('warn')}<div><b>Weak match${best > 0 ? ` (${Math.round(best * 100)}%)` : ''}.</b> If none fits, use your own chain.</div></div>` : '';
  // Threat models with no overlap at all with the funder's words are folded away (still markable), so a thesis outside
  // the library does not face a wall of "0% match" cards.
  const none = (o) => !(o.score > 0) && !(o.phrases || []).length;
  const shown = c.options.filter((o) => !none(o));
  // Library threat models the tool did not offer are still there to mark: the matching can miss what the funder means.
  const offered = new Set(c.options.map((o) => o.id));
  const notOffered = (state.library?.templates || []).filter((t) => !offered.has(t.id)).map((t) => ({ id: t.id, name: t.name, one_line: t.one_line || '', score: 0, phrases: [] }));
  const folded = [...c.options.filter(none), ...notOffered];
  const saidAll = (state.session?.statements || []).map((x) => x.text).join(' \n ');
  // Name, match and Fits/Partly/No on one row; the one-line description sits behind the name (a disclosure).
  const optHtml = (o) => `<div class="tm-opt" data-id="${esc(o.id)}">
      <div class="tm-row">
        ${o.one_line ? `<details class="tm-desc"><summary><span class="tm-name">${esc(o.name)}</span></summary><p class="tm-line">${esc(o.one_line)}</p></details>` : `<span class="tm-name">${esc(o.name)}</span>`}
        <span class="tm-score" title="How closely your words match this threat model">${Math.round(o.score * 100)}% match</span>
        ${live ? `<div class="seg" role="group" aria-label="Does ${esc(o.name)} fit?">${['fits', 'partly', 'no'].map((v) => `<button type="button" data-v="${v}" aria-pressed="${state.statuses[o.id] === v}">${{ fits: 'Fits', partly: 'Partly', no: 'No' }[v]}</button>`).join('')}</div>` : ''}
      </div>
      ${o.phrases.length ? `<div class="tm-words" title="${o.phrases.every((p) => saidVerbatim(p, saidAll)) ? 'Your words this match rests on' : 'What the match rests on'}">${o.phrases.map((p) => phraseChip(p, saidAll)).join(' ')}</div>` : ''}
      ${o.why ? `<p class="tm-why"><span class="muted">Claude:</span> ${esc(o.why)}</p>` : ''}
    </div>`;
  const ownFirst = best < 0.4;
  return `${weak}<div class="th-card confirm-card">
    <div class="inference-label">${icon('sparkle')}Tool inference</div>
    ${shown.map(optHtml).join('')}
    ${folded.length ? `<details class="disclose tm-folded"${live && Object.keys(state.statuses || {}).some((id) => folded.some((o) => o.id === id)) ? ' open' : ''}><summary>${folded.length} more in the library</summary>${folded.map(optHtml).join('')}</details>` : ''}
    ${live ? `<div class="confirm-actions">${ownFirst
      ? `<button type="button" class="btn primary" id="confirm-own">Use my own chain</button><button type="button" class="btn" id="confirm-go" title="Unmarked threat models are left out of the ranking">${icon('check')}Continue</button>`
      : `<button type="button" class="btn primary" id="confirm-go" title="Unmarked threat models are left out of the ranking">${icon('arrowRight')}Continue</button><button type="button" class="btn" id="confirm-own" title="None fit: your own sentences become the steps">Use my own chain</button>`}</div>` : ''}
  </div>`;
}

function firstReadPrompt(live) {
  return `<div class="th-card firstread-card${live ? ' is-live' : ''}">
    <span class="fr-ic">${icon('lock')}</span><span class="fr-title">Locked once sent</span>
  </div>`;
}

function lockedHtml(s) {
  const fr = s?.first_read;
  if (!fr) return '';
  return `<div class="th-card locked-card">
    <div class="lk-head"><span class="lk-ic">${icon('lock')}</span><div><div class="lk-title">Locked</div><div class="muted xs" title="Recorded before any recommendation was shown">${esc(fmtDateTime(fr.at))}</div></div></div>
    <div class="quote words">${esc(fr.text)}</div>
  </div>`;
}

function wireLive(s) {
  $$('.tm-opt').forEach((el) => $$('.seg button', el).forEach((b) => b.addEventListener('click', () => {
    state.statuses[el.dataset.id] = b.dataset.v;
    $$('.seg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  })));
  $('#confirm-go')?.addEventListener('click', () => send({ statuses: state.statuses }));
  $('#confirm-own')?.addEventListener('click', () => send({ choice: 'own_chain', statuses: state.statuses }));
}

function drawComposer(s) {
  const lt = lastTool(s);
  const stage = s.stage;
  const chips = $('#th-chips');
  const showText = !['confirm', 'results'].includes(stage);
  $('#th-inputrow').classList.toggle('hidden', !showText);
  // At the summary, "Looks right" is the way on, so it carries the primary style and Send steps back to secondary.
  const okPrimary = stage === 'summary';
  if (stage !== 'results') chips.innerHTML = (lt?.chips || []).map((c) => `<button type="button" class="chip-btn${okPrimary && c.choice === 'ok' ? ' is-primary' : ''}" data-choice="${esc(c.choice)}"${CHIP_TITLE[c.choice] && stage === 'crux' ? ` title="${esc(CHIP_TITLE[c.choice])}"` : ''}>${okPrimary && c.choice === 'ok' ? icon('check') : ''}${esc(c.label)}</button>`).join('');
  $$('[data-choice]', chips).forEach((b) => b.addEventListener('click', () => send({ choice: b.dataset.choice, text: $('#th-input').value.trim() })));
  const fr = stage === 'first_read';
  const comp = $('#th-composer');
  comp.classList.toggle('is-firstread', fr);
  comp.classList.toggle('is-done', stage === 'results');
  const sendBtn = $('#th-send');
  if (!sendBtn.classList.contains('is-armed')) sendBtn.innerHTML = `${icon(fr ? 'lock' : 'arrowRight')}<span>${fr ? 'Lock first read' : 'Send'}</span>`;
  sendBtn.classList.toggle('primary', !okPrimary);
  $('#th-input').placeholder = PLACEHOLDER[stage] || 'Type your answer';
  if (!sendBtn.classList.contains('is-armed')) $('#th-hint').classList.add('hidden');
  const busy = !!state.sending;
  sendBtn.disabled = busy; $$('button', chips).forEach((b) => { b.disabled = busy; });
  if (stage === 'results' && !$('#th-go', chips)) { chips.innerHTML = `<div class="done-row"><span class="lk-ic sm">${icon('lock')}</span><span>First read locked</span><a class="btn primary done-go" id="th-go" href="#/overview">${icon('arrowRight')}See results</a></div>`; }
}

// ---------- the live thesis panel ----------
function item(key, html, cls = '') {
  const isNew = !seen.has(key);
  seen.add(key);
  return `<div class="tp-item ${cls}${isNew && seen.size > 1 ? ' arrive' : ''}" data-key="${esc(key)}">${html}</div>`;
}
function statementsOf(s, kind) { return s.statements.filter((x) => x.kind === kind); }
// The statement a money figure was last read from (a correction, once there is one), using the money inferences' basis.
function moneyFrom(s, re) { const inf = (s.inferences || []).filter((x) => x.kind === 'money' && re.test(x.text || '')).at(-1); const id = inf?.basis?.[0]; return id ? s.statements.find((x) => x.id === id) : null; }
function wordsItem(st) { return item(`st:${st.id}`, `<div class="quote words">${esc(st.text)}</div><div class="tp-meta">${esc(fmtTime(st.at))}</div>`); }
// An empty dashed slot: the section fills in as the funder answers. The note is for screen readers and hover only.
const pending = (text) => `<div class="tp-pending" title="${esc(text)}">Not yet<span class="sr-only">: ${esc(text)}</span></div>`;
// Filters the tool inferred from the funder's words, each removable by the funder (logged, words untouched).
function filterListHtml(s, lead) {
  return `<div class="cx-inf tp-filters"><span class="inference-label">${icon('sparkle')}Tool inference</span> ${esc(lead)}<ul>${filterItems(s).map((f) => `<li><span>${esc(f.label)}</span><button type="button" class="btn ghost sm icon tp-unfilter" data-unfilter="${esc(f.kind)}" data-value="${esc(f.value ?? '')}" aria-label="Remove filter: ${esc(f.label)}" title="Remove filter">${icon('x')}</button></li>`).join('')}</ul></div>`;
}

function drawPanel(s) {
  const lib = state.library;
  const goals = statementsOf(s, 'goal');
  const worries = statementsOf(s, 'worry');
  const pasts = statementsOf(s, 'past_grants');
  const corrections = statementsOf(s, 'correction');
  const stageIdx = phaseIndex(s.stage);

  // threat models: before confirmation show the matches (inference); after, the funder's marked status
  const confirmed = s.funder.templates || [];
  const STATUS = { confirmed: 'Fits', partly: 'Partly', rejected: 'No', own: 'Own chain', inferred_unconfirmed: 'Not marked' };
  let tm = '';
  if (confirmed.length) {
    tm = confirmed.map((ft) => item(`tm:${ft.id}:${ft.status}`, `<div class="tm-mini${ft.status === 'rejected' ? ' is-rejected' : ''}"><span class="tm-name">${esc(templateName(ft.id))}</span><span class="badge outline">${esc(STATUS[ft.status] || ft.status)}</span></div>`)).join('');
  } else if (s.matches?.length && stageIdx >= 2) {
    tm = s.matches.slice(0, 4).map((m) => item(`m:${m.template}`, `<div class="tm-mini"><span class="tm-name">${esc(m.name || templateName(m.template))}</span><span class="tm-pct">${Math.round(m.score * 100)}%</span></div><div class="mbar"><span style="width:${Math.round(m.score * 100)}%"></span></div>`)).join('');
    // Say how the matches were made: keyword rules, or Claude's reading checked against the keywords.
    const how = s.matches.some((m) => /llm/.test(m.method || '')) ? 'Claude, checked by keywords' : 'Keyword match';
    tm += `<div class="tp-how faint xs">${esc(how)}</div>`;
  }

  // cruxes: every step the funder took a position on, with their words and reasoning
  const cruxes = statementsOf(s, 'crux').map((st) => {
    const t = lib?.templateById?.[st.ref?.template];
    const step = t?.steps?.find((x) => x.id === st.ref?.step);
    const stance = s.funder.templates.find((x) => x.id === st.ref?.template)?.steps?.[st.ref?.step];
    const reason = s.statements.find((x) => x.kind === 'crux_reason' && x.ref?.template === st.ref?.template && x.ref?.step === st.ref?.step);
    const inf = s.inferences.find((x) => x.kind === 'reasoning_check' && x.template === st.ref?.template && x.step === st.ref?.step);
    const how = { choice: 'your choice', llm: 'read by Claude', keywords: 'read by keywords' }[[...s.inferences].reverse().find((x) => x.kind === 'crux_stance' && x.template === st.ref?.template && x.step === st.ref?.step)?.method] || '';
    return item(`cx:${st.id}:${reason?.id || ''}`, `<div class="cx-head"><span class="cx-step">${esc(step?.label || st.ref?.step || '')}</span>${stance ? `<span class="th-stance th-stance-${esc(stance)}">${esc(stanceLabel(stance))}</span>` : ''}</div>
      <div class="cx-tmpl faint xs">${esc(t?.name || '')}${how ? ` · ${esc(how)}` : ''}</div>
      <div class="quote words">${esc(st.text)}</div>
      ${reason ? `<div class="quote words cx-reason">${esc(reason.text)}</div>` : ''}
      ${inf ? `<div class="cx-inf" title="${esc(inf.explained === false ? 'The tool found no reason or evidence in your words for this departure yet' : inf.explained ? 'The tool reads your words above as a reason for departing from the standard argument' : inf.text)}"><span class="inference-label">${icon('sparkle')}Tool inference</span> ${esc(inf.explained === false ? 'No reason given yet' : inf.explained ? 'Reason given' : inf.text)}</div>` : ''}`);
  }).join('');

  // money and constraints
  const m = s.funder.money || {};
  const c = s.funder.constraints || {};
  const gs = statementsOf(s, 'grant_size')[0];
  const bd = statementsOf(s, 'budget')[0];
  const cs = statementsOf(s, 'constraints')[0];
  let money_ = '';
  // The listings are in US dollars and amounts are compared as numbers; say so when the funder wrote another currency.
  const fx = [gs, bd].filter(Boolean).map((x) => x.text).join(' ').match(/[£€]|\b(gbp|eur|pounds?|euros?)\b/i);
  if (gs) money_ += item(`gs:${gs.id}:${m.typical_grant?.best}:${m.typical_grant?.low}:${m.typical_grant?.high}`, `<div class="mo-row"><span class="mo-k">Per grant</span><span class="mo-v">${money(m.typical_grant?.best)}</span></div><div class="mo-sub muted xs">${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)} · <span class="quote-inline">${esc((moneyFrom(s, /typical grant/i) || gs).text)}</span></div>`);
  if (bd) money_ += item(`bd:${bd.id}:${m.total_budget}`, `<div class="mo-row"><span class="mo-k">Budget</span><span class="mo-v">${money(m.total_budget)}</span></div><div class="mo-sub muted xs"><span class="quote-inline">${esc((moneyFrom(s, /budget/i) || bd).text)}</span></div>`);
  if (fx && (gs || bd)) money_ += `<div class="cx-inf mo-fx"><span class="inference-label">${icon('info')}Tool inference</span> Read as US dollars, not converted from ${/£|gbp|pound/i.test(fx[0]) ? 'pounds' : 'euros'}</div>`;
  if (!cs && filterItems(s).length) money_ += item(`cs:none:${filtersInForce(s).join('|')}`, `<div class="mo-row"><span class="mo-k">Constraints</span></div>${filterListHtml(s, 'Filters, from your corrections')}`);
  if (cs) money_ += item(`cs:${cs.id}:${filtersInForce(s).join('|')}`, `<div class="mo-row"><span class="mo-k">Constraints</span></div><div class="quote words">${esc(cs.text)}</div>${filterItems(s).length ? filterListHtml(s, 'Filters') : ''}${(c.not_applied || []).length ? `<div class="mo-sub muted xs" title="To leave out a kind of work, use the Kind of work filter in the Pipeline">Not applied: ${c.not_applied.map((x) => `<span class="quote-inline">${esc(x)}</span>`).join(' ')}</div>` : ''}`);

  const fr = s.first_read;
  const frHtml = fr ? item('fr', `<div class="fr-locked"><span class="lk-ic sm">${icon('lock')}</span><span><b>Locked</b> <span class="muted xs">${esc(fmtDateTime(fr.at))}</span></span></div><div class="quote words">${esc(fr.text)}</div>`, 'is-locked') : pending('Asked last, before any recommendation. Locked once recorded.');

  const sec = (id, title, ic, body, note = '') => `<section class="tp-sec" data-sec="${id}"><div class="tp-sec-head">${icon(ic)}<h3>${esc(title)}</h3>${note}</div>${body}</section>`;
  $('#th-panel').innerHTML = `
    <div class="tp-head"><h2 class="tp-title">Your thesis</h2>${s.persona ? '<span class="badge outline" title="A fictional funder">Demo</span>' : ''}</div>
    ${sec('change', 'Goal', 'target', goals.map(wordsItem).join('') || pending('What you want to change, word for word'))}
    ${sec('wrong', 'Worry', 'warn', worries.map(wordsItem).join('') || pending('How you think it goes wrong'))}
    ${sec('models', 'Threat models', 'layers', tm || pending('Matched from your words'), `<span class="inference-label sec-inf">${icon('sparkle')}Tool inference</span>`)}
    ${sec('cruxes', 'Cruxes', 'scale', cruxes || ((s.funder?.templates || []).some((t) => t.id === 'own-chain') && !(s.funder?.templates || []).some((t) => t.id !== 'own-chain' && ['confirmed', 'partly'].includes(t.status)) && phaseIndex(s.stage) > 3 ? '<div class="tp-none faint xs" title="Your own chain has no standard argument to test your steps against">None asked</div>' : pending('Where you agree or differ with the standard argument')))}
    ${sec('record', 'Past grants', 'book', pasts.map(wordsItem).join('') || pending('One grant you would be glad of, one you would regret'))}
    ${sec('money', 'Money', 'portfolio', money_ || pending('Typical grant, budget and anything you will not fund'))}
    ${corrections.length ? sec('corr', 'Corrections', 'thesis', corrections.map(wordsItem).join('')) : ''}
    ${sec('first', 'First read', 'lock', frHtml)}`;
  // Bring the newest arrival into view inside the panel, so the panel visibly fills in as the funder answers.
  const panel = $('#th-panel');
  const fresh = [...panel.querySelectorAll('.tp-item.arrive')].pop();
  if (fresh && panel.scrollHeight > panel.clientHeight) {
    const head = panel.querySelector('.tp-head')?.offsetHeight || 0;
    // Scroll to the section the new item belongs to, so its heading shows; if the item is far down a long section, to the item.
    const sec = fresh.closest('.tp-sec');
    const secTop = sec ? sec.offsetTop - head : fresh.offsetTop - head;
    // Keep the heading in view while the whole new item still fits below it; otherwise show the whole item, ending just above the bottom.
    const itemBottom = fresh.offsetTop + fresh.offsetHeight;
    const fits = itemBottom - (secTop + head) <= panel.clientHeight - head - 16;
    const top = fits ? secTop : Math.min(fresh.offsetTop - head - 12, itemBottom - panel.clientHeight + 24);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  }
}

function summaryHtml(s) {
  const q = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<div class="quote words">${esc(x.text)}</div>`).join('');
  const m = s.funder.money || {};
  const c = s.funder.constraints || {};
  const STATUS = { confirmed: 'fits', partly: 'partly', rejected: 'no', own: 'own chain', inferred_unconfirmed: 'not marked' };
  // Money is easy to misread from free text, so the figures read are shown first, with the words they were read from.
  const gsSt = moneyFrom(s, /typical grant/i) || s.statements.filter((x) => x.kind === 'grant_size').at(-1);
  const bdSt = moneyFrom(s, /budget/i) || s.statements.filter((x) => x.kind === 'budget').at(-1);
  // Each figure on its own line with the words it was read from, so a quote's own full stop never runs into the sentence.
  const tg = m.typical_grant || {};
  // The figures read from free text, each with the words it came from, so a misread is caught here.
  const moneyCheck = (tg.best || m.total_budget) ? `<div class="sum-money" role="note" title="If a figure is wrong, type the right one, e.g. “typical grant 30k”"><div class="sum-money-h">${icon('info')}<b>Check figures</b></div>
    <dl class="sum-money-list">
      <div><dt>Per grant</dt><dd>${tg.best ? `<b>${money(tg.best)}</b>${tg.low != null && tg.high != null ? ` <span class="muted">${money(tg.low)} to ${money(tg.high)}</span>` : ''}${gsSt ? ` <span class="quote-inline">${esc(gsSt.text)}</span>` : ''}` : '<span class="muted">not given</span>'}</dd></div>
      <div><dt>Budget</dt><dd>${m.total_budget ? `<b>${money(m.total_budget)}</b>${bdSt ? ` <span class="quote-inline">${esc(bdSt.text)}</span>` : ''}` : '<span class="muted">not given</span>'}</dd></div>
    </dl></div>` : '';
  return `${moneyCheck}<div class="sum-grid">
    <div><div class="overline">Goal</div>${q('goal')}</div>
    <div><div class="overline">Worry</div>${q('worry')}</div>
  </div>
  <div class="inference sum-inf"><div class="inference-label">${icon('sparkle')}Tool inference</div><ul>
    ${s.funder.templates.map((t) => `<li><b>${esc(templateName(t.id))}</b>: ${esc(STATUS[t.status] || t.status)}${Object.keys(t.steps).length ? ` · ${Object.keys(t.steps).length} step${Object.keys(t.steps).length > 1 ? 's' : ''}` : ''}</li>`).join('')}
    ${moneyCheck ? '' : `<li>Per grant ${money(m.typical_grant?.best)}; budget ${money(m.total_budget)}</li>`}
    <li>Filters: ${esc(filtersInForce(s).join('; ') || 'none')}</li>
  </ul></div>`;
}

