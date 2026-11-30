// The question dock: the conversation happens here, docked to the map. One question at a time; each answer
// lands on the canvas in the funder's own words. The server owns the conversation (src/elicitation.js).
import { $, $$, esc, link, money, pct, clock, KIND_LABEL } from './util.js';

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
  dock.classList.toggle('mini', results && !showTranscript);
  dock.dataset.stage = s.stage;
  const tb = $('#btn-transcript');
  if (tb) {
    tb.hidden = !results;
    tb.setAttribute('aria-expanded', String(results && showTranscript));
    tb.onclick = () => { showTranscript = !showTranscript; renderDock(state); };
  }
  if (results && !showTranscript) { dock.hidden = true; dock.innerHTML = ''; return; }
  const lt = lastTool(s);
  const q = lastQuestion(s);
  const stageIdx = ROUTE.findIndex(([k]) => k === s.stage);
  const route = `<ol class="route" aria-label="Where you are in the conversation">${ROUTE.map(([k, label], i) => `<li class="${i < stageIdx || results ? 'done' : i === stageIdx ? 'now' : ''}"${i === stageIdx ? ' aria-current="step"' : ''}><span class="stn" aria-hidden="true"></span><span class="rl">${esc(label)}</span></li>`).join('')}</ol>`;
  const prog = lt?.progress || q?.progress;
  const cruxNote = q?.card?.type === 'crux' ? ` · crux ${q.card.n} of ${q.card.of}` : '';
  let body = '';
  if (showTranscript) body = transcriptHtml(s);
  else body = questionHtml(s, q, lt, state);
  const composer = composerHtml(s, q, results);
  dock.innerHTML = `
    <div class="dock-head">
      ${route}
      <div class="dock-meta"><span>${results ? 'Conversation complete' : prog ? `Question ${prog.step} of ${prog.of}${cruxNote}` : ''}${results ? '' : ' · any question can be skipped'}</span>
        <button type="button" class="linkish" id="dock-tx" aria-pressed="${showTranscript}">${showTranscript ? (results ? 'Close transcript' : 'Back to the question') : 'Transcript'}</button></div>
    </div>
    <div class="dock-body" id="dock-body">${body}</div>
    <p class="working" id="working" role="status" hidden></p>
    ${showTranscript ? '' : composer}`;
  $('#dock-tx').addEventListener('click', () => { showTranscript = !showTranscript; renderDock(state); });
  // fade the bottom edge while there is more of the question to scroll to
  const bodyEl = $('#dock-body');
  const fade = () => bodyEl.classList.toggle('more', bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight > 4);
  bodyEl.addEventListener('scroll', fade, { passive: true });
  requestAnimationFrame(fade);
  const lead = $('#dock-body .q-lead');
  if (lead) { lead.id = 'q-lead'; lead.tabIndex = -1; }
  const inp = $('#input');
  if (inp && lead) inp.setAttribute('aria-describedby', 'q-lead');
  if (showTranscript) { const b = $('#dock-body'); b.scrollTop = b.scrollHeight; return; }
  wire(state, q);
}

function transcriptHtml(s) {
  return `<ol class="transcript">${s.turns.map((t) => t.role === 'funder'
    ? `<li class="tx-f"><span class="tx-k">You · ${esc(clock(t.at))}</span><span class="tx-t">${esc(t.text)}</span></li>`
    : `<li class="tx-q"><span class="tx-k">ThesisMap</span>${esc(t.text)}${t.card?.type === 'crux' ? `<span class="tx-std">Standard view: ${esc(t.card.standard_view)}</span>` : ''}</li>`).join('')}</ol>`;
}

