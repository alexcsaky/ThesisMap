// The interview: one question in focus, set large; the funder’s earlier answers build up above it as the
// opening pages of their brief. The server owns the conversation (src/elicitation.js); we post replies and
// re-render what comes back.
import { $, $$, esc, ty, link, money, api, store, sleep, fmtTime, fmtDate, fmtDateTime, q, toast, cap, choiceParts, curly } from './util.js';
import { state, tname } from './state.js';

const SECTION = {
  goal: 'What you want to change', worry: 'How you think it goes wrong', worry_more: 'How you think it goes wrong',
  confirm: 'The threat models it resembles', crux: 'Where you stand on the argument', past: 'Grants you would be glad of, and regret',
  grant_size: 'Money and limits', budget: 'Money and limits', constraints: 'Money and limits', summary: 'Read back to you',
  first_read: 'Your sealed note', results: 'Your sealed note',
};
const STAGE_ORDER = ['goal', 'worry', 'confirm', 'crux', 'past', 'money', 'summary', 'first_read'];
const stageKey = (st) => (['worry', 'worry_more'].includes(st) ? 'worry' : ['grant_size', 'budget', 'constraints'].includes(st) ? 'money' : st === 'results' ? 'first_read' : st);

let root = null;

export async function newInterview(persona = null) {
  state.results = null; state.statuses = {};
  const s = await api('/api/sessions', { method: 'POST', body: { persona } });
  state.session = s;
  store.set('thesismap.session', s.id);
  return window.__navigate(`/interview/${s.id}`);
}

