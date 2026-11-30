// Thesis: the conversation on the left, the live thesis panel on the right (Rogo-style).
// The server owns the conversation (src/elicitation.js); this view renders turns and posts replies.
import { $, $$, esc, link, money, fmtTime, fmtDateTime, stanceLabel, phraseChip, saidVerbatim } from '../util.js';
import { icon, brandMark } from '../icons.js';
import { state, onChange, emit, reply, newSession, templateName, filtersInForce, filterItems, removeFilter } from '../api.js';
import { toast } from '../shell.js';

const PHASES = [
  { id: 'goal', label: 'Goal', stages: ['goal'] },
  { id: 'worry', label: 'How it goes wrong', stages: ['worry', 'worry_more'] },
  { id: 'models', label: 'Threat models', stages: ['confirm'] },
  { id: 'cruxes', label: 'Cruxes', stages: ['crux'] },
  { id: 'money', label: 'Record and money', stages: ['past', 'grant_size', 'budget', 'constraints'] },
  { id: 'summary', label: 'Summary', stages: ['summary'] },
  { id: 'first', label: 'First read', stages: ['first_read', 'results'] },
];
const KIND = { goal: 'What you want to change', worry: 'How it goes wrong', crux: 'On a step', crux_reason: 'Your reasoning', past_grants: 'Glad and regretted grants', grant_size: 'Grant size', budget: 'Budget', constraints: 'Constraints', correction: 'Your correction', first_read: 'First read' };

let seen = new Set();        // panel items already shown (for the arrival animation)
let seenFor = null;
let rendered = 0;            // turns rendered in the conversation
let renderedFor = null;

