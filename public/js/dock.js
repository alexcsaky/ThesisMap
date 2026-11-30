// The question dock: the conversation happens here, docked to the map. One question at a time; each answer
// lands on the canvas in the funder's own words. The server owns the conversation (src/elicitation.js).
import { $, $$, esc, link, money, pct, clock, store, KIND_LABEL } from './util.js';

const ROUTE = [
  ['goal', 'Aim'], ['worry', 'Story'], ['worry_more', 'More'], ['confirm', 'Models'], ['crux', 'Cruxes'], ['past', 'Grants'],
  ['grant_size', 'Size'], ['budget', 'Budget'], ['constraints', 'Limits'], ['summary', 'Check'], ['first_read', 'First read'],
];

let actions = {};
let showTranscript = false;

export function initDock(a) { actions = a; }

function lastTool(s) { return [...s.turns].reverse().find((t) => t.role === 'tool'); }
function lastQuestion(s) { return [...s.turns].reverse().find((t) => t.role === 'tool' && !t.reminder); }

export function renderDock(state) {
  const dock = $('#dock');
  const s = state.session;
  if (!s) { dock.hidden = true; return; }
  dock.hidden = false;
  const results = s.stage === 'results';
  // results with nothing at all to show (no steps to match): say what to do instead of an empty map
  const empty = results && state.results && !state.results.shortlist.length && !(state.results.gate_failed_close || []).length;
  dock.classList.toggle('mini', results && !showTranscript && !empty);
  dock.dataset.stage = s.stage;
  const tb = $('#btn-transcript');
  if (tb) {
    tb.hidden = !results;
    tb.setAttribute('aria-expanded', String(results && showTranscript));
    tb.onclick = () => { showTranscript = !showTranscript; renderDock(state); };
  }
  if (results && !showTranscript && !empty) { dock.hidden = true; dock.innerHTML = ''; return; }
  const lt = lastTool(s);
  const q = lastQuestion(s);
  const stageIdx = ROUTE.findIndex(([k]) => k === s.stage);
  const route = `<ol class="route" aria-label="Where you are in the conversation">${ROUTE.map(([k, label], i) => `<li class="${i < stageIdx || results ? 'done' : i === stageIdx ? 'now' : ''}"${i === stageIdx ? ' aria-current="step"' : ''} title="${esc(label)}"><span class="stn" aria-hidden="true"></span><span class="rl">${esc(label)}</span></li>`).join('')}</ol>`;
  const cruxNote = q?.card?.type === 'crux' ? `${q.card.n} / ${q.card.of}` : '';
  let body = '';
  if (showTranscript) body = transcriptHtml(s);
  else if (empty) body = `<p class="q-lead big">No open ask matches these answers.</p><p class="q-lead">Start again and tell the story of how it goes wrong in a sentence or two.</p><div class="mk-actions"><button type="button" class="primary" id="empty-new">Start again</button></div>`;
  else body = questionHtml(s, q, lt, state);
  const composer = composerHtml(s, q, results);
  dock.innerHTML = `
    <div class="dock-head">
      ${route}
      ${cruxNote || s.statements.length ? `<div class="dock-meta"><span>${cruxNote ? `Crux ${cruxNote}` : ''}</span>
        <button type="button" class="linkish" id="dock-tx" aria-pressed="${showTranscript}">${showTranscript ? (results ? 'Close' : 'Back') : 'Transcript'}</button></div>` : ''}
    </div>
    <div class="dock-body" id="dock-body">${body}</div>
    <p class="working" id="working" role="status" hidden></p>
    ${showTranscript ? '' : composer}`;
  $('#dock-tx')?.addEventListener('click', () => { showTranscript = !showTranscript; renderDock(state); });
  // fade the bottom edge while there is more of the question to scroll to
  const bodyEl = $('#dock-body');
  const fade = () => bodyEl.classList.toggle('more', bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight > 4);
  bodyEl.addEventListener('scroll', fade, { passive: true });
  requestAnimationFrame(fade);
  const lead = $('#dock-body .q-lead');
  if (lead) { lead.id = 'q-lead'; lead.tabIndex = -1; }
  const inp = $('#input');
  // the question itself is the answer box's visible label
  if (inp && lead && lead.tagName === 'P' && !$('.push, .fork-card', $('#dock-body'))) {
    const lab = document.createElement('label');
    lab.className = lead.className; lab.id = 'q-lead'; lab.tabIndex = -1; lab.htmlFor = 'input'; lab.textContent = lead.textContent;
    if (lead.title) lab.title = lead.title;
    lead.replaceWith(lab);
    $('#composer label.sr[for="input"]')?.remove();
  } else if (inp && lead) inp.setAttribute('aria-describedby', 'q-lead');
  if (showTranscript) { const b = $('#dock-body'); b.scrollTop = b.scrollHeight; return; }
  $('#empty-new')?.addEventListener('click', () => $('#btn-new').click());
  wire(state, q);
}