export async function renderInterview(main, id) {
  root = main;
  const nav = main.dataset.nav;
  // Always fetch afresh: an answer may have been recorded since this copy was drawn (another tab, or a reply
  // that arrived after the reader left), and drawing a stale copy would file the next answer under the wrong question.
  let s;
  try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); }
  catch { if (main.dataset.nav === nav) main.innerHTML = notFound(); return; }
  if (main.dataset.nav !== nav) return;
  if (state.session?.id !== id) state.statuses = {};
  state.session = s;
  store.set('thesismap.session', id);
  main.innerHTML = `<div class="interview view-in">
    <div class="iv-grid">
      <div class="iv-main">
        <header class="iv-cover" id="iv-cover"></header>
        <div class="iv-pages" id="iv-pages" role="region" aria-label="Your answers so far"></div>
        <section class="iv-current" id="iv-current" aria-live="polite"></section>
      </div>
      <aside class="iv-side" aria-label="Tool inferences">
        <div class="iv-side-in" tabindex="0" role="region" aria-label="Tool inferences">
          <p class="kicker">Kept apart</p>
          <h2 class="iv-side-title">Tool inferences</h2>
          <p class="side-note">Your words are stored exactly as you wrote them. Anything the tool reads into them is set out here, labelled, so you can see and correct it.</p>
          <div id="iv-inferences"></div>
        </div>
      </aside>
    </div>
  </div>`;
  // While the fictional funder is answering, the reader's clicks on its buttons do nothing (attached once; #iv-current persists).
  $('#iv-current', main).addEventListener('click', (e) => { if (state.demo && e.isTrusted && e.target.closest('button')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  draw({ initial: true });
}

function notFound() {
  document.title = 'Not found · ThesisMap';
  return `<div class="companion view-in"><p class="kicker">Not found</p><h1 class="doc-title">That interview is not on this machine</h1><p>It may have been started on another server. <a href="/shelf" data-nav>See your shelf</a> or start a new brief.</p></div>`;
}

const lastTool = () => [...state.session.turns].reverse().find((t) => t.role === 'tool');

function draw({ initial = false } = {}) {
  const s = state.session;
  if (!root || !$('#iv-pages', root)) return;
  const started = s.turns.find((t) => t.role === 'funder');
  const lt = lastTool();
  const p = lt?.progress;
  const doneKeys = new Set(s.turns.filter((t) => t.role === 'funder').map((t) => stageKey(t.stage)));
  $('#iv-cover', root).innerHTML = `
    <p class="kicker"><span class="acc">ThesisMap</span> · ${s.persona ? 'Demo persona · ' : ''}${esc(fmtDate(s.created_at))}</p>
    <h1 class="iv-title">Your giving thesis</h1>
    <p class="iv-dek">${started ? 'Notes towards your brief. Each answer is kept in your own words and becomes the opening pages of the document.' : 'A short interview of about eleven questions. Your answers, in your own words, become the opening pages of a brief: how you think AI goes wrong, where you depart from the standard argument, and the open funding asks most likely to produce the change you want.'}</p>
    ${!started && !state.demo ? '<p class="iv-or sans">Or <button type="button" class="linkish" id="iv-watch">watch a fictional funder answer</button> through the same interview, about a minute.</p>' : ''}
    <ol class="iv-steps" aria-label="Progress">${STAGE_ORDER.map((k) => `<li class="${doneKeys.has(k) ? 'done' : ''}${stageKey(s.stage) === k ? ' now' : ''}"><span>${esc({ goal: 'Aim', worry: 'Story', confirm: 'Models', crux: 'Cruxes', past: 'Lessons', money: 'Money', summary: 'Read-back', first_read: 'Sealed note' }[k])}</span></li>`).join('')}</ol>
    ${p && p.step > p.of ? '<p class="iv-progress label">Interview complete</p>' : p ? `<p class="iv-progress label">Question ${esc(p.step)} of ${esc(p.of)}${lt.card?.type === 'crux' ? ` · crux ${esc(lt.card.n)} of ${esc(lt.card.of)}` : ''} · any question can be skipped</p>` : ''}`;
  $('#iv-pages', root).innerHTML = pagesHtml(s);
  // A demo left part-way: offer to let the fictional funder carry on, beside the question where the reader is looking.
  const resume = started && s.persona && s.stage !== 'results' && !state.demo && !store.get(`thesismap.manual.${s.id}`)
    ? '<p class="iv-or iv-resume-note sans">The fictional funder stopped here. <span class="nowrap"><button type="button" class="linkish" id="iv-resume">Let them carry on</button>,</span> or answer the rest yourself (then they cannot carry on).</p>' : '';
  $('#iv-current', root).innerHTML = resume + currentHtml(s);
  const narrow = matchMedia('(max-width: 1100px)').matches;
  const nInf = s.inferences.filter((i) => i.kind !== 'reasoning_check').length;
  const wasOpen = $('#iv-inferences details', root)?.open;
  $('#iv-inferences', root).innerHTML = narrow && nInf ? `<details class="inf-fold"${wasOpen ? ' open' : ''}><summary class="sans small">Show the ${nInf} tool inference${nInf > 1 ? 's' : ''} so far</summary>${inferencesHtml(s)}</details>` : inferencesHtml(s);
  wireCurrent();
  if (!initial || started) {
    const cur = $('#iv-current', root);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => cur.scrollIntoView({ behavior: reduce || initial ? 'auto' : 'smooth', block: 'start' }));
  }
  if (!state.demo) $('#iv-input', root)?.focus({ preventScroll: true });
}

// ---------- the accumulating pages ----------
function pagesHtml(s) {
  const out = [];
  let lastSection = null;
  const turns = s.turns;
  const live = turns.length - 1;
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    if (t.role !== 'tool') continue;
    // The last tool turn is the live question, drawn separately.
    const answers = [];
    let j = i + 1;
    while (j < turns.length && turns[j].role === 'funder') { answers.push(turns[j]); j++; }
    if (!answers.length) continue;
    void live;
    const sec = SECTION[t.stage] || '';
    if (sec && sec !== lastSection) { out.push(`<h2 class="iv-section"><span class="n">${String(STAGE_ORDER.indexOf(stageKey(t.stage)) + 1).padStart(2, '0')}</span>${esc(sec)}</h2>`); lastSection = sec; }
    out.push(entryHtml(t, answers, s));
  }
  return out.join('');
}

