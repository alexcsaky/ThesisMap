// Phone: the canvas becomes a guided, vertical version of the same structure. Same nodes, same order,
// same encodings (gate marker, fit bar, evidence meter, forks, empty ground), read top to bottom.
import { $, $$, esc, pct, clock, tmColour, KIND_LABEL, STANCE_SHORT, markText, passes } from './util.js';
import { GROUP_LABEL, optionSummary } from './layout.js';

export const isPhone = () => matchMedia('(max-width: 760px)').matches;

export function renderMobile(state, L, actions) {
  const host = $('#mobile');
  if (!host) return;
  const s = state.session;
  const words = L.nodes.filter((n) => n.kind === 'word' || n.kind === 'heading');
  const tms = L.nodes.filter((n) => n.kind === 'template');
  const opts = L.nodes.filter((n) => ['option', 'gap', 'firstread', 'sealed', 'terminal'].includes(n.kind)).sort((a, b) => (a.kind === 'firstread' ? -1 : b.kind === 'firstread' ? 1 : 0) || a.y - b.y);
  const sel = (id) => (state.selected === id ? ' sel' : '');
  const anchor = (id) => `mv-${String(id).replace(/[^a-z0-9]/gi, '-')}`;
  const dest = (sid) => {
    const t = L.byId[`x:${sid}`];
    if (!t) return '';
    const bits = [];
    if (t.count) bits.push(`${t.count} option${t.count === 1 ? '' : 's'}, ${passes(t.passing)} the gate`);
    if (t.gapHere) bits.push('empty ground');
    return `<button type="button" class="mv-dest" data-go="${anchor(t.id)}" style="--tm:${tmColour(t.template)}">→ ${esc(bits.join(' · '))}</button>`;
  };
  const sec = (n, title, sub, body) => `<section class="mv-sec" aria-labelledby="mv-h${n}"><div class="mv-head"><span class="mv-n">${n}</span><div><h2 id="mv-h${n}">${esc(title)}</h2><p>${esc(sub)}</p></div></div>${body}</section>`;
  // the phrases each threat model rests on, coloured by that model (same marks as on the desktop map)
  const kept = new Set(L.nodes.filter((n) => n.kind === 'template' && n.data.status !== 'rejected').map((n) => n.template));
  const phrasesFor = (sid) => (s.matches || []).filter((m) => kept.has(m.template)).flatMap((m) => (m.evidence || []).filter((e) => e.statement_id === sid).flatMap((e) => e.phrases.map((t) => ({ text: t, colour: tmColour(m.template) }))));
  const wordHtml = (list) => list.map((n) => (n.kind === 'heading'
    ? `<h3 class="mv-group">${esc(n.text)}</h3>`
    : `<button type="button" class="mv-word${sel(n.id)}" data-id="${esc(n.id)}"><span class="mv-k">${esc(n.st.kind === 'crux' || n.st.kind === 'crux_reason' ? KIND_LABEL[n.st.kind] : clock(n.st.at))}</span><span class="mv-said">${markText(n.st.text, phrasesFor(n.st.id))}</span></button>`)).join('');
  const wordsHtml = words.length ? wordHtml(words) : '<p class="empty">Your answers will appear here, word for word.</p>';
  // after results, keep the core of the argument (what they want to change, how it goes wrong) in view
  const coreEnd = words.findIndex((n) => n.kind === 'heading' && !/change|wrong/i.test(n.text));
  const core = coreEnd < 0 ? words : words.slice(0, coreEnd);
  const rest = coreEnd < 0 ? [] : words.slice(coreEnd);
  const tmHtml = tms.length ? tms.map((t) => {
    const d = t.data;
    const status = { candidate: `Tool inference · match ${pct(d.score)}%`, confirmed: 'You said it fits', partly: 'You said it partly fits', rejected: 'You said it does not fit', inferred_unconfirmed: 'Tool inference · unmarked' }[d.status] || d.status;
    return `<div class="mv-tm st-${esc(d.status)}${d.status === 'candidate' ? ' inferred' : ''}" style="--tm:${tmColour(d.template)}">
      <button type="button" class="mv-tm-h${sel(t.id)}" data-id="${esc(t.id)}"><span class="mv-k">${esc(d.template === 'own-chain' ? 'Your own chain' : status)}</span><b>${esc(d.text)}</b></button>
      ${t.steps?.length ? `<ol class="mv-stations">${t.steps.map((st) => `<li class="${st.disputed ? 'disputed' : ''}${st.focus ? ' focus' : ''}"><button type="button" class="mv-step${sel(st.id)}" data-id="${esc(st.id)}"><span class="mv-stn" aria-hidden="true"></span><span${st.own ? ' class="mv-own"' : ''}>${esc(st.own ? st.data.description || st.data.text : st.data.text)}${st.focus ? '<span class="mv-state">On the table now</span>' : st.data.state && st.data.state !== 'unanswered' ? `<span class="mv-state">${esc(STANCE_SHORT[st.data.state] || st.data.state)}</span>` : ''}</span></button>${dest(st.id)}</li>`).join('')}</ol>` : ''}
    </div>`;
  }).join('') : '<p class="empty">Threat models appear once you have told the story of how it goes wrong.</p>';
  const optHtml = opts.map((n) => {
    if (n.kind === 'sealed') return `<div class="mv-sealed"><b>${n.stage === 'first_read' ? 'Seal your first read to open this ground' : 'Funding options arrive here'}</b><span>${n.stage === 'first_read' ? 'Write what you would fund today below. Once sealed, it cannot be edited.' : 'once you have sealed your first read.'}</span>${state.status?.data?.count ? `<span class="muted">${state.status.data.count} open asks wait behind it</span>` : ''}</div>`;
    if (n.kind === 'terminal') return `<h3 id="${anchor(n.id)}" tabindex="-1" class="mv-group mv-term" style="--tm:${n.template ? tmColour(n.template) : 'var(--fail)'}">${esc(n.lines.join(' '))}<span>${n.count} option${n.count === 1 ? '' : 's'}${n.failedGroup ? ' · shown for contrast' : ` · ${passes(n.passing)} the gate`}${n.gapHere ? ' · empty ground here' : ''}</span></h3>`;
    if (n.kind === 'firstread') return `<button type="button" class="mv-fr${sel(n.id)}" data-id="${esc(n.id)}"><span class="mv-k">Your first read · sealed ${esc(clock(n.cmp.first_read.at))}</span><span class="mv-said it">${esc(n.cmp.first_read.text)}</span></button>`;
    if (n.kind === 'gap') return `<button type="button" class="mv-gap${sel(n.id)}" data-id="${esc(n.id)}"><span class="mv-k">Empty ground · ${esc(n.g.step_label)}</span><b>${esc(n.g.title)}</b><span class="muted">A plan and people to check</span></button>`;
    const r = n.r;
    const sm = optionSummary(r);
    const d = state.decisions[r.id];
    return `<button type="button" class="mv-opt ${n.passed ? 'pass' : 'fail'}${sel(n.id)}" data-id="${esc(n.id)}" style="--tm:${tmColour(r.fit.paths[0]?.template)}">
      <span class="mv-gate ${n.passed ? 'pass' : 'fail'}" aria-hidden="true">${n.passed ? '✓' : '✕'}</span>
      <span class="mv-o"><span class="mv-k">${n.rank ? `#${n.rank}` : 'Close fit'} · ${n.passed ? 'Passes gate' : 'Fails gate'}${(n.flags || []).flat().filter(([c]) => c === "lpr" || c === "res" || c === "loose").map(([, t]) => ` · ${esc(t)}`).join("")}${n.fallback ? ' · possibly low quality, only close match' : ''}${r.opportunity.private ? ' · your data · local' : ''}${d ? ` · you: ${esc(d.decision)}` : ''}</span>
      <b>${esc(r.opportunity.title)}</b>
      <span class="mv-meta"><span class="fit-mini"><span class="fm-k">Fit</span><span class="fm-bar"><span style="width:${pct(Math.min(1, r.fit.score))}%;background:var(--tm)"></span></span><span class="fm-n">${pct(r.fit.score)}</span></span><span>${sm.verified} verified · ${sm.supported} supported · ${sm.claimed} claimed</span><span>${esc(sm.ask)}</span></span></span></button>`;
  }).join('');
  const wordsBlock = state.view && rest.length ? `${wordHtml(core)}<details class="mv-fold"><summary>Show your other ${rest.filter((n) => n.kind === 'word').length} answers, word for word</summary>${wordHtml(rest)}</details>` : wordsHtml;
  const intro = !s.statements.length ? `<div class="mv-intro"><div class="intro-k">ThesisMap · Atlas</div><h2 class="mv-intro-t">A map from what you believe to what you could fund</h2><p>Answer in your own words below. Each answer becomes part of a route from your beliefs to real, open funding options.</p><button type="button" class="ghost sm" id="mv-demo">Watch a fictional funder go through it</button></div>` : '';
  host.innerHTML = intro + sec(1, 'Your words', 'Verbatim, as you wrote them', wordsBlock)
    + sec(2, 'Threat models and their steps', 'Tool inferences you confirm; forks where you depart', tmHtml)
    + sec(3, 'Funding options', state.view ? `${state.view.shortlist.length} shortlisted · gate first, then fit` : 'Sealed until your first read', optHtml);
  $$('[data-id]', host).forEach((b) => b.addEventListener('click', () => actions.node(b.dataset.id)));
  // during a crux, bring the step being argued into the strip of map above the question sheet
  const focusLi = host.querySelector('.mv-stations li.focus');
  if (focusLi) requestAnimationFrame(() => focusLi.scrollIntoView({ block: 'start' }));
  $('#mv-demo', host)?.addEventListener('click', () => document.getElementById('btn-demo').click());
  $$('[data-go]', host).forEach((b) => b.addEventListener('click', () => { const el = document.getElementById(b.dataset.go); if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); } }));
  void GROUP_LABEL; void s;
}