function transcriptHtml(s) {
  return `<ol class="transcript">${s.turns.map((t) => t.role === 'funder'
    ? `<li class="tx-f"><span class="tx-k">You · ${esc(clock(t.at))}</span><span class="tx-t">${esc(t.text)}</span></li>`
    : `<li class="tx-q"><span class="tx-k">ThesisMap</span>${esc(t.text)}${t.card?.type === 'crux' ? `<span class="tx-std">Standard: ${esc(t.card.standard_view)}</span>` : ''}</li>`).join('')}</ol>`;
}

function questionHtml(s, q, lt, state) {
  if (!q) return '';
  const remind = lt?.reminder ? `<p class="remind" role="alert">${esc(lt.text)}</p>` : '';
  const c = q.card;
  if (c?.type === 'crux') {
    const src = c.source;
    // the map already shows which step is on the table; the server's lead sentence stays for screen readers
    return `${remind}<p class="q-lead sr">${esc(q.text)}</p>
      <div class="fork-card" role="group" aria-label="The standard view against yours">
        <div class="fc-route std"><div class="fc-k"><span class="fc-line" aria-hidden="true"></span>Standard view</div>
          <p class="fc-text">${esc(c.standard_view)}</p>
          <button type="button" class="fc-more" aria-expanded="false">More</button>
          <p class="fc-src">— ${src ? link(src.url, `${src.author ? `${src.author}, ` : ''}${src.title}`) : 'threat-model library'}</p></div>
        <div class="fc-route you"><div class="fc-k"><span class="fc-line you" aria-hidden="true"></span>You</div>
          <p class="fc-ask">${esc(c.question)}</p></div>
      </div>`;
  }
  if (q.sub === 'challenge') {
    const d = q.departure;
    return `${remind}<div class="push"><div class="push-k">Pushback</div><p class="q-lead">${esc(q.text.replace(/A known version of that position is:.*?(What is your reasoning)/s, '$1'))}</p>
      ${d ? `<blockquote class="push-q" title="A known position that departs from the standard view. It may not be yours."><div class="push-who">Another view</div><p>${esc(d.view)}</p>${d.implication ? `<p class="push-imp"><b>If so:</b> ${esc(d.implication)}</p>` : ''}<footer>— ${d.source ? link(d.source, d.source_title || d.source) : 'threat-model library'}</footer></blockquote>` : ''}</div>`;
  }
  if (c?.type === 'template_confirm') {
    return `${remind}<div class="infer-k">Tool inference</div><p class="q-lead" title="${esc(q.text)}">Do these fit your view?</p>
      <ul class="marks">${c.options.map((o) => `<li class="mark" data-id="${esc(o.id)}" style="--tm:var(--tm-${tmI(o.id)})">
        <div class="mk-head"><span class="mk-sw" style="background:var(--tm-${tmI(o.id)})" aria-hidden="true"></span><b title="${esc(o.one_line || '')}">${esc(o.name)}</b><span class="mk-score" title="Match with your words">${pct(o.score)}%</span></div>
        ${o.phrases.length ? `<p class="mk-ph"><span class="mk-q" aria-label="Your words">“</span>${o.phrases.map((p) => `<q>${esc(p)}</q>`).join(' ')}</p>` : '<p class="mk-ph none">No overlap with your words</p>'}
        ${o.why ? `<details class="mk-why"><summary>Why</summary>${esc(o.why)}</details>` : ''}
        <div class="seg" role="group" aria-label="Does ${esc(o.name)} fit your view?">${[['fits', '✓ Fits'], ['partly', 'Partly'], ['no', '✕ No']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${state.statuses[o.id] === v}">${l}</button>`).join('')}</div>
      </li>`).join('')}</ul>
      <div class="mk-actions"><button type="button" class="primary" id="confirm-go">Continue</button><button type="button" class="ghost" id="confirm-own" title="Build the map from your own sentences instead">None fit</button></div>`;
  }
  if (c?.type === 'summary') {
    const lib = state.library;
    const tname = (id) => (id === 'own-chain' ? 'Your own chain' : lib?.templateById?.[id]?.name || id);
    const quotes = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<blockquote class="said">${esc(x.text)}</blockquote>`).join('');
    const m = s.funder.money;
    const cons = s.funder.constraints || {};
    return `${remind}<p class="q-lead">${esc(q.text)}</p>
      <div class="sum"><div class="sum-k">Aim</div>${quotes('goal')}
      <div class="sum-k">Story</div>${quotes('worry')}
      <div class="infer-k">Tool inference</div>
      <ul class="sum-inf">${s.funder.templates.map((t) => `<li><span class="mk-sw" style="background:var(--tm-${tmI(t.id)})" aria-hidden="true"></span>${esc(tname(t.id))} <b>${esc(t.status.replace(/_/g, ' '))}</b>${Object.keys(t.steps).length ? ` <span class="muted" title="Steps you took a position on">· ${Object.keys(t.steps).length} step${Object.keys(t.steps).length > 1 ? 's' : ''}</span>` : ''}</li>`).join('')}
      <li><span title="Typical grant">Grant ${money(m.typical_grant?.best)}</span> <span class="muted">(${money(m.typical_grant?.low)}–${money(m.typical_grant?.high)})</span> · <span title="Total budget">Budget ${money(m.total_budget)}</span></li>
      ${(cons.applied || []).length || cons.not_applied?.length ? `<li>Filters: ${esc((cons.applied || []).join('; ') || 'none')}${cons.not_applied?.length ? ` · <span title="Noted, but not applied by machine">noted</span> ${cons.not_applied.map((x) => `<q>${esc(x)}</q>`).join(' ')}` : ''}</li>` : ''}</ul></div>`;
  }
  if (s.stage === 'first_read') {
    return `${remind}<div class="seal-head"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><span>Your first read</span></div>
      <p class="q-lead big">${esc(q.text)}</p>`;
  }
  return `${remind}<p class="q-lead${s.stage === 'goal' || s.stage === 'worry' ? ' big' : ''}">${esc(q.text)}</p>`;
}

function tmI(id) { return ({ scheming: 0, 'power-seeking': 1, 'gradual-disempowerment': 2, 'automated-ai-rnd': 3, 'goal-misgeneralisation': 4, 'race-to-deploy': 5 })[id] ?? 'own'; }

function composerHtml(s, q, results) {
  if (results) return '';
  const chips = (q?.chips || []).map((c) => `<button type="button" class="chip" data-choice="${esc(c.choice)}">${esc(c.label)}</button>`).join('');
  if (s.stage === 'confirm') return '';
  const seal = s.stage === 'first_read';
  // the question's hint becomes the placeholder: an example where the answer goes, not a line above it
  const ph = seal ? 'Projects or kinds of work, and roughly how much…' : q?.hint || (s.stage === 'grant_size' ? '$20k to $150k, usually about $50k' : 'In your own words…');
  return `<form id="composer" class="composer${seal ? ' seal' : ''}" autocomplete="off">
    ${chips ? `<div class="chips" role="group" aria-label="Quick answers">${chips}</div>` : ''}
    <div class="row"><label class="sr" for="input">${seal ? 'Your first read' : 'Your answer'}</label>
      <textarea id="input" rows="${seal ? 3 : 2}" placeholder="${esc(ph)}"></textarea>
      <button type="submit" id="send" class="primary" title="${seal ? 'Seal: it cannot be edited afterwards' : 'Enter · Shift+Enter for a new line'}" aria-keyshortcuts="Enter">${seal ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg> Seal' : 'Send'}</button></div>
  </form>`;
}

function wire(state, q) {
  const form = $('#composer');
  if (form) {
    form.addEventListener('submit', (e) => { e.preventDefault(); const t = $('#input').value.trim(); if (t) actions.send({ text: t }); });
    $('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
    $$('.chip', form).forEach((b) => b.addEventListener('click', () => actions.send({ choice: b.dataset.choice, text: $('#input').value.trim() })));
    // keep an unsent answer across reloads (per session and question)
    const key = `thesismap.draft.${state.session.id}.${state.session.turns.length}`;
    const ta = $('#input');
    if (!ta.value) ta.value = store.get(key) || '';
    // while there is an answer in the box, Skip would throw it away: hide it, so Send is the one action
    const skips = $$('.chip[data-choice="skip"]', form);
    const sync = () => skips.forEach((c) => { c.hidden = !!ta.value.trim(); });
    sync();
    ta.addEventListener('input', () => { sync(); if (ta.value) store.set(key, ta.value); else store.del(key); });
  }
  $('.fc-more')?.addEventListener('click', (e) => { const card = e.currentTarget.closest('.fork-card'); const open = card.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(open)); e.currentTarget.textContent = open ? 'Less' : 'More'; });
  if (q?.card?.type === 'template_confirm') {
    $$('.mark').forEach((li) => $$('.seg button', li).forEach((b) => b.addEventListener('click', () => {
      state.statuses[li.dataset.id] = b.dataset.v;
      $$('.seg button', li).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $$('.mark').forEach((x) => x.classList.toggle('need', false));
      actions.marks();
    })));
    // Continue with nothing marked would quietly fall back to an empty chain of your own: ask for a mark instead
    $('#confirm-go')?.addEventListener('click', () => {
      if (!$$('.mark').some((li) => state.statuses[li.dataset.id])) {
        $$('.mark').forEach((x) => x.classList.toggle('need', true));
        $('.mark .seg button')?.focus();
        actions.toast('Mark at least one, or press None fit');
        return;
      }
      actions.send({ statuses: state.statuses });
    });
    $('#confirm-own')?.addEventListener('click', () => actions.send({ choice: 'own_chain', statuses: state.statuses }));
    $$('.mark').forEach((li) => {
      li.addEventListener('pointerenter', () => actions.hover(`t:${li.dataset.id}`));
      li.addEventListener('pointerleave', () => actions.hover(null));
    });
  }
}

export function closeTranscript() { showTranscript = false; }
export function focusInput() {
  const i = $('#input');
  if (i && !matchMedia('(max-width: 760px)').matches) i.focus({ preventScroll: true });
  else if (!i || document.activeElement === document.body) $('#q-lead')?.focus({ preventScroll: true });
}
export { KIND_LABEL };