export async function render(host) {
  if (!state.session) await newSession();
  host.innerHTML = `
  <div class="th-head">
    <div class="titles"><h1>Thesis</h1><p class="desc">A short conversation about what you want to change, how you think AI goes wrong and what you give. Your words are kept verbatim in the thesis panel; anything the tool infers is labelled.</p></div>
    <div class="actions"><button class="btn" data-new>${icon('plus')}New thesis</button></div>
  </div>
  <div class="th-steps"><div class="th-steplabel" id="th-steplabel" aria-hidden="true"></div><ol class="stepper th-stepper" id="th-stepper" aria-label="Progress"></ol></div>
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
          <textarea id="th-input" class="textarea" rows="2" placeholder="Answer in your own words…"></textarea>
          <button type="submit" class="btn primary" id="th-send">${icon('arrowRight')}<span>Send</span></button>
        </div>
        <div class="th-hint" id="th-hint"></div>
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
  ['.th-head', '.th-steps', '.th-switch'].forEach((sel) => { const el = $(sel, host); if (el) ro?.observe(el); });
  fitConvo(); addEventListener('resize', fitConvo);
  $('[data-new]', host).addEventListener('click', async () => { if (state.demo) (await import('../demo.js')).stopDemo(); seen = new Set(); await newSession(); toast('New thesis started'); requestAnimationFrame(() => $('#th-input')?.focus()); });
  // The first read is irreversible: it needs a second, deliberate click (or Ctrl/Cmd+Enter) to lock.
  let armed = false;
  const disarm = () => { if (!armed) return; armed = false; const b = $('#th-send'); if (b) { b.classList.remove('is-armed'); b.innerHTML = `${icon('lock')}<span>Record and lock</span>`; } };
  $('#th-composer', host).addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#th-input').value.trim();
    if (!t) return;
    if (state.session?.stage === 'first_read' && !state.demo && !armed && !e.submitter?.dataset?.confirmed) {
      armed = true;
      const b = $('#th-send');
      b.classList.add('is-armed');
      b.innerHTML = `${icon('lock')}<span>Confirm: lock it</span>`;
      $('#th-hint').textContent = 'Press again to record and lock your first read. It cannot be edited afterwards.';
      b.focus();
      return;
    }
    armed = false;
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
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    // At the first read, a bare Enter is a new line; Ctrl/Cmd+Enter submits (and still asks to confirm).
    if (state.session?.stage === 'first_read' && !(e.ctrlKey || e.metaKey)) return;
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
  draw(true);
  // Remove a filter the tool inferred (the panel's "Remove" buttons). Logged on the server; the funder's words stay as they are.
  host.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unfilter]');
    if (!b) return;
    const label = b.closest('li')?.querySelector('span')?.textContent || 'filter';
    b.disabled = true;
    try { await removeFilter(b.dataset.unfilter, b.dataset.value || null); toast(`Filter removed: ${label}. Rankings will update.`); }
    catch (err) { b.disabled = false; toast(err.message || 'Could not remove the filter', { kind: 'error' }); }
  });
  const off = onChange((what) => { if (what === 'session' || what === 'sending' || what === 'decision') draw(what === 'session'); });
  if (!state.demo) {
    const ta = $('#th-input');
    const d = loadDraft();
    if (ta && d && !ta.value && state.session?.stage !== 'results') { ta.value = d; ta.dispatchEvent(new Event('input')); }
    setTimeout(() => $('#th-input')?.focus({ preventScroll: true }), 50);
  }
  return () => off();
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
// After a reply, keep keyboard focus in the conversation: the text box if there is one, else the first control
// of the new card (the threat-model step has no text box). Leaves focus alone if it is still somewhere sensible.
function restoreFocus() {
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected && a.offsetParent !== null) return;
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
  if (lbl) lbl.textContent = done ? 'All 7 steps done · first read locked' : `Step ${cur + 1} of ${PHASES.length} · ${PHASES[cur].label}`;
  $('#th-stepper').innerHTML = PHASES.map((p, i) => {
    const cls = done || i < cur ? 'done' : i === cur ? 'current' : '';
    const n = cls === 'done' ? icon(i === PHASES.length - 1 ? 'lock' : 'check') : i + 1;
    const crux = p.id === 'cruxes' && cls === 'current' ? [...s.turns].reverse().find((t) => t.card?.type === 'crux')?.card : null;
    // With only the funder's own chain there is no standard argument, so no cruxes were asked: say so rather than tick it silently.
    const noCrux = p.id === 'cruxes' && cls === 'done' && ownOnly;
    return `<li class="${cls}"${i === cur && !done ? ' aria-current="step"' : ''}${noCrux ? ' title="Your own chain has no standard argument to test, so no cruxes were asked"' : ''}><span class="n">${n}</span><span>${esc(p.label)}${crux ? ` <span class="faint">${esc(crux.n)} of ${esc(crux.of)}</span>` : ''}${noCrux ? ' <span class="faint">none asked</span>' : ''}</span></li>`;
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
  if (first || added <= 0) { scrollDown(first); return; }
  // A new tool turn: bring its top into view, so a long crux or pushback card is read from the start, not cut off.
  const tools = $$('.turn.tool', box);
  const last = tools[tools.length - 1];
  const sc = $('#th-scroll');
  if (!last || !sc) { scrollDown(); return; }
  requestAnimationFrame(() => {
    const top = last.offsetTop - 16;
    const bottom = sc.scrollHeight - sc.clientHeight;
    sc.scrollTop = Math.max(0, Math.min(bottom, top));
  });
}
function scrollDown(instant = false) {
  const sc = $('#th-scroll');
  if (!sc) return;
  requestAnimationFrame(() => { if (instant) sc.style.scrollBehavior = 'auto'; sc.scrollTop = sc.scrollHeight; if (instant) requestAnimationFrame(() => { sc.style.scrollBehavior = ''; }); });
}

function turnHtml(t, i, live, animate = false) {
  const anim = animate ? ' arrive' : '';
  if (t.role === 'funder') {
    const skipped = t.text === '(skipped)';
    return `<div class="turn funder${anim}" data-i="${i}"><div class="bubble">${skipped ? '<span class="muted">Skipped</span>' : `<span class="words">${esc(t.text)}</span>`}</div><div class="turn-meta">You · ${fmtTime(t.at)}</div></div>`;
  }
  let body = '';
  const c = t.card;
  if (t.departure && t.sub === 'challenge') body = pushbackHtml(t);
  else body = `<p class="tool-text">${esc(t.text)}</p>`;
  if (c?.type === 'crux') body += cruxHtml(c, t);
  if (c?.type === 'template_confirm') body += confirmHtml(c, live);
  if (c?.type === 'summary') body += `<div class="th-card summary-card">${summaryHtml(state.session)}</div>`;
  if (t.stage === 'first_read' && !t.card) body += firstReadPrompt(live);
  if (t.stage === 'results') body += lockedHtml(state.session);
  if (t.hint && t.stage !== 'first_read') body += `<p class="tool-hint">${esc(t.hint)}</p>`;
  return `<div class="turn tool${anim}" data-i="${i}" data-live="${live ? 1 : 0}"><span class="ava">${brandMark}</span><div class="tool-body">${body}</div></div>`;
}

function cruxHtml(c, t) {
  const src = c.source;
  return `<div class="th-card crux-card">
    <div class="crux-top"><span class="overline">Standard argument</span><span class="faint xs">Crux ${esc(c.n)} of ${esc(c.of)}</span></div>
    <div class="crux-where">${esc(c.template_name)} <span class="faint">›</span> ${esc(c.step_label)}</div>
    <p class="crux-view">${esc(c.standard_view)}</p>
    <div class="crux-src">${icon('book')}<span><span class="muted">Who argues this:</span> ${src ? `${link(src.url, String(src.title || '').replace(/^New report:\s*/i, ''))}${src.author ? ` <span class="muted">· ${esc(src.author)}</span>` : ''}` : '<span class="muted">ThesisMap library</span>'}</span></div>
    <div class="crux-q"><span class="overline">The crux</span><p>${esc(c.question)}</p></div>
  </div>${t.followup ? `<p class="tool-text follow">${esc(t.followup)}</p>` : ''}`;
}

function pushbackHtml(t) {
  const d = t.departure;
  const tail = t.text.match(/(What is your reasoning|How would you frame)[^]*$/)?.[0] || 'What is your reasoning, and what would change your mind about this step?';
  const stance = t.ref ? state.session?.funder?.templates?.find((x) => x.id === t.ref.template)?.steps?.[t.ref.step] : null;
  const opener = /^Noted that you reject/.test(t.text) ? t.text.replace(/\s*How would you frame[^]*$/, '') : stance === 'partly' ? 'That partly differs from the standard argument.' : 'That differs from the standard argument.';
  return `<p class="tool-text">${esc(opener)}</p>
  <div class="th-card pushback-card">
    <div class="crux-top"><span class="pb-label">${icon('flag')}Pushback</span><span class="faint xs">${d.source ? 'A published view that departs here' : 'A view that departs here (no source in the library yet)'}</span></div>
    <blockquote class="pb-view">${esc(d.view)}</blockquote>
    ${d.implication ? `<p class="pb-impl"><span class="muted">If that is close to yours, it would mean:</span> ${esc(d.implication)}</p>` : ''}
    ${d.source ? `<div class="crux-src">${icon('book')}<span><span class="muted">Who argues this:</span> ${link(d.source, d.source_title || (() => { try { return new URL(d.source).hostname.replace(/^www\./, ''); } catch { return d.source; } })())}${d.source_author ? ` <span class="muted">· ${esc(d.source_author)}</span>` : ''}</span></div>` : ''}
  </div>
  <p class="tool-text follow">${esc(tail)}</p>`;
}

function confirmHtml(c, live) {
  const best = Math.max(0, ...c.options.map((o) => o.score || 0));
  // When nothing matches well, say so: the library covers loss of control only, and a weak match should not pass for a fit.
  const weak = best < 0.4 ? `<div class="callout warn th-weak">${icon('warn')}<div><b>Your account may not be in the library.</b> ${best > 0 ? `The closest standard threat model matches only ${Math.round(best * 100)}% of your words.` : 'None of the standard threat models overlaps with your words.'} The library covers loss-of-control threat models (${esc((state.library?.templates || []).map((t) => t.name).join(', '))}). If none of these is what you mean, choose <b>None fit: use my own chain</b>, and your own sentences become the steps.</div></div>` : '';
  // Threat models with no overlap at all with the funder's words are folded away (still markable), so a thesis outside
  // the library does not face a wall of "0% match" cards.
  const none = (o) => !(o.score > 0) && !(o.phrases || []).length;
  const shown = c.options.filter((o) => !none(o));
  // Library threat models the tool did not offer are still there to mark: the matching can miss what the funder means.
  const offered = new Set(c.options.map((o) => o.id));
  const notOffered = (state.library?.templates || []).filter((t) => !offered.has(t.id)).map((t) => ({ id: t.id, name: t.name, one_line: t.one_line || '', score: 0, phrases: [] }));
  const folded = [...c.options.filter(none), ...notOffered];
  const saidAll = (state.session?.statements || []).map((x) => x.text).join(' \n ');
  const optHtml = (o) => `<div class="tm-opt" data-id="${esc(o.id)}">
      <div class="tm-row"><span class="tm-name">${esc(o.name)}</span><span class="tm-score" title="How closely your words match this threat model">${icon('target')}${Math.round(o.score * 100)}% match</span></div>
      <p class="tm-line">${esc(o.one_line || '')}</p>
      <div class="tm-words">${o.phrases.length ? `<span class="muted xs">${o.phrases.every((p) => saidVerbatim(p, saidAll)) ? 'Rests on your words' : 'Matched on'}</span> ${o.phrases.map((p) => phraseChip(p, saidAll)).join(' ')}` : '<span class="muted xs">No direct overlap with your words.</span>'}</div>
      ${o.why ? `<p class="tm-why"><span class="muted">Claude's reason:</span> ${esc(o.why)}</p>` : ''}
      ${live ? `<div class="seg" role="group" aria-label="Does ${esc(o.name)} fit?">${['fits', 'partly', 'no'].map((v) => `<button type="button" data-v="${v}" aria-pressed="${state.statuses[o.id] === v}">${{ fits: 'Fits', partly: 'Partly', no: "Doesn't fit" }[v]}</button>`).join('')}</div>` : ''}
    </div>`;
  const ownFirst = best < 0.4;
  return `${weak}<div class="th-card confirm-card">
    <div class="inference-label">${icon('sparkle')}Tool inference</div>
    ${shown.map(optHtml).join('')}
    ${folded.length ? `<details class="disclose tm-folded"${live && Object.keys(state.statuses || {}).some((id) => folded.some((o) => o.id === id)) ? ' open' : ''}><summary>${shown.length ? `Add one the tool did not offer: ${folded.length} more in the library` : `${folded.length} other threat model${folded.length === 1 ? '' : 's'} with no overlap with your words`}</summary>${folded.map(optHtml).join('')}</details>` : ''}
    ${live ? `<div class="confirm-actions">${ownFirst
      ? `<button type="button" class="btn primary" id="confirm-own">None fit: use my own chain</button><button type="button" class="btn" id="confirm-go">${icon('check')}Continue with my marks</button>`
      : `<button type="button" class="btn primary" id="confirm-go">${icon('check')}Continue</button><button type="button" class="btn" id="confirm-own">None fit: use my own chain</button>`}</div><p class="xs muted confirm-note">A threat model you leave unmarked is left out of the ranking.</p>` : ''}
  </div>`;
}

function firstReadPrompt(live) {
  return `<div class="th-card firstread-card${live ? ' is-live' : ''}">
    <div class="fr-ic">${icon('lock')}</div>
    <div><div class="fr-title">Your first read is recorded before any recommendation</div>
    <p class="muted small">Name projects, organisations or kinds of work, and roughly how much. Once you send it, it is locked: it cannot be edited, and the pipeline, map and portfolio unlock. Later the tool shows where it agrees and differs.</p></div>
  </div>`;
}

function lockedHtml(s) {
  const fr = s?.first_read;
  if (!fr) return '';
  return `<div class="th-card locked-card">
    <div class="lk-head"><span class="lk-ic">${icon('lock')}</span><div><div class="lk-title">First read locked</div><div class="muted xs">Recorded ${esc(fmtDateTime(fr.at))}, before you saw any recommendation</div></div></div>
    <div class="quote words">${esc(fr.text)}</div>
    <div class="lk-actions"><a class="btn primary" href="#/overview">${icon('overview')}See your overview</a><a class="btn" href="#/pipeline">${icon('pipeline')}Open the pipeline</a><a class="btn ghost" href="#/map">${icon('map')}Map</a></div>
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
  chips.innerHTML = stage === 'results' ? '' : (lt?.chips || []).map((c) => `<button type="button" class="chip-btn" data-choice="${esc(c.choice)}">${esc(c.label)}</button>`).join('');
  $$('[data-choice]', chips).forEach((b) => b.addEventListener('click', () => send({ choice: b.dataset.choice, text: $('#th-input').value.trim() })));
  const fr = stage === 'first_read';
  $('#th-composer').classList.toggle('is-firstread', fr);
  $('#th-composer').classList.toggle('is-done', stage === 'results');
  $('#th-send span').textContent = fr ? 'Record and lock' : 'Send';
  $('#th-send').innerHTML = `${icon(fr ? 'lock' : 'arrowRight')}<span>${fr ? 'Record and lock' : 'Send'}</span>`;
  $('#th-input').placeholder = fr ? 'What would you fund today, and roughly how much?' : 'Answer in your own words…';
  const hint = fr ? 'Locked once recorded, so here Enter adds a new line: press the button or Ctrl+Enter when ready.' : stage === 'crux' && !lt?.departure ? 'Choose an answer, or explain in your own words. Any question can be skipped.' : stage === 'summary' ? 'Type a correction and it is added in your words, or choose “Looks right” to go on.' : stage === 'results' ? '' : lt?.hint && lt?.stage !== 'first_read' ? '' : 'Enter or Ctrl+Enter to send · Shift+Enter for a new line';
  $('#th-hint').textContent = hint;
  const busy = !!state.sending;
  $('#th-send').disabled = busy; $$('button', chips).forEach((b) => { b.disabled = busy; });
  if (stage === 'results') { chips.innerHTML = `<div class="done-row">${icon('lock')}<span>Thesis complete. Your first read is locked, and the pipeline, map and portfolio are open.</span><a class="btn sm primary done-go" href="#/overview">${icon('overview')}See your overview</a></div>`; }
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
const pending = (text) => `<div class="tp-pending">${esc(text)}</div>`;
// Filters the tool inferred from the funder's words, each removable by the funder (logged, words untouched).
function filterListHtml(s, lead) {
  return `<div class="cx-inf tp-filters"><span class="inference-label">${icon('sparkle')}Tool inference</span> ${esc(lead)}:<ul>${filterItems(s).map((f) => `<li><span>${esc(f.label)}</span><button type="button" class="link-btn" data-unfilter="${esc(f.kind)}" data-value="${esc(f.value ?? '')}" aria-label="Remove the filter: ${esc(f.label)}">Remove</button></li>`).join('')}</ul></div>`;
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
  const STATUS = { confirmed: 'Fits', partly: 'Partly fits', rejected: "Doesn't fit", own: 'Your own chain', inferred_unconfirmed: 'Not marked' };
  let tm = '';
  if (confirmed.length) {
    tm = confirmed.map((ft) => item(`tm:${ft.id}:${ft.status}`, `<div class="tm-mini${ft.status === 'rejected' ? ' is-rejected' : ''}"><span class="tm-name">${esc(templateName(ft.id))}</span><span class="badge outline">${esc(STATUS[ft.status] || ft.status)}</span></div>`)).join('');
  } else if (s.matches?.length && stageIdx >= 2) {
    tm = s.matches.slice(0, 4).map((m) => item(`m:${m.template}`, `<div class="tm-mini"><span class="tm-name">${esc(m.name || templateName(m.template))}</span><span class="tm-pct">${Math.round(m.score * 100)}%</span></div><div class="mbar"><span style="width:${Math.round(m.score * 100)}%"></span></div>`)).join('');
    // Say how the matches were made: keyword rules, or Claude's reading checked against the keywords.
    const how = s.matches.some((m) => /llm/.test(m.method || '')) ? 'Read by Claude, checked against keyword rules' : 'Matched by keyword rules';
    tm += `<div class="tp-how faint xs">${esc(how)}</div>`;
  }

  // cruxes: every step the funder took a position on, with their words and reasoning
  const cruxes = statementsOf(s, 'crux').map((st) => {
    const t = lib?.templateById?.[st.ref?.template];
    const step = t?.steps?.find((x) => x.id === st.ref?.step);
    const stance = s.funder.templates.find((x) => x.id === st.ref?.template)?.steps?.[st.ref?.step];
    const reason = s.statements.find((x) => x.kind === 'crux_reason' && x.ref?.template === st.ref?.template && x.ref?.step === st.ref?.step);
    const inf = s.inferences.find((x) => x.kind === 'reasoning_check' && x.template === st.ref?.template && x.step === st.ref?.step);
    const how = { choice: 'you chose this', llm: 'read from your words by Claude', keywords: 'read from your words by keyword rules' }[[...s.inferences].reverse().find((x) => x.kind === 'crux_stance' && x.template === st.ref?.template && x.step === st.ref?.step)?.method] || '';
    return item(`cx:${st.id}:${reason?.id || ''}`, `<div class="cx-head"><span class="cx-step">${esc(step?.label || st.ref?.step || '')}</span>${stance ? `<span class="th-stance th-stance-${esc(stance)}">${esc(stanceLabel(stance))}</span>` : ''}</div>
      <div class="cx-tmpl faint xs">${esc(t?.name || '')}${how ? ` · ${esc(how)}` : ''}</div>
      <div class="quote words">${esc(st.text)}</div>
      ${reason ? `<div class="quote words cx-reason">${esc(reason.text)}</div>` : ''}
      ${inf ? `<div class="cx-inf"><span class="inference-label">${icon('sparkle')}Tool inference</span> ${esc(inf.explained === false ? 'The tool found no reason or evidence in your words for this departure yet.' : inf.explained ? 'The tool reads your words above as a reason for departing from the standard argument.' : inf.text)}</div>` : ''}`);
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
  if (gs) money_ += item(`gs:${gs.id}:${m.typical_grant?.best}:${m.typical_grant?.low}:${m.typical_grant?.high}`, `<div class="mo-row"><span class="mo-k">Per grant</span><span class="mo-v">${money(m.typical_grant?.best)}</span></div><div class="mo-sub muted xs">Range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)} · read from <span class="quote-inline">${esc((moneyFrom(s, /typical grant/i) || gs).text)}</span></div>`);
  if (bd) money_ += item(`bd:${bd.id}:${m.total_budget}`, `<div class="mo-row"><span class="mo-k">Budget this year</span><span class="mo-v">${money(m.total_budget)}</span></div><div class="mo-sub muted xs">Read from <span class="quote-inline">${esc((moneyFrom(s, /budget/i) || bd).text)}</span></div>`);
  if (fx && (gs || bd)) money_ += `<div class="cx-inf mo-fx"><span class="inference-label">${icon('info')}Tool inference</span> You wrote amounts in ${/£|gbp|pound/i.test(fx[0]) ? 'pounds' : 'euros'}. Listings are in US dollars, and the figures above are your numbers read as dollars, with no conversion.</div>`;
  if (!cs && filterItems(s).length) money_ += item(`cs:none:${filtersInForce(s).join('|')}`, `<div class="mo-row"><span class="mo-k">Constraints</span></div>${filterListHtml(s, 'Applied as filters, from your corrections')}`);
  if (cs) money_ += item(`cs:${cs.id}:${filtersInForce(s).join('|')}`, `<div class="mo-row"><span class="mo-k">Constraints</span></div><div class="quote words">${esc(cs.text)}</div>${filterItems(s).length ? filterListHtml(s, 'Applied as filters') : ''}${(c.not_applied || []).length ? `<div class="mo-sub muted xs">Noted but not machine-applied: ${c.not_applied.map((x) => `<span class="quote-inline">${esc(x)}</span>`).join(' ')}. To leave out a kind of work, use the Kind of work filter in the Pipeline.</div>` : ''}`);

  const fr = s.first_read;
  const frHtml = fr ? item('fr', `<div class="fr-locked"><span class="lk-ic sm">${icon('lock')}</span><span><b>Locked</b> <span class="muted xs">${esc(fmtDateTime(fr.at))}</span></span></div><div class="quote words">${esc(fr.text)}</div>`, 'is-locked') : pending(s.stage === 'first_read' ? 'Waiting for your first read. It locks once recorded.' : 'Asked last, before any recommendation.');

  const sec = (id, title, ic, body, note = '') => `<section class="tp-sec" data-sec="${id}"><div class="tp-sec-head">${icon(ic)}<h3>${esc(title)}</h3>${note}</div>${body}</section>`;
  $('#th-panel').innerHTML = `
    <div class="tp-head"><div><div class="overline">Your thesis</div><div class="tp-title">${s.persona ? 'Demo persona' : 'In your words'}</div></div><span class="tp-legend"><span class="lg-words">Aa</span> your words · <span class="lg-inf">${icon('sparkle')}</span> tool inference</span></div>
    ${sec('change', 'What you want to change', 'target', goals.map(wordsItem).join('') || pending('Your first answer appears here, word for word.'))}
    ${sec('wrong', 'How it goes wrong', 'warn', worries.map(wordsItem).join('') || pending('Your account of how things go wrong.'))}
    ${sec('models', 'Threat models', 'layers', tm || pending('Matched from your words once you have described how it goes wrong.'), `<span class="inference-label sec-inf">${icon('sparkle')}Tool inference</span>`)}
    ${sec('cruxes', 'Cruxes', 'scale', cruxes || pending((s.funder?.templates || []).some((t) => t.id === 'own-chain') && !(s.funder?.templates || []).some((t) => t.id !== 'own-chain' && ['confirmed', 'partly'].includes(t.status)) && phaseIndex(s.stage) > 3 ? 'None asked: your own chain has no standard argument to test your steps against.' : 'Where you agree or differ with the standard argument, step by step.'))}
    ${sec('record', 'Glad and regretted grants', 'book', pasts.map(wordsItem).join('') || pending('One grant you would be glad of, one you would regret.'))}
    ${sec('money', 'Money and constraints', 'portfolio', money_ || pending('Typical grant, budget and anything you will not fund.'))}
    ${corrections.length ? sec('corr', 'Your corrections', 'thesis', corrections.map(wordsItem).join('')) : ''}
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
  const STATUS = { confirmed: 'fits', partly: 'partly fits', rejected: "doesn't fit", own: 'your own chain', inferred_unconfirmed: 'suggested by the tool, not marked by you' };
  // Money is easy to misread from free text, so the figures read are shown first, with the words they were read from.
  const gsSt = moneyFrom(s, /typical grant/i) || s.statements.filter((x) => x.kind === 'grant_size').at(-1);
  const bdSt = moneyFrom(s, /budget/i) || s.statements.filter((x) => x.kind === 'budget').at(-1);
  // Each figure on its own line with the words it was read from, so a quote's own full stop never runs into the sentence.
  const tg = m.typical_grant || {};
  const moneyCheck = (tg.best || m.total_budget) ? `<div class="sum-money" role="note">${icon('info')}<div><b>Check these figures before going on.</b> I read:
    <ul class="sum-money-list">
      <li>Typical grant ${tg.best ? `<b>${money(tg.best)}</b>${tg.low != null && tg.high != null ? ` (range ${money(tg.low)} to ${money(tg.high)})` : ''}${gsSt ? ` · from <span class="quote-inline">${esc(gsSt.text)}</span>` : ''}` : '<span class="muted">not given yet</span>'}</li>
      <li>Budget ${m.total_budget ? `<b>${money(m.total_budget)}</b>${bdSt ? ` · from <span class="quote-inline">${esc(bdSt.text)}</span>` : ''}` : '<span class="muted">not given</span>'}</li>
    </ul>
    If either is wrong, type the right figure, for example “typical grant 30k”.</div></div>` : '';
  return `${moneyCheck}<div class="sum-grid">
    <div><div class="overline">You want to change</div>${q('goal')}</div>
    <div><div class="overline">How it goes wrong, in your words</div>${q('worry')}</div>
  </div>
  <div class="inference sum-inf"><div class="inference-label">${icon('sparkle')}Tool inferences</div><ul>
    ${s.funder.templates.map((t) => `<li><b>${esc(templateName(t.id))}</b>: ${esc(STATUS[t.status] || t.status)}${Object.keys(t.steps).length ? ` · positions on ${Object.keys(t.steps).length} step${Object.keys(t.steps).length > 1 ? 's' : ''}` : ''}</li>`).join('')}
    <li>Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); total budget ${money(m.total_budget)}</li>
    <li>Filters applied: ${esc(filtersInForce(s).join('; ') || 'none')}</li>
  </ul></div>`;
}