function questionHtml(s, q, lt, state) {
  if (!q) return '';
  const remind = lt?.reminder ? `<p class="remind" role="alert">${esc(lt.text)}</p>` : '';
  const c = q.card;
  if (c?.type === 'crux') {
    const src = c.source;
    return `${remind}<p class="q-lead">${esc(q.text)}</p>
      <div class="fork-card" role="group" aria-label="The standard view against yours">
        <div class="fc-route std"><div class="fc-k"><span class="fc-line" aria-hidden="true"></span>The standard route</div>
          <p class="fc-text">${esc(c.standard_view)}</p>
          <button type="button" class="fc-more" aria-expanded="false">Read the whole argument</button>
          <p class="fc-src">Argued by ${src ? link(src.url, `${src.author ? `${src.author}, ` : ''}${src.title}`) : 'the threat-model library'}</p></div>
        <div class="fc-route you"><div class="fc-k"><span class="fc-line you" aria-hidden="true"></span>The question for you</div>
          <p class="fc-ask">${esc(c.question)}</p>
          <p class="fc-hint">${esc(q.followup || 'How does your view differ, if at all?')} Choose below, or say it in your own words.</p></div>
      </div>`;
  }
  if (q.sub === 'challenge') {
    const d = q.departure;
    return `${remind}<div class="push"><div class="push-k">Pushback</div><p class="q-lead">${esc(q.text.replace(/A known version of that position is:.*?(What is your reasoning)/s, '$1'))}</p>
      ${d ? `<p class="push-lead">One known position that departs from the standard view. It may not be yours; say how yours differs.</p><blockquote class="push-q"><p>${esc(d.view)}</p>${d.implication ? `<p class="push-imp">If that is close to yours: ${esc(d.implication)}</p>` : ''}<footer>${d.source ? `Who argues this: ${link(d.source, d.source_title || d.source)}` : 'A known position from the threat-model library'}</footer></blockquote>` : ''}</div>`;
  }
  if (c?.type === 'template_confirm') {
    return `${remind}<div class="infer-k">Tool inference</div><p class="q-lead">${esc(q.text.replace(/^Tool inference:\s*(\w)/, (m, c) => c.toUpperCase()))}</p>
      <ul class="marks">${c.options.map((o) => `<li class="mark" data-id="${esc(o.id)}" style="--tm:var(--tm-${tmI(o.id)})">
        <div class="mk-head"><span class="mk-sw" style="background:var(--tm-${tmI(o.id)})" aria-hidden="true"></span><b>${esc(o.name)}</b><span class="mk-score">match ${pct(o.score)}%</span></div>
        <p class="mk-one">${esc(o.one_line || '')}</p>
        <p class="mk-ph">${o.phrases.length ? `Rests on your words: ${o.phrases.map((p) => `<q>${esc(p)}</q>`).join(' ')}` : 'No direct overlap with your words.'}</p>
        ${o.why ? `<p class="mk-why">Why (model): ${esc(o.why)}</p>` : ''}
        <div class="seg" role="group" aria-label="Does ${esc(o.name)} fit your view?">${[['fits', 'Fits'], ['partly', 'Partly'], ['no', 'Does not fit']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${state.statuses[o.id] === v}">${l}</button>`).join('')}</div>
      </li>`).join('')}</ul>
      <div class="mk-actions"><button type="button" class="primary" id="confirm-go">Continue with these marks</button><button type="button" class="ghost" id="confirm-own">None fit: use my own chain</button></div>`;
  }
  if (c?.type === 'summary') {
    const lib = state.library;
    const tname = (id) => (id === 'own-chain' ? 'Your own chain' : lib?.templateById?.[id]?.name || id);
    const quotes = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<blockquote class="said">${esc(x.text)}</blockquote>`).join('');
    const m = s.funder.money;
    const cons = s.funder.constraints || {};
    return `${remind}<p class="q-lead">${esc(q.text)}</p>
      <div class="sum"><div class="sum-k">You want to change</div>${quotes('goal')}
      <div class="sum-k">How it goes wrong, in your words</div>${quotes('worry')}
      <div class="infer-k">Tool inferences</div>
      <ul class="sum-inf">${s.funder.templates.map((t) => `<li><span class="mk-sw" style="background:var(--tm-${tmI(t.id)})" aria-hidden="true"></span>${esc(tname(t.id))}: <b>${esc(t.status.replace(/_/g, ' '))}</b>${Object.keys(t.steps).length ? ` · positions on ${Object.keys(t.steps).length} step${Object.keys(t.steps).length > 1 ? 's' : ''}` : ''}</li>`).join('')}
      <li>Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); total budget ${money(m.total_budget)}</li>
      <li>Filters: ${esc((cons.applied || []).join('; ') || 'none')}${cons.not_applied?.length ? `; noted but not applied by machine: ${cons.not_applied.map((x) => `<q>${esc(x)}</q>`).join(' ')}` : ''}</li></ul></div>`;
  }
  if (s.stage === 'first_read') {
    return `${remind}<div class="seal-head"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><span>Your first read</span></div>
      <p class="q-lead big">${esc(q.text)}</p>${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ''}`;
  }
  return `${remind}<p class="q-lead${s.stage === 'goal' || s.stage === 'worry' ? ' big' : ''}">${esc(q.text)}</p>${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ''}`;
}

function tmI(id) { return ({ scheming: 0, 'power-seeking': 1, 'gradual-disempowerment': 2, 'automated-ai-rnd': 3, 'goal-misgeneralisation': 4, 'race-to-deploy': 5 })[id] ?? 'own'; }

function composerHtml(s, q, results) {
  if (results) return '';
  const chips = (q?.chips || []).map((c) => `<button type="button" class="chip" data-choice="${esc(c.choice)}">${esc(c.label)}</button>`).join('');
  if (s.stage === 'confirm') return '';
  const seal = s.stage === 'first_read';
  const ph = seal ? 'Projects, organisations or kinds of work, and roughly how much…' : s.stage === 'grant_size' ? 'For example: $20k to $150k, usually about $50k' : 'Type in your own words…';
  return `<form id="composer" class="composer${seal ? ' seal' : ''}" autocomplete="off">
    ${chips ? `<div class="chips" role="group" aria-label="Quick answers">${chips}</div>` : ''}
    <div class="row"><label class="sr" for="input">Your answer</label>
      <textarea id="input" rows="${seal ? 3 : 2}" placeholder="${esc(ph)}"></textarea>
      <button type="submit" id="send" class="primary">${seal ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg> Seal' : 'Send'}</button></div>
    <p class="kbd-hint">Enter to send · Shift+Enter for a new line</p>
  </form>`;
}

function wire(state, q) {
  const form = $('#composer');
  if (form) {
    form.addEventListener('submit', (e) => { e.preventDefault(); const t = $('#input').value.trim(); if (t) actions.send({ text: t }); });
    $('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
    $$('.chip', form).forEach((b) => b.addEventListener('click', () => actions.send({ choice: b.dataset.choice, text: $('#input').value.trim() })));
  }
  $('.fc-more')?.addEventListener('click', (e) => { const card = e.currentTarget.closest('.fork-card'); const open = card.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(open)); e.currentTarget.textContent = open ? 'Show less' : 'Read the whole argument'; });
  if (q?.card?.type === 'template_confirm') {
    $$('.mark').forEach((li) => $$('.seg button', li).forEach((b) => b.addEventListener('click', () => {
      state.statuses[li.dataset.id] = b.dataset.v;
      $$('.seg button', li).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      actions.marks();
    })));
    $('#confirm-go')?.addEventListener('click', () => actions.send({ statuses: state.statuses }));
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