// The lines the engine writes for a skip or a button press (src/elicitation.js); never the funder's words.
const ENGINE_LINES = new Set(['(skipped)', '(nothing to add)', '(no marks)', '(no constraints)', '(prefer not to say)', 'Looks right.']);
function entryHtml(t, answers, s) {
  const ans = answers.map((a) => {
    if (a.stage === 'confirm') return `<p class="iv-record">${esc(a.text)}</p>`;
    if (a.stage === 'first_read') return sealedHtml(s);
    // A button choice or a skip is not the funder's words: record it plainly, never as a quotation. Decided from the
    // session itself, not the text: typed words always become a statement; a crux button answer is a statement with
    // ref.choice; the engine's fixed lines for skips and "Looks right" have no statement at all.
    const st = s.statements.find((x) => x.turn_id === a.id);
    const when = esc(fmtTime(a.at || s.created_at));
    if (st?.ref?.choice) {
      const cp = choiceParts(st);
      return `${cp.label ? `<p class="iv-record"><span class="label">Chose</span> ${esc(cp.label)} <span class="faint">· from the options offered, ${when}</span></p>` : ''}${cp.typed ? `<blockquote class="pull"><p>${q(cp.typed)}</p><footer>You, ${when}</footer></blockquote>` : ''}`;
    }
    if (!st && ENGINE_LINES.has(a.text)) return /^\(.+\)$/.test(a.text)
      ? `<p class="iv-record">${esc(cap(a.text.slice(1, -1)))} <span class="faint">· ${when}</span></p>`
      : `<p class="iv-record"><span class="label">Chose</span> ${esc(a.text)} <span class="faint">· from the options offered, ${when}</span></p>`;
    return `<blockquote class="pull"><p>${q(a.text)}</p><footer>You, ${esc(fmtTime(a.at || s.created_at))}</footer></blockquote>`;
  }).join('');
  let pre = '';
  if (t.card?.type === 'crux') pre = cruxAside(t, false);
  else if (t.departure && t.sub === 'challenge') pre = departureAside(t);
  else if (t.card?.type === 'template_confirm') pre = `<div class="iv-q">${esc(t.text.replace(/^Tool inference:\s*/, ''))}</div>`;
  else pre = `<div class="iv-q">${ty(t.text)}</div>`;
  return `<div class="iv-entry">${pre}${ans}</div>`;
}

function cruxAside(t, live) {
  const c = t.card;
  return `<aside class="crux${live ? ' live' : ''}" aria-label="The standard argument">
    <p class="kicker">The standard argument · ${esc(c.template_name)}</p>
    <h3 class="crux-step">${esc(c.step_label)}</h3>
    <p class="crux-view">${ty(c.standard_view)}</p>
    <p class="crux-src"><span class="label">Who argues it</span> ${c.source ? `${link(c.source.url, curly(c.source.title))}${c.source.author ? ` — ${esc(c.source.author)}` : ''}` : 'ThesisMap library'}</p>
    <p class="crux-q"><span class="label">The crux</span> ${ty(c.question)}</p>
  </aside>${live && t.followup ? `<p class="iv-ask">${esc(t.followup)}</p>` : ''}`;
}

function departureAside(t) {
  const d = t.departure;
  const m = t.text.match(/^(.*?)(A known version of that position is:)\s*"?(.*?)"?\s*(\.|$)(.*)$/s);
  return `<aside class="crux depart" aria-label="A considered reply">
    <p class="kicker">A known challenge to the standard view</p>
    <p class="crux-view">${ty(d.view)}</p>
    <p class="crux-src"><span class="label">Who argues it</span> ${d.source ? `${link(d.source, d.source_title ? curly(d.source_title) : d.source)}${(() => { const r = state.library?.templateById?.[t.ref?.template]?.sources?.find((x) => x.url === d.source); return r?.author ? ` — ${esc(r.author)}` : ''; })()}` : '<span class="faint">No source is recorded for this challenge in the ThesisMap library.</span>'}</p>
    ${d.implication ? `<p class="crux-q"><span class="label">If that challenge is right</span> ${ty(d.implication)}</p>` : ''}
    ${!m ? `<p class="iv-q">${esc(t.text)}</p>` : ''}
  </aside>`;
}

function sealedHtml(s) {
  const fr = s.first_read;
  if (!fr) return '';
  return `<figure class="sealed is-sealed" aria-label="Your first read, sealed">
    <div class="seal" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10.5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></div>
    <p class="kicker">Sealed note · what you would fund today</p>
    <blockquote><p>${q(fr.text)}</p></blockquote>
    <figcaption>Sealed ${esc(fmtDateTime(fr.at))}, before the tool showed you any recommendation. It is locked and cannot be edited; the brief sets it against what the tool found.</figcaption>
  </figure>`;
}

// ---------- the live question ----------
function currentHtml(s) {
  const t = lastTool();
  if (!t) return '';
  if (s.stage === 'results') {
    return `<div class="iv-ready">
      <p class="kicker acc">Complete</p>
      <h2 class="iv-qbig">Your brief is ready.</h2>
      <p class="muted">It is assembled from your words and from ${esc(state.status?.data?.count ?? 'the')} open funding asks, ranked by a quality gate first and fit second.</p>
      <p><a class="btn primary" href="/brief/${esc(s.id)}" data-nav id="read-brief">Read your brief <span aria-hidden="true">→</span></a></p>
    </div>`;
  }
  let body = '';
  const kick = { goal: 'To begin', worry: 'The story', worry_more: 'The story, continued', confirm: 'Your threat models', crux: 'A crux', past: 'A lesson', grant_size: 'Money', budget: 'Money', constraints: 'Limits', summary: 'Read back', first_read: 'Before you read the brief' }[s.stage] || '';
  if (t.card?.type === 'crux') {
    body = `<p class="kicker acc">${esc(kick)} · ${esc(t.card.n)} of ${esc(t.card.of)}</p><p class="iv-lede">A step on which informed people disagree. Here is how it is usually argued.</p>${cruxAside(t, true)}`;
  } else if (t.departure && t.sub === 'challenge') {
    body = `<p class="kicker acc">A considered reply</p><p class="iv-lede">You depart from the standard argument here. Others have challenged it too; their case is below, so you can say how yours differs.</p>${departureAside(t)}<h2 class="iv-qbig">${ty(challengeQuestion(t.text))}</h2>`;
  } else if (t.card?.type === 'template_confirm') {
    body = `<p class="kicker acc">${esc(kick)}</p><h2 class="iv-qbig">Which of these fit how you think it goes wrong?</h2>${confirmHtml(t)}`;
  } else if (t.card?.type === 'summary') {
    body = `<p class="kicker acc">${esc(kick)}</p><h2 class="iv-qbig">${esc(t.text)}</h2>${summaryHtml(s)}`;
  } else if (s.stage === 'first_read') {
    return `<div class="sealed is-open">
      <div class="seal open" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10.5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.6-1.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></div>
      <p class="kicker acc">${esc(kick)} · a sealed note</p>
      <h2 class="iv-qbig">${esc(cap(t.text.replace(/^Before you see anything the tool suggests: /, '')))}</h2>
      <p class="muted iv-help">Write it before the tool shows you anything. Once sealed, the note is locked and the brief sets it beside what the tool found, so you can see where your judgement and the evidence part ways.</p>
      ${composer({ placeholder: 'Name projects, organisations or kinds of work, and roughly how much', button: 'Seal this note', chips: false })}
    </div>`;
  } else {
    body = `<p class="kicker acc">${esc(kick)}</p><h2 class="iv-qbig">${esc(t.text)}</h2>`;
  }
  if (t.hint) body += `<p class="iv-hint">${esc(t.hint)}</p>`;
  const chips = (t.chips || []);
  const showText = s.stage !== 'confirm';
  return `<div class="iv-live">${body}
    ${chips.length ? `<div class="chips" role="group" aria-label="Quick answers">${chips.map((c) => `<button type="button" class="chip" data-choice="${esc(c.choice)}">${ty(c.label)}</button>`).join('')}</div>` : ''}
    ${showText ? composer({ placeholder: chips.length ? 'Or say it in your own words…' : 'In your own words…', button: 'Send' }) : ''}
    <p class="iv-err" id="iv-err" role="alert"></p>
  </div>`;
}

function challengeQuestion(text) {
  const parts = text.split(/(?<=[.?!])\s+/);
  const qs = parts.filter((x) => x.endsWith('?'));
  return qs.length ? qs.join(' ') : parts.at(-1);
}

function composer({ placeholder, button }) {
  return `<form class="composer" id="iv-form" autocomplete="off">
    <label class="sr-only" for="iv-input">Your answer</label>
    <textarea id="iv-input" rows="3" placeholder="${esc(placeholder)}"></textarea>
    <div class="composer-row"><span class="faint small sans">Enter to send · Shift+Enter for a new line</span><button type="submit" class="btn primary" id="iv-send">${esc(button)} <span aria-hidden="true">↵</span></button></div>
  </form>`;
}

function confirmHtml(t) {
  return `<div class="tm-confirm">
    <div class="inference"><span class="label">Tool inference</span>Your view sounds closest to these standard threat models. Each shows the words of yours it rests on. Mark each one; you can reject any of them.</div>
    ${t.card.options.map((o) => `<div class="tm-opt" data-id="${esc(o.id)}">
      <div class="tm-head"><h3>${esc(o.name)}</h3><span class="tm-score sans" title="Match score ${Math.round(o.score * 100)}%">${o.score >= 0.75 ? 'close match' : o.score >= 0.5 ? 'partial match' : 'loose match'} to your words</span></div>
      <p class="tm-line">${ty(o.one_line || '')}</p>
      <p class="tm-words">${o.phrases.length ? `<span class="label">Rests on your words</span> ${o.phrases.map((p) => `<mark class="phrase">${q(p)}</mark>`).join(' ')}` : '<span class="faint">No direct overlap with your words.</span>'}</p>
      ${o.why ? `<p class="tm-why"><span class="label">Why (model)</span> ${esc(o.why)}</p>` : ''}
      <div class="seg" role="group" aria-label="Does ${esc(o.name)} fit?">${['fits', 'partly', 'no'].map((v) => `<button type="button" aria-pressed="${state.statuses[o.id] === v}" data-v="${v}">${{ fits: 'Fits', partly: 'Partly', no: 'Does not fit' }[v]}</button>`).join('')}</div>
    </div>`).join('')}
    <div class="tm-actions"><button type="button" class="btn primary" id="confirm-go">Continue <span aria-hidden="true">→</span></button><button type="button" class="btn quiet" id="confirm-own">None fit: use my own chain</button></div>
  </div>`;
}

const KIND = { goal: 'What you want to change', worry: 'How it goes wrong', crux: 'Your view on a step', crux_reason: 'Your reasoning', past_grants: 'Glad and regretted grants', grant_size: 'Grant size', budget: 'Budget', constraints: 'Constraints', correction: 'Your correction', first_read: 'Sealed note' };

function summaryHtml(s) {
  const qs = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<blockquote class="pull small"><p>${q(x.text)}</p></blockquote>`).join('');
  const m = s.funder.money;
  const c = s.funder.constraints || {};
  const tm = s.funder.templates.map((t) => `<li><b>${esc(tname(t.id))}</b>: ${esc(t.status.replace('_', ' '))}${Object.keys(t.steps).length ? `; positions on ${Object.keys(t.steps).length} step${Object.keys(t.steps).length > 1 ? 's' : ''}` : ''}</li>`).join('');
  return `<div class="readback">
    <p class="label">You want to change</p>${qs('goal')}
    <p class="label">How it goes wrong, in your words</p>${qs('worry')}
    <div class="inference"><span class="label">Tool inferences</span><ul>${tm}<li>Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); total budget ${money(m.total_budget)}</li>
    <li>Filters applied: ${esc((c.applied || []).join('; ') || 'none')}${c.not_applied?.length ? `; noted but not machine-applied: ${c.not_applied.map((x) => q(x)).join(' ')}` : ''}</li></ul></div>
  </div>`;
}

function inferencesHtml(s) {
  const list = s.inferences.filter((i) => i.kind !== 'reasoning_check');
  if (!list.length) return '<p class="faint small sans">None yet. They appear here as the tool reads your answers.</p>';
  const rejected = new Set(s.funder.templates.filter((t) => t.status === 'rejected').map((t) => t.id));
  const GROUPS = [['template_match', 'Threat models'], ['crux_stance', 'Your stance on each step'], ['money', 'Money'], ['constraints', 'Limits']];
  const known = new Set(GROUPS.map(([k]) => k));
  const item = (i) => {
    const rej = rejected.has(i.template) && i.kind === 'template_match';
    const text = String(i.text || '').replace(/^Read as:\s*/, '').replace(/^Applied as filters:\s*/, '');
    return `<div class="inference side-inf${rej ? ' rejected' : ''}">${rej ? '<span class="rej">You said this does not fit.</span> ' : ''}<span class="inf-t">${ty(cap(text))}</span>${i.phrases?.length ? `<br><span class="faint">On your words: ${i.phrases.map((p) => q(p)).join(', ')}</span>` : ''}</div>`;
  };
  return [...GROUPS, ['other', 'Other']].map(([k, label]) => {
    const g = list.filter((i) => (k === 'other' ? !known.has(i.kind) : i.kind === k));
    return g.length ? `<p class="inf-group label">${esc(label)}</p>${g.map(item).join('')}` : '';
  }).join('');
}

// ---------- events ----------
function wireCurrent() {
  $('#iv-watch', root)?.addEventListener('click', () => playDemo());
  $('#iv-resume', root)?.addEventListener('click', () => {
    // Never throw away what the reader has started typing.
    if ($('#iv-input', root)?.value.trim()) { const err = $('#iv-err', root); if (err) err.textContent = 'There is an answer in the box. Send it, or clear the box to let the fictional funder carry on.'; return; }
    playDemo({ resume: true });
  });
  const form = $('#iv-form', root);
  const input = $('#iv-input', root);
  // While the fictional funder is answering, the box is theirs: the reader's typing and clicks do nothing.
  if (input && state.demo) { input.readOnly = true; input.setAttribute('aria-label', 'The fictional funder is answering'); }
  form?.addEventListener('submit', (e) => { e.preventDefault(); if (state.demo) return; const t = input.value.trim(); if (t) send({ text: t }); else { const err = $('#iv-err', root); if (err) err.textContent = $('.chip', root) ? 'Write an answer, or choose one of the options above.' : 'Write an answer first; a sentence is plenty.'; } });
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  $$('.chip', root).forEach((b) => b.addEventListener('click', () => {
    // "Skip", "Nothing to add" and "Looks right" ignore the box, so never drop what the funder has typed there.
    if (['skip', 'ok'].includes(b.dataset.choice) && input?.value.trim()) {
      const err = $('#iv-err', root);
      if (err) err.textContent = `There is an answer in the box. Press Enter to send it, or clear the box to choose “${b.textContent.trim()}”.`;
      input.focus();
      return;
    }
    send({ choice: b.dataset.choice, text: input?.value || '' });
  }));
  $$('.tm-opt', root).forEach((el) => $$('.seg button', el).forEach((b) => b.addEventListener('click', () => {
    state.statuses[el.dataset.id] = b.dataset.v;
    $$('.seg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  })));
  $('#confirm-go', root)?.addEventListener('click', () => {
    const ids = $$('.tm-opt', root).map((el) => el.dataset.id);
    const missing = ids.filter((id) => !state.statuses[id]);
    if (missing.length) {
      $('#iv-err', root).textContent = missing.length === ids.length ? 'Mark each model as fits, partly or does not fit, or choose “None fit: use my own chain”.' : `Mark ${missing.length === 1 ? 'the remaining model' : `the remaining ${missing.length} models`} as well; a model left unmarked would be dropped.`;
      root.querySelector(`.tm-opt[data-id="${CSS.escape(missing[0])}"] .seg button`)?.focus();
      return;
    }
    send({ statuses: state.statuses });
  });
  // "None fit" means none: record every model shown as not fitting, so the record and what is used agree.
  $('#confirm-own', root)?.addEventListener('click', () => send({ choice: 'own_chain', statuses: Object.fromEntries($$('.tm-opt', root).map((el) => [el.dataset.id, 'no'])) }));
}

let sending = null; // the id of the session whose reply is in flight
// Returns true when the reply was recorded, so the demo can stop on a failure instead of retrying.
async function send(input) {
  if (!state.session || sending === state.session.id) return false;
  const mine = state.session.id;
  sending = mine;
  // The persona's script follows its own answers; once the reader has answered by hand it can no longer resume safely.
  if (!state.demo) store.set(`thesismap.manual.${state.session.id}`, '1');
  $$('#iv-current button, #iv-current textarea', root).forEach((b) => { b.disabled = true; });
  const live = root?.querySelector('.iv-live, .sealed.is-open');
  live?.classList.add('is-sending');
  live?.insertAdjacentHTML('beforeend', `<p class="iv-reading" role="status"><span class="rw-dot" aria-hidden="true"></span>${input.statuses ? 'Recording your choices' : state.status?.llm?.enabled ? 'Reading your answer' : 'Recording your answer'}…</p>`);
  try {
    const sid = state.session.id;
    const next = await api(`/api/sessions/${encodeURIComponent(sid)}/reply`, { method: 'POST', body: input });
    if (state.session?.id === sid) state.session = next; // keep the newest copy even if the reader has moved on
    if (location.pathname !== `/interview/${sid}`) return true;
    draw();
    return true;
  } catch (e) {
    $$('#iv-current button, #iv-current textarea', root).forEach((b) => { b.disabled = false; });
    root?.querySelector('.iv-reading')?.remove();
    root?.querySelector('.is-sending')?.classList.remove('is-sending');
    const err = $('#iv-err', root);
    if (err) err.textContent = `That did not go through: ${e.message}. Your answer is still in the box; try again.`;
    else toast(e.message);
    return false;
  } finally { if (sending === mine) sending = null; }
}

// ---------- demo persona: scripted answers typed through the same reply endpoint ----------
let demoRun = 0;
export function stopDemo() { demoRun++; state.demo = false; document.body.classList.remove('demo-running'); }
async function typeInto(text, alive = () => state.demo) {
  const el = $('#iv-input', root);
  if (!el) return;
  el.value = '';
  if (state.fast) { el.value = text; return; }
  for (let i = 0; i < text.length; i += 3) { if (!alive()) return; el.value = text.slice(0, i + 3); el.scrollTop = el.scrollHeight; await sleep(20); }
}
export async function playDemo({ resume = false } = {}) {
  if (state.demo) return;
  const run = ++demoRun;
  state.demo = true;
  document.body.classList.add('demo-running');
  const pace = state.fast ? 0.05 : 0.75; // about a minute at normal speed (it was 75 s; the demo has two minutes)
  let done = false;
  let sid = null;
  // Whatever happens (a failed request included), the run ends by stopping the demo and redrawing, so the reader's
  // own box and buttons never stay locked.
  try {
  if (resume && store.get(`thesismap.manual.${state.session?.id}`)) { toast('Someone has answered this interview by hand, so the fictional funder cannot carry on.'); return; }
  if (resume && state.session?.persona && location.pathname === `/interview/${state.session.id}`) { draw(); const cur = $('#iv-current', root); cur?.setAttribute('tabindex', '-1'); cur?.focus({ preventScroll: true }); } // the box is redrawn after each answer; the region persists
  else await newInterview('demo');
  if (run !== demoRun) return;
  sid = state.session.id;
  // The run is alive only while it is the current run and the reader is still on its interview.
  const alive = () => run === demoRun && state.demo && state.session?.id === sid && location.pathname === `/interview/${sid}`;
  let guard = 0;
  while (alive() && state.session.stage !== 'results' && guard++ < 40) {
    await sleep((state.session.stage === 'crux' ? 3400 : 1900) * pace);
    if (!alive()) break;
    const inp = await api(`/api/sessions/${encodeURIComponent(sid)}/persona-next`);
    if (inp.done || !alive()) break;
    if (state.session.stage === 'confirm') {
      for (const [id, v] of Object.entries(inp.statuses || {})) {
        state.statuses[id] = v;
        const el = root.querySelector(`.tm-opt[data-id="${CSS.escape(id)}"]`);
        el?.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === v)));
        await sleep(700 * pace);
      }
      await sleep(1600 * pace);
      if (!alive()) break;
      if (!(await send({ statuses: inp.statuses }))) break;
      continue;
    }
    if (inp.choice) {
      const chip = root.querySelector(`.chip[data-choice="${CSS.escape(inp.choice)}"]`);
      chip?.classList.add('pressed');
    }
    if (inp.text) await typeInto(inp.text, alive);
    if (!alive()) break;
    await sleep(800 * pace);
    if (!alive()) break;
    if (!(await send(inp))) break;
  }
  done = alive() && state.session.stage === 'results';
  } catch (e) {
    console.warn(e);
    toast(`The demo stopped: ${e.message}`);
  } finally {
    if (run === demoRun) {
      stopDemo();
      if (!done && sid && location.pathname === `/interview/${sid}`) draw();
    }
  }
  if (done) { await sleep(1200 * pace); if (location.pathname === `/interview/${sid}`) window.__navigate(`/brief/${sid}`); }
}
