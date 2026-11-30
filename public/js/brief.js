// The brief: "Your giving thesis", a typeset document assembled from the funder’s own words and the real data.
// Sections render as their data arrives; a section waiting for data shows a placeholder, never a half-built page.
import { $, $$, esc, ty, link, money, moneyFull, api, store, fmtDate, fmtShort, fmtDateTime, fmtTime, q, words, plural, cap, pct, labelTables, MARKS, glyph, choiceParts, curly } from './util.js';
import { state, tname } from './state.js';
import { renderMap } from './map.js';
import { profilesHtml, failedHtml, wireProfiles, decisionsFor } from './profile.js';
import { allocationHtml, wireAllocation } from './allocation.js';
import { gapsHtml, wireGaps } from './gaps.js';

// The track-record signals switched on in config/ranking.json, each named with its real status.
function trackSignals(g) {
  const on = g.track_record_signals || {};
  const say = {
    verified_prior_grant: 'a verified prior grant',
    platform_donations: `platform donations of at least ${money(g.min_platform_donations_usd)}`,
    public_endorsement: 'a named public endorsement',
    reliability_score: 'a passing external reliability score',
    hackathon_origin: 'a hackathon origin',
    delivered_past_project: 'a past grant with reports posted on the platform',
    research_supported_claim: 'a claim of published work, code, funding or an award that tool research supports, which counts here but is not called verified',
  };
  const list = Object.keys(say).filter((k) => on[k]).map((k) => say[k]);
  return list.length > 1 ? `${list.slice(0, -1).join('; ')}; or ${list[list.length - 1]}` : list[0] || 'none configured';
}

// ---------- references: every library source cited gets a number in section 9 ----------
export const refs = {
  list: [], byUrl: new Map(),
  reset() { this.list = []; this.byUrl = new Map(); },
  cite(src) {
    if (!src?.url) return '';
    let n = this.byUrl.get(src.url);
    if (!n) { this.list.push(src); n = this.list.length; this.byUrl.set(src.url, n); }
    return `<a class="cite" href="#ref-${n}" aria-label="Reference ${n}">${n}</a>`;
  },
};

const SECTIONS = [
  ['s1', 'What you told us'], ['s2', 'How you think AI goes wrong'], ['s3', 'Where you depart from the standard argument'],
  ['s4', 'The map'], ['s5', 'What you said you would fund'], ['s6', 'The shortlist'], ['s7', 'A possible allocation'],
  ['s8', 'What is missing'], ['s9', 'Method and sources'], ['appendix', 'Appendix: your decisions'],
];

const STATE_WORD = { agree: 'you accept', depart: 'you depart', partly: 'you partly accept', reject_framing: 'you reject the framing', reject: 'you reject the framing', emphasised: 'you stress this', unanswered: 'not asked' };
const STATE_MARK = { agree: glyph('verified'), depart: glyph('could not check'), partly: glyph('supported'), reject_framing: glyph('contradicted'), reject: glyph('contradicted'), emphasised: glyph('verified'), unanswered: '' };

let ctx = null; // { s, r, persona, config, evalData }

export async function renderBrief(main, id) {
  refs.reset();
  let s;
  const nav = main.dataset.nav;
  const stale = () => main.dataset.nav !== nav;
  try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); } catch { if (!stale()) main.innerHTML = missing(); return; }
  if (stale()) return;
  state.session = s;
  store.set('thesismap.session', id);
  if (!s.first_read) { main.innerHTML = unsealed(s); return; }
  ctx = { s, r: null, persona: null };
  const [persona, cfg] = await Promise.all([s.persona ? api('/api/persona').catch(() => null) : null, api('/api/config').catch(() => null)]);
  if (stale()) return;
  ctx.persona = persona; ctx.config = cfg;

  buildStepRefs(s);
  main.innerHTML = `<div class="brief view-in" id="brief">
    ${titlePage(s)}
    <div class="brief-grid">
      <nav class="rail" aria-label="Contents">
        <div class="rail-in">
          <p class="kicker">Contents</p>
          <ol class="rail-toc">${SECTIONS.map(([sid, t], i) => `<li><a href="#${sid}" data-sec="${sid}"><span class="n">${sid === 'appendix' ? 'A' : i + 1}</span>${esc(t)}</a></li>`).join('')}</ol>
          <div class="rail-decisions" id="rail-decisions"></div>
          <div class="rail-actions"><button type="button" class="btn small" id="btn-print"><span aria-hidden="true">⎙</span> Save as PDF</button><p class="print-tip">In the print dialog choose “Save as PDF” and turn off “Headers and footers”: the brief has its own.</p></div>
        </div>
      </nav>
      <article class="doc" id="doc">
        <section class="twomin" id="twomin" aria-label="In two minutes">${placeholder('Reading the open funding asks against your threat models')}</section>
        ${contentsBlock()}
        ${section('s1', 1, SECTIONS[0][1], s1(s))}
        ${section('s2', 2, SECTIONS[1][1], s2(s))}
        ${section('s3', 3, SECTIONS[2][1], s3(s))}
        ${section('s4', 4, SECTIONS[3][1], placeholder('Drawing the map'))}
        ${section('s5', 5, SECTIONS[4][1], s5(s, null))}
        ${section('s6', 6, SECTIONS[5][1], placeholder('Ranking options: quality gate first, then fit'))}
        ${section('s7', 7, SECTIONS[6][1], placeholder('Working out an allocation'))}
        ${section('s8', 8, SECTIONS[7][1], placeholder('Looking for gaps'))}
        ${section('s9', 9, SECTIONS[8][1], placeholder('Gathering method and sources'))}
        ${section('appendix', 'A', SECTIONS[9][1], '')}
        <p class="endmark" aria-hidden="true">◆</p>
        <p class="endnote sans">This brief was assembled by ThesisMap from your own words and public listings. It is a starting point for your judgement, not advice to fund. Every claim carries its status and source; check them before you decide.</p>
      </article>
    </div>
  </div>
  <div class="brief-bar" role="region" aria-label="Brief tools"><a href="#contents" class="bb-link">Contents</a><span class="bb-dec" id="bb-dec">No decisions yet</span><button type="button" class="btn small" id="btn-print-2">Save as PDF</button></div>
`;
  wireRail();
  $('#btn-print').addEventListener('click', () => window.print());
  $('#btn-print-2').addEventListener('click', () => window.print());
  setRunningHead(s);
  document.title = `Your giving thesis – ${ctx.persona ? `${ctx.persona.name} – ` : ""}${fmtDate(new Date()).replace(/\u00a0/g, ' ')}`; // plain spaces: Chrome names the PDF after the title

  // Results, config and evaluation arrive in parallel; each section fills as soon as it can.
  const [r, evalData] = await Promise.all([
    api(`/api/sessions/${encodeURIComponent(id)}/results`).catch((e) => ({ _error: e.message })),
    api('/api/eval').catch(() => null),
  ]);
  const config = ctx.config;
  if (r._error) { fillSec('s6', `<div class="warn-box"><strong>The shortlist could not be produced.</strong>${esc(r._error)}</div>`); return; }
  ctx.r = r; ctx.evalData = evalData;
  state.results = r;
  // The server records what was shown; refresh the session so the decision log is current.
  if (stale()) return;
  try { state.session = ctx.s = await api(`/api/sessions/${encodeURIComponent(id)}`); } catch { /* keep */ }
  if (stale()) return;

  $('#twomin').innerHTML = twoMinutes(ctx.s, r);
  const top = r.shortlist[0];
  const pf = r.portfolio;
  $('#tp-find').innerHTML = top ? `<span class="label">The finding</span> ${r.fallback_used ? 'No option that fits passed the quality gate; the closest fit' : 'The strongest fit that passes the quality gate'} is <a href="#${profileAnchor(top)}">${esc(top.opportunity.title)}</a>.${pf?.status === 'ok' ? ` One allocation: ${words(pf.items.length)} grants, ${money(pf.allocated)} of ${money(pf.budget)}.` : ''}` : '';
  fillSec('s4', s4(r));
  renderMap($('#map-figure'), r.map, ctx.s);
  fillSec('s3', s3(ctx.s));
  $('#s3-body')?.insertAdjacentHTML('beforeend', departureEffect(ctx.s, r));
  fillSec('s5', s5(ctx.s, r));
  fillSec('s6', s6(r));
  wireProfiles($('#s6'), ctx, refreshDecisions);
  fillSec('s7', allocationHtml(r.portfolio, ctx.s, r));
  wireAllocation($('#s7'));
  fillSec('s8', gapsHtml(r.gaps, ctx.s, state.status));
  wireGaps($('#s8'), ctx);
  fillSec('s9', s9(ctx.s, r, config, evalData));
  refreshDecisions();
  $('#brief').dataset.ready = 'true';
  document.body.dataset.briefReady = 'true';
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function missing() { document.title = 'Not found · ThesisMap'; return `<div class="companion view-in"><p class="kicker">Not found</p><h1 class="doc-title">That brief is not on this machine</h1><p><a href="/shelf" data-nav>See your shelf</a> or start a new brief.</p></div>`; }
function unsealed(s) {
  return `<div class="companion view-in"><p class="kicker">Not yet</p><h1 class="doc-title">The brief opens once your note is sealed</h1>
    <p>Before the tool shows you any recommendation, it asks what you would fund today and seals your answer. That interview is still open.</p>
    <p><a class="btn primary" href="/interview/${esc(s.id)}" data-nav>Return to the interview</a></p></div>`;
}

const placeholder = (note) => `<div class="ph" aria-busy="true"><span class="ph-note">${esc(note)}…</span><i></i><i></i><i></i><i></i></div>`;
function section(id, n, title, body) {
  return `<section class="sec" id="${id}" aria-labelledby="${id}-h">
    <header class="sec-head"><span class="sec-n">${n}</span><h2 id="${id}-h">${esc(title)}</h2></header>
    <div class="sec-body" id="${id}-body">${body}</div>
  </section>`;
}
function fillSec(id, html) { const el = $(`#${id}-body`); if (el) { el.innerHTML = html; el.classList.add('filled'); labelTables(el); } }
export const passage = (text, margin = '', cls = '') => `<div class="passage ${cls}"><div class="text">${text}</div><div class="margin">${margin}</div></div>`;

// ---------- title page ----------
function titlePage(s) {
  const goal = s.statements.find((x) => x.kind === 'goal');
  const who = ctx.persona ? `${esc(ctx.persona.name)}${/fictional/i.test(ctx.persona.name) ? '' : ' <span class="tag demo">fictional</span>'}` : 'You';
  const st = state.status;
  return `<header class="titlepage">
    <p class="tp-kicker kicker"><span class="acc">ThesisMap</span> · A briefing for one funder</p>
    <h1 class="tp-title">Your giving thesis</h1>
    <p class="tp-sub">How you think AI goes wrong, where you depart from the standard argument, and the open funding asks most likely to produce the change you want.</p>
    ${goal ? `<blockquote class="epigraph"><p>${q(goal.text)}</p><footer>${ctx.persona ? esc(ctx.persona.name) : 'You'}, in conversation, ${esc(fmtDate(goal.at))}</footer></blockquote>` : ''}
    <dl class="tp-meta">
      <div><dt>Prepared for</dt><dd>${who}</dd></div>
      <div><dt>Dated</dt><dd>${esc(fmtDate(new Date()))}</dd></div>
      <div><dt>Drawn from</dt><dd>${st ? `${esc(st.data.count)} open funding asks on Manifund and grantmaking.ai, fetched ${esc(fmtDate(st.data.generated_at))}` : 'public funding listings'}</dd></div>
      <div><dt>Budget</dt><dd>${s.funder.money.total_budget ? `${money(s.funder.money.total_budget)} this year` : 'Not stated'}${s.funder.money.typical_grant?.best ? `; typical grant ${money(s.funder.money.typical_grant.best)}` : ''}</dd></div>
    </dl>
    <p class="tp-find" id="tp-find"></p>
    <p class="tp-rev sans" id="tp-status">No decisions recorded yet.</p>
    <dl hidden>
    </dl>
  </header>`;
}
function setRunningHead(s) {
  const name = ctx.persona ? ctx.persona.name : 'one funder';
  const txt = `Your giving thesis · prepared for ${name} · ${fmtDate(new Date())}`.replace(/[\u0000-\u001f\u007f"\\]/g, '');
  let el = $('#print-head-style');
  if (!el) { el = document.createElement('style'); el.id = 'print-head-style'; document.head.appendChild(el); }
  el.textContent = `@media print { @page :left { @top-left { content: "${txt}"; } } @page :right { @top-right { content: "${txt}"; } } @page :first { @top-left { content: none; } @top-right { content: none; } } }`;
}

function contentsBlock() {
  return `<nav class="contents-block" id="contents" aria-label="Contents of this brief"><p class="kicker">Contents</p><ol>${SECTIONS.map(([sid, t], i) => `<li><a href="#${sid}"><span class="n">${sid === 'appendix' ? 'A' : i + 1}</span><span class="t">${esc(t)}</span></a></li>`).join('')}</ol></nav>`;
}

// ---------- in two minutes ----------
function twoMinutes(s, r) {
  const kept = s.funder.templates.filter((t) => t.status !== 'rejected');
  const departs = s.funder.templates.flatMap((t) => Object.entries(t.steps).filter(([, v]) => ['depart', 'partly', 'reject_framing', 'reject'].includes(v)).map(([k]) => ({ t, k })));
  const pf = r.portfolio;
  const top = r.shortlist.slice(0, 3);
  return `<p class="kicker">In two minutes</p>
    <figure class="funnel" aria-label="From all open asks to this shortlist">
      ${[[r.counts.total, 'open funding asks on Manifund and grantmaking.ai, read against your threat models'], [r.counts.close_matches, 'address a step in the way you think AI goes wrong'], [r.counts.passing_close, `of those pass the quality gate; ${r.counts.close_matches - r.counts.passing_close} do not, and the closest of those are listed with their reasons at the end of section 6`], [r.shortlist.length, 'are profiled in this brief, best fit first']].map(([n, cap], i) => `<div class="fn-row"><span class="fn-num num">${esc(n)}</span><span class="fn-body"><span class="fn-bar" style="--p:${(n / Math.max(1, r.counts.total)).toFixed(4)}"></span><span class="fn-cap">${esc(cap)}</span></span></div>`).join('')}
    </figure>
    <ul class="tm-points">
      <li>Your view rests on ${words(kept.length)} standard threat model${kept.length === 1 ? '' : 's'}: ${kept.map((t) => `<b>${esc(tname(t.id))}</b>${t.status === 'partly' ? ' (in part)' : ''}`).join(' and ')}. You depart from the usual argument on ${departs.length ? `${words(departs.length)} step${departs.length > 1 ? 's' : ''} (<a href="#s3">section 3</a>)` : 'no step'}.</li>
      ${r.fallback_used ? `<li class="warn-line"><b>No option that fits passed the quality gate.</b> The closest fits are profiled with a warning: possibly low quality, but the only close match.</li>` : ''}
      <li>${r.fallback_used ? 'The closest fits, none of which passed the gate' : 'The strongest fits that pass the gate'}: ${top.map((x, i) => `<a href="#${profileAnchor(x)}">${esc(x.opportunity.title)}</a>${i < top.length - 2 ? ', ' : i === top.length - 2 ? ' and ' : ''}`).join('')} (<a href="#s6">section 6</a>).</li>
      ${pf?.status === 'ok' ? `<li>One way to spend ${money(pf.budget)}: ${pf.items.length} grants totalling ${money(pf.allocated)}, leaving ${money(pf.remaining)} for what the shortlist does not cover. A starting point, not a recommendation (<a href="#s7">section 7</a>).</li>` : ''}
      ${r.comparison ? `<li>Your sealed note and the tool agree on ${r.comparison.agree.length ? r.comparison.agree.map((x) => esc(lowerFirst(x.name))).join(' and ') : 'no kind of work'}${r.comparison.tool_only.length ? `; the tool also suggests ${r.comparison.tool_only.map((x) => esc(lowerFirst(x.name))).join(' and ')}, which you did not name` : ''}${r.comparison.funder_only.length ? `; it ranks ${r.comparison.funder_only.map((x) => esc(lowerFirst(x.name))).join(' and ')} lower than you might expect` : ''} (<a href="#s5">section 5</a>).</li>` : ''}
      ${r.gaps?.length ? `<li>${cap(words(r.gaps.length))} kind${r.gaps.length > 1 ? 's' : ''} of work that steps in your threat models call for ${r.gaps.length > 1 ? 'have' : 'has'} little or no open funding ask that passes the gate (<a href="#s8">section 8</a>).</li>` : ''}
    </ul>`;
}
export const stepAnchor = (t, st) => `step-${String(t)}-${String(st)}`.replace(/[^a-zA-Z0-9-]+/g, '-');
// Lower-case a kind of work for running text, keeping acronyms ("AI control").
const lowerFirst = (t) => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
export const profileAnchor = (x) => `p-${x.id.replace(/[^a-zA-Z0-9]+/g, '-')}`;

// ---------- 1. What you told us ----------
const GROUPS = [
  ['goal', 'What you want to change'], ['worry', 'How you think it goes wrong'], ['crux', 'On the steps you were asked about'], ['crux_reason', 'Your reasons, where you depart'],
  ['past_grants', 'A grant you would be glad of, and one you would regret'], ['grant_size', 'What you give'], ['budget', 'Your budget'], ['constraints', 'What you will not fund'], ['correction', 'Your corrections'],
];
let lastTime = null;
function s1(s) {
  shownInf = new Set();
  lastTime = null;
  const intro = passage(`<p class="lede">Everything in this brief begins with what you said. Your statements are reproduced exactly as you gave them, without tidying. Where the tool has read something into them, it says so in the margin, labelled as a tool inference.</p>`);
  const blocks = GROUPS.map(([k, label]) => {
    const st = s.statements.filter((x) => x.kind === k);
    if (!st.length) return '';
    const inf = marginInferences(s, st);
    return passage(`<h3 class="sub">${esc(label)}</h3>${st.map((x, xi) => (x.ref?.choice
      ? `<p class="chosen sans"><span class="label">Chose</span> ${esc(choiceParts(x).label || x.text)}${x.ref?.step && state.stepRefs?.[`${x.ref.template}:${x.ref.step}`] ? ` <span class="faint">on <a href="#${state.stepRefs[`${x.ref.template}:${x.ref.step}`].id}">${esc(state.stepRefs[`${x.ref.template}:${x.ref.step}`].label)}</a></span>` : x.ref?.template ? ` <span class="faint">on ${esc(tname(x.ref.template))}</span>` : ''} <span class="faint">· from the options offered, ${esc(fmtTime(x.at))}</span></p>${choiceParts(x).typed ? `<blockquote class="pull"><p>${q(choiceParts(x).typed)}</p></blockquote>` : ''}`
      : `<blockquote class="pull"><p>${q(x.text)}</p>${(() => { const t = fmtTime(x.at); const shown = t !== lastTime; lastTime = t; const bits = [shown ? esc(t) : '', x.ref?.template ? `on ${esc(tname(x.ref.template))}` : ''].filter(Boolean); return bits.length ? `<footer>${bits.join(' · ')}</footer>` : ''; })()}</blockquote>`)).join('')}`, inf);
  }).join('');
  return intro + blocks;
}
let shownInf = new Set();
function marginInferences(s, sts) {
  const ids = new Set(sts.map((x) => x.id));
  const rejected = new Set(s.funder.templates.filter((t) => t.status === 'rejected').map((t) => t.id));
  const inf = s.inferences.filter((i) => i.kind !== 'reasoning_check' && (i.basis || []).some((b) => ids.has(b)) && !shownInf.has(i.text) && shownInf.add(i.text));
  const money1 = sts.some((x) => x.kind === 'grant_size' || x.kind === 'budget');
  const m = s.funder.money;
  const out = inf.map((i) => `<div class="inference${rejected.has(i.template) ? ' rejected' : ''}"><span class="label">${esc(i.label)}${rejected.has(i.template) ? ' · set aside' : ''}</span><span class="inf-t">${ty(i.text)}</span>${i.phrases?.length ? ` <span class="faint">On: ${i.phrases.map((p) => q(p)).join(', ')}.</span>` : ''}</div>`);
  if (money1 && !inf.length && sts[0].kind === 'grant_size') out.push(`<div class="inference"><span class="label">Tool inference</span>Read as a typical grant of ${money(m.typical_grant?.best)}, range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}.</div>`);
  if (money1 && !inf.length && sts[0].kind === 'budget') out.push(`<div class="inference"><span class="label">Tool inference</span>Read as a total budget of ${money(m.total_budget)}.</div>`);
  if (!inf.length && sts[0].kind === 'constraints') { const c = s.funder.constraints || {}; out.push(`<div class="inference"><span class="label">Tool inference</span>Filters applied: ${esc((c.applied || []).join('; ') || 'none')}.${c.not_applied?.length ? ` Noted but not applied by machine: ${c.not_applied.map((x) => q(x)).join(', ')}.` : ''}</div>`); }
  return out.join('');
}

// ---------- 2. How you think AI goes wrong ----------
function s2(s) {
  const lib = state.library;
  const kept = s.funder.templates.filter((t) => t.status !== 'rejected');
  const rejected = s.funder.templates.filter((t) => t.status === 'rejected');
  const intro = passage(`<p class="lede">Your view matches ${words(kept.length)} of the ${words(lib.templates.length)} threat models in the ThesisMap library. Each is set out below as its standard argument, step by step, with your position on each step you were asked about. The steps are what the options in this brief are matched against.</p>`,
    rejected.length ? `<div class="inference"><span class="label">Set aside</span>You said ${rejected.map((t) => `<b>${esc(tname(t.id))}</b>`).join(', ')} does not fit, so it carries no weight.</div>` : '');
  buildStepRefs(s);
  const body = kept.map((ft, ti) => {
    const t = lib.templateById[ft.id];
    if (!t) return passage(`<h3 class="sub">${esc(tname(ft.id))}</h3><p>Your own chain of reasoning.</p>`);
    const inf = s.inferences.find((i) => i.kind === 'template_match' && i.template === ft.id);
    const primary = (t.sources || []).filter((x) => x.role === 'primary');
    const steps = t.steps.map((st) => {
      const pos = ft.steps[st.id] || 'unanswered';
      return `<li class="arg-step st-${esc(pos)}" id="${stepAnchor(ft.id, st.id)}"><div class="arg-h"><span class="arg-label">${esc(st.label)}</span>${pos !== 'unanswered' ? `<span class="arg-pos"><span aria-hidden="true">${STATE_MARK[pos] || '·'}</span> ${esc(STATE_WORD[pos] || pos)}</span>` : ''}</div><p>${ty(st.description)}</p></li>`;
    }).join('');
    const margin = `${inf ? `<div class="inference"><span class="label">Tool inference</span>${ty(inf.text)}${inf.phrases?.length ? ` It rests on your words ${inf.phrases.map((p) => q(p)).join(', ')}.` : ''}</div>` : ''}
      <div class="m-note"><span class="label">You said</span>${ft.status === 'confirmed' ? 'This fits.' : ft.status === 'partly' ? 'This partly fits. It carries less weight in the ranking.' : esc(ft.status)}</div>
      ${(t.sources || []).length ? `<div class="m-note"><span class="label">Sources</span>${t.sources.map((x) => `${refs.cite(x)} ${esc(x.author ? x.author.split(',')[0] : x.publisher || '')}${x.year ? `, ${esc(x.year)}` : ''}${x.role && x.role !== 'primary' ? ` <span class="faint">(${esc(x.role)})</span>` : ''}`).join('<br>')}</div>` : ''}`;
    return passage(`<h3 class="sub"><span class="subn">2.${ti + 1}</span> ${esc(t.name)}</h3>
      <p class="standfirst">${ty(t.one_line)}</p>
      <p>${ty(t.summary)} ${primary.map((x) => refs.cite(x)).filter(Boolean).join('<span class="cite-sep" aria-hidden="true">,</span>')}</p>
      <p class="label arg-kicker">The argument, step by step</p>
      <ol class="argument">${steps}</ol>`, margin);
  }).join('');
  return intro + body;
}

// Step numbers for cross-references (§2.1, step 3), built before any section renders.
function buildStepRefs(s) {
  const lib = state.library;
  state.stepRefs = {};
  s.funder.templates.filter((t) => t.status !== 'rejected').forEach((ft, ti) => (lib.templateById[ft.id]?.steps || []).forEach((st, si) => { state.stepRefs[`${ft.id}:${st.id}`] = { id: stepAnchor(ft.id, st.id), label: `§2.${ti + 1}, step ${si + 1}` }; }));
}

// ---------- 3. Where you depart ----------
function departureMap(s) {
  const out = {};
  let last = null;
  for (const t of s.turns) {
    if (t.card?.type === 'crux') last = `${t.card.template}:${t.card.step}`;
    if (t.departure && last) out[last] = t.departure;
  }
  return out;
}
function s3(s) {
  const lib = state.library;
  const deps = departureMap(s);
  const items = [];
  const agreed = [];
  for (const ft of s.funder.templates) {
    const t = lib.templateById[ft.id];
    if (!t) continue;
    for (const [stepId, pos] of Object.entries(ft.steps)) {
      const step = t.steps.find((x) => x.id === stepId);
      const crux = (t.cruxes || []).find((c) => c.step === stepId);
      // Stressing a step is accepting it, not departing from it.
      if (pos === 'agree' || pos === 'emphasised') { agreed.push(`${esc(step?.label || stepId)} <span class="faint">(${esc(t.name)}${pos === 'emphasised' ? '; you stress this' : ''})</span>`); continue; }
      const sts = s.statements.filter((x) => x.ref?.template === ft.id && x.ref?.step === stepId);
      items.push({ t, step, crux, pos, sts, dep: deps[`${ft.id}:${stepId}`] });
    }
  }
  if (!items.length) return passage(`<p class="lede">You accepted the standard argument on every step you were asked about${agreed.length ? `: ${agreed.join('; ')}` : ''}. Nothing here changes the weights.</p>`);
  const intro = passage(`<p class="lede">You were asked about the cruxes of your threat models: the steps on which informed people disagree. On ${words(items.length)} of them you depart from the standard argument. Each is set out with the standard view and its source, your stance in your own words, and what follows for funding.</p>${agreed.length ? `<p class="muted small sans">You accepted the standard argument on: ${agreed.join('; ')}.</p>` : ''}`);
  return intro + items.map((it, i) => {
    const stdSrc = it.crux?.standard_source ? (it.t.sources || []).find((x) => x.url === it.crux.standard_source) || { url: it.crux.standard_source, title: it.crux.standard_source } : null;
    // The challenge's source: the library's full record (author, year) where there is one, so the reader sees who argues it.
    const depSrc = it.dep?.source ? (it.t.sources || []).find((x) => x.url === it.dep.source) || { url: it.dep.source, title: it.dep.source_title || it.dep.source } : null;
    const weight = ctx?.config?.fit?.step_weight?.[it.pos];
    return passage(`<h3 class="sub"><span class="subn">3.${i + 1}</span> ${esc(it.step?.label || '')}</h3>
      <p class="faint small sans">${esc(it.t.name)}${it.crux ? ` · the crux: ${ty(it.crux.question)}` : ''}</p>
      <div class="dep-grid">
        <div class="dep-col"><p class="label">The standard view</p><p>${ty(it.crux?.standard_view || it.step?.description || '')} ${stdSrc ? refs.cite(stdSrc) : ''}</p></div>
        <div class="dep-col yours"><p class="label">Your stance</p>${it.sts.map((x) => { const cp = choiceParts(x); return `${x.ref?.choice && cp.label ? `<p class="chosen sans"><span class="label">Chose</span> ${esc(cp.label)}</p>` : ''}${!x.ref?.choice || cp.typed ? `<blockquote class="pull small"><p>${q(x.ref?.choice ? cp.typed : x.text)}</p></blockquote>` : ''}`; }).join('') || `<p>${esc(STATE_WORD[it.pos])}</p>`}</div>
      </div>
      ${it.dep ? `<p class="dep-follow"><span class="label">If that challenge is right</span> ${ty(it.dep.implication || '')}</p>` : ''}
      ${optionsForStep(it.t.id, it.step?.id)}`,
      `<div class="m-note"><span class="label">Your position</span><span aria-hidden="true">${STATE_MARK[it.pos] || ''}</span> ${esc(cap(STATE_WORD[it.pos] || it.pos))}.</div>
       ${it.dep ? `<div class="m-note"><span class="label">A known challenge</span>${ty(it.dep.view)}${depSrc?.author ? ` <span class="faint">— ${esc(depSrc.author.split(',')[0])}${depSrc.year ? `, ${esc(depSrc.year)}` : ''}</span>` : ''} ${depSrc ? refs.cite(depSrc) : '<span class="faint">(no source recorded in the library)</span>'}</div>` : ''}
       <div class="inference"><span class="label">How the tool uses this</span>Options addressing this step are weighted ${weight != null ? `×${esc(weight)}` : 'down'} rather than ×1 when ranked for fit.</div>`);
  }).join('');
}

// Shortlisted options whose fit runs through a step (once results have arrived).
function optionsForStep(tid, sid) {
  const r = ctx?.r;
  if (!r || !sid) return '';
  const hits = r.shortlist.map((x, i) => ({ x, i })).filter(({ x }) => x.fit.paths.some((p) => p.template === tid && p.step === sid));
  const ref = state.stepRefs[`${tid}:${sid}`];
  return `<p class="dep-opts sans small"><span class="label">In this brief</span> ${hits.length ? `${hits.length === 1 ? 'One option addresses' : `${hits.length} options address`} this step: ${hits.map(({ x, i }) => `<a href="#${profileAnchor(x)}" title="${esc(x.opportunity.title)}">6.${i + 1}</a>`).join(', ')}.` : 'No shortlisted option addresses this step; see <a href="#s8">what is missing</a>.'}${ref ? ` The argument: <a href="#${ref.id}">${esc(ref.label)}</a>.` : ''}</p>`;
}

// What the departures did to the ranking, computed from the fit paths: which options rest mainly on a disputed step.
function departureEffect(s, r) {
  const disputed = new Set();
  for (const ft of s.funder.templates) for (const [st, pos] of Object.entries(ft.steps)) if (['depart', 'partly', 'reject_framing', 'reject'].includes(pos)) disputed.add(`${ft.id}:${st}`);
  if (!disputed.size) return '';
  const top = r.shortlist.slice(0, 5);
  const resting = r.shortlist.map((x, i) => ({ x, i })).filter(({ x }) => x.fit.paths[0] && disputed.has(`${x.fit.paths[0].template}:${x.fit.paths[0].step}`));
  const topResting = resting.filter(({ i }) => i < 5);
  const text = !resting.length
    ? `None of the ${r.shortlist.length} options rests mainly on a step you dispute: their strongest paths run through steps you accept or were not asked about. Your departures lower the weight of some secondary paths, so they move the ranking only at the margins.`
    : `${resting.length === 1 ? 'One option rests' : `${cap(words(resting.length))} options rest`} mainly on a step you dispute (${resting.map(({ x, i }) => `<a href="#${profileAnchor(x)}">6.${i + 1}</a>`).join(', ')}), and ${topResting.length ? `${words(topResting.length)} of ${topResting.length === 1 ? 'them is' : 'them are'} in the top five` : 'none is in the top five'}: your departures weight ${resting.length === 1 ? 'it' : 'them'} down, so if you are wrong to depart, ${resting.length === 1 ? 'it would' : 'they would'} rank higher.`;
  void top;
  return passage(`<h3 class="sub">What your departures do to the shortlist</h3><p>${text}</p>`, `<div class="inference"><span class="label">Tool inference</span>Computed from each option’s strongest path to your threat models.</div>`);
}

// ---------- 4. The map ----------
function s4(r) {
  const n = r.map.nodes.reduce((a, x) => ((a[x.kind] = (a[x.kind] || 0) + 1), a), {});
  return passage(`<p class="lede">The map traces every option back to your words: your statements, the threat models they resemble, the steps of each argument, and the open options that address those steps. <span class="screen-only wide-only">Select any node to trace its paths and list the profiles it leads to.</span><span class="screen-only narrow-only">On a small screen the map is set as an outline: each threat model, its steps, and the options that address them.</span></p>`, '', 'tight') +
    `<figure class="figure wide map-fig" id="fig-1">
      <p class="map-key sans" aria-label="Key to the map"><span><svg width="26" height="8" aria-hidden="true"><path d="M1 4h24" stroke="var(--accent)" stroke-width="1.6"/></svg>your words match a threat model</span><span><svg width="26" height="8" aria-hidden="true"><path d="M1 4h24" stroke="var(--ink-3)" stroke-width="1"/></svg>a step in its argument</span><span><svg width="26" height="8" aria-hidden="true"><path d="M1 4h24" stroke="var(--ink-3)" stroke-dasharray="2 3"/></svg>your stance on a step</span><span><svg width="22" height="12" aria-hidden="true"><rect x="1" y="1" width="20" height="10" rx="1" fill="none" stroke="var(--accent)" stroke-dasharray="3 2"/></svg>a step you dispute</span><span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.6" fill="var(--ink)"/></svg>passed the gate</span><span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.6" fill="none" stroke="var(--fail)" stroke-width="1.4"/></svg>failed it</span></p>
      <div class="map-wrap" id="map-figure" tabindex="-1"></div>
      <figcaption><span class="fig-n">Figure 1.</span> From your words to open funding options. ${n.belief || 0} statements, ${n.template || 0} threat models, ${n.step || 0} steps and the top ${n.option || 0} options (the map shows the top ${n.option || 0} of the ${r.shortlist.length} profiled). Your words are quoted exactly; steps you dispute are dashed; options drawn hollow failed the quality gate. The numbers under each step are the options that address it<span class="screen-only">; select any node to draw its paths</span>.</figcaption>
      <div class="map-trace" id="map-trace" aria-live="polite"></div>
    </figure>`;
}

// ---------- 5. What you said you would fund ----------
function s5(s, r) {
  const fr = s.first_read;
  const sealed = `<figure class="sealed is-sealed in-brief"><div class="seal" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10.5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></div>
    <p class="kicker">Sealed note · ${esc(fmtDateTime(fr.at))}</p>
    <blockquote><p>${q(fr.text)}</p></blockquote>
    <figcaption>Written and sealed before the tool showed you any recommendation. It is locked; it cannot be edited.</figcaption></figure>`;
  if (!r) return passage(sealed) + placeholder('Setting your note against what the tool found');
  const c = r.comparison;
  const li = (arr, why) => (arr.length ? `<ul class="cmp-list">${arr.map((x) => `<li><b>${esc(x.name)}</b>${x.tool_options ? ` <br><span class="faint">${esc(x.tool_options)} on the shortlist</span>` : ''}${why && x.why ? `<br><span class="muted small">${esc(x.why)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="faint small sans">None.</p>');
  return passage(sealed, `<div class="m-note"><span class="label">Why it is sealed</span>A first read written before seeing any ranking is the only honest baseline for judging what the tool adds. The evaluation pages use it to measure where funders and the tool part ways.</div>`) +
    passage(`<h3 class="sub">Set against what the tool found</h3>
      <div class="cmp">
        <div class="cmp-col"><p class="label">In both</p>${li(c.agree)}</div>
        <div class="cmp-col"><p class="label">Only the tool suggests</p>${li(c.tool_only, false)}</div>
        <div class="cmp-col"><p class="label">Only you named</p>${li(c.funder_only, true)}</div>
      </div>
      ${c.named.length ? `<p class="label" style="margin-top:1rem">Projects you named</p><ul class="cmp-list">${c.named.map((n) => `<li><b>${esc(n.title)}</b> <span class="faint">(matched on ${esc(n.matched_on)})</span>: ${esc(n.why)}</li>`).join('')}</ul>` : '<p class="muted small sans">No specific open listing matched a project or organisation you named.</p>'}`,
      `${c.amount_note ? `<div class="inference"><span class="label">Tool inference</span>${esc(c.amount_note)}</div>` : ''}
       ${c.tool_only.length ? `<div class="m-note"><span class="label">Worth a second look</span>${c.tool_only.map((x) => esc(x.name)).join(', ')}: work you did not name that addresses a step in your threat models.</div>` : ''}`);
}

// ---------- 6. The shortlist ----------
function s6(r) {
  const c = r.counts;
  const intro = passage(`<p class="lede">Of ${esc(c.total)} open funding asks, ${esc(c.close_matches)} address a step in your threat models closely enough to consider. ${esc(c.passing_close)} of those pass the quality gate. The ${r.shortlist.length} below are the best fits among them${r.fallback_used ? ', with a warning: none of them passed the gate' : ''}.</p>
    <p>Each profile puts the <b>quality gate</b> first: a pass or a fail, check by check, because a good idea from a team that cannot use the money well is not fundable. <b>Fit</b> follows separately, with the path from the option back to your words. Then come the applicant’s claims, each with a status mark and a numbered note to its source.</p>
    <div class="legend-marks" role="group" aria-label="Key to status marks">
      <span class="label">Key</span>
      ${[['verified', 'verified: a platform record'], ['claimed', 'claimed by applicant'], ['supported', 'supported by tool research'], ['partly supported', 'partly supported'], ['contradicted', 'contradicted'], ['not found', 'not found'], ['could not check', 'could not check']].map(([k, l]) => `<span class="mark ${MARKS[k].cls}">${glyph(k)}<span class="lbl">${l}</span></span>`).join('')}
    </div>`, `<div class="m-note screen-only"><span class="label">Using the margin</span>Select a note number to open its evidence here. Record a decision on any option (fund, maybe or pass) and it appears in the allocation and in the appendix.</div>`);
  const fb = r.fallback_used ? `<div class="warn-box fallback-warn" role="note"><strong>No option that fits passed the quality gate.</strong>These are the closest fits, flagged: possibly low quality, but the only close match. Read each gate result before relying on any of them.</div>` : '';
  return intro + fb + profilesHtml(r.shortlist, ctx.s) + restTable(r.shortlist.slice(5)) + failedHtml(r.gate_failed_close);
}

// Print edition: options 6 onwards as one line each (the full profiles stay on screen).
function restTable(rest) {
  if (!rest.length) return '';
  const row = (x, i) => {
    const o = x.opportunity, sig = o.signals || {};
    const ver = [...(sig.prior_grants || []), ...(sig.platform_funding || []), ...(sig.endorsements || [])].filter((v) => v.status === 'verified').length;
    const t = x.research?.claims?.tally || {};
    return `<tr><td class="num">6.${i + 6}</td><td>${link(o.source_url, o.title)}<br><span class="faint small">${esc(o.source_label)}${x.fit.paths[0] ? ` · ${esc(x.fit.paths[0].step_label)}` : ''}</span></td><td class="num r">${money(o.amount?.min)}</td><td>${x.gate.passed ? '✓ passed' : '✗ failed'}</td><td class="num r">${Math.round(x.fit.score * 100)}</td><td>${esc(ver)} verified · ${esc(Number(t.supported) || 0)} supported and ${esc(Number(t['partly supported']) || 0)} partly supported by tool research</td></tr>`;
  };
  return `<div class="print-only print-rest"><h3 class="sub">Options 6.6 to 6.${rest.length + 5}, in brief</h3>
    <p class="small">The full profiles, with every claim, status mark and source, are in the brief on screen.</p>
    <table class="data"><thead><tr><th>#</th><th>Option and the step it addresses</th><th class="r">Asks from</th><th>Quality gate</th><th class="r">Fit</th><th>Evidence beyond the applicant’s word</th></tr></thead><tbody>${rest.map(row).join('')}</tbody></table></div>`;
}

// The engine describes the allocation in plain ASCII; set its exponent as a superscript and say what it means.
function formula(text) {
  let note = '';
  const out = ty(text).replace(/([\d.]+)\^\(([^)]+)\)/, (m, base, what) => { note = ` Here <i>n</i> is the number of ${what.replace(/^grants/, 'grants')}.`; return `${base}<sup><i>n</i></sup>`; });
  return out.replace(/^Greedy allocation: /, 'Grants are added one at a time, best value first, where ') + note;
}

// ---------- 9. Method and sources ----------
function s9(s, r, config, ev) {
  const g = config?.gate || {};
  const f = config?.fit || {};
  const st = state.status;
  const b = ev?.backtest;
  const pv = b?.fisher || b?.p_values || b?.significance;
  const rate = (x) => (x?.rate != null ? `${Math.round(x.rate * 100)}%` : '—');
  const dataSrc = [
    { url: st?.data?.sources?.manifund?.docs || 'https://manifund.org/docs', title: 'Manifund public API: open proposals', publisher: 'Manifund', note: `${st?.data?.sources?.manifund?.count ?? 0} AI safety proposals` },
    { url: st?.data?.sources?.grantmaking_ai?.docs || 'https://app.grantmaking.ai/resources/api', title: 'grantmaking.ai public API: funding asks and third-party grant records', publisher: 'grantmaking.ai', note: `${st?.data?.sources?.grantmaking_ai?.count ?? 0} funding asks` },
    { url: 'https://docs.openalex.org/', title: 'OpenAlex: scholarly works, used to test whether a gap is real', publisher: 'OurResearch' },
  ];
  const dataCites = dataSrc.map((x) => refs.cite(x));
  const method = passage(`<h3 class="sub">The quality gate</h3>
      <p>An option passes only if no applicable check fails. The checks: the ask is specified; an unproven team asks for no more than ${money(g.max_ask_without_verified_record_usd)}; an ask is at most ${esc(g.max_ask_to_largest_verified_funding_ratio ?? '—')} times the largest verified funding; at least ${esc(g.min_verified_track_record_signals ?? 1)} track-record signal${(g.min_verified_track_record_signals ?? 1) > 1 ? 's' : ''} (${trackSignals(g)}). Asks of ${money(g.small_ask_without_record_usd)} or less pass the track-record check without a record, still labelled “little public record”. Unknown results count as ${esc(g.unknown_is || 'fail')}.</p>
      <h3 class="sub">Fit</h3>
      <p>Among options that pass, fit measures how directly an option addresses the steps of your threat models, weighted by your stance on each step (accept ×${esc(f.step_weight?.agree ?? 1)}, partly ×${esc(f.step_weight?.partly ?? '—')}, depart ×${esc(f.step_weight?.depart ?? '—')}) and by how well each model fits you (confirmed ×${esc(f.template_weight?.confirmed ?? 1)}, partly ×${esc(f.template_weight?.partly ?? '—')}). It is then adjusted for size: how well your typical grant matches the ask (weight ${esc(f.size_weight ?? '—')}). Gate and fit are never combined into one number.</p>
      ${r.portfolio?.method ? `<h3 class="sub">The allocation</h3><p>${formula(r.portfolio.method)}</p>` : ''}
      <h3 class="sub">Where the data came from</h3>
      <p>Listings come from the official, documented public APIs of Manifund ${dataCites[0]} and grantmaking.ai ${dataCites[1]}, fetched ${esc(fmtDateTime(st?.data?.generated_at))}. ${esc(st?.data?.count ?? '')} open asks after merging duplicates. Everything an applicant writes is treated as a claim; only platform records (money moved, third-party grants with a source, named public endorsements) are marked verified. Tool research uses public APIs first and is never called verified. Gap evidence searches OpenAlex ${dataCites[2]}.</p>`,
    `<div class="m-note"><span class="label">Settings</span>Every weight and threshold above is a setting your administrator can change; the next brief uses the new values.</div>
     <div class="m-note"><span class="label">Claude</span>${st?.llm?.enabled ? 'On for this brief.' : 'Off for this brief: every step used public records and deterministic rules.'}</div>`);
  const backtest = b ? passage(`<h3 class="sub">Does the gate predict delivery? A back-test</h3>
      <p>${esc(Number(b.counts.delivered) + Number(b.counts.no_report))} historical Manifund AI safety grants with a known outcome. Of those the gate would have passed, ${rate(b.by_gate?.pass)} delivered a report (${esc(b.by_gate?.pass?.delivered)} of ${esc(b.by_gate?.pass?.n)}); of those it would have failed, ${rate(b.by_gate?.fail)} (${esc(b.by_gate?.fail?.delivered)} of ${esc(b.by_gate?.fail?.n)}). The base rate is ${Math.round((100 * b.counts.delivered) / Math.max(1, b.counts.delivered + b.counts.no_report))}%. ${pv?.by_gate != null ? (Number(pv.by_gate) < 0.05 ? `The difference is statistically significant (Fisher p = ${esc(pv.by_gate)}), on a small sample.` : `The difference is not statistically significant (Fisher p = ${esc(pv.by_gate)}); read it as indicative.`) : ''} Delivery here means posting a report, a proxy, not proof of quality.</p>`,
    `<div class="m-note"><span class="label">More</span><a href="/evaluation" data-nav>The evaluation pages</a> give the back-test in full, overrides, and a blind comparison with grantmakers.</div>`) : '';
  const list = `<div class="passage"><div class="text"><h3 class="sub">References</h3><ol class="references">${refs.list.map((x, i) => `<li id="ref-${i + 1}"><span class="ref-n">${i + 1}.</span><span class="ref-body">${x.author ? `${esc(x.author)}${x.year ? ` (${esc(x.year)})` : ''}. ` : x.year ? `(${esc(x.year)}). ` : ''}<cite>${link(x.url, x.title ? curly(x.title) : x.url)}</cite>.${x.publisher ? ` ${esc(x.publisher)}.` : ''}${x.note ? ` ${esc(x.note)}.` : ''}</span></li>`).join('')}</ol></div><div class="margin"></div></div>`;
  return method + backtest + list;
}

// ---------- decisions: rail note, allocation, appendix ----------
export function refreshDecisions() {
  const s = state.session;
  const ds = s.decisions || [];
  const latest = decisionsFor(s);
  const counts = { fund: 0, maybe: 0, pass: 0 };
  let committed = 0;
  for (const d of latest.values()) { counts[d.decision] = (counts[d.decision] || 0) + 1; if (d.decision === 'fund' && d.amount) committed += d.amount; }
  const budget = s.funder.money.total_budget;
  const lastAt = ds.length ? ds[ds.length - 1].at : null;
  const tps = $('#tp-status');
  if (tps) tps.textContent = latest.size ? `Revised ${fmtDateTime(lastAt)}: ${latest.size} option${latest.size > 1 ? 's' : ''} decided so far.` : 'No decisions recorded yet.';
  const over = budget && committed > budget ? committed - budget : 0;
  $('#bb-dec').innerHTML = latest.size ? `<b>${latest.size}</b> decided${committed ? ` · <b>${money(committed)}</b>${budget ? ` of ${money(budget)}` : ''}` : ''}${over ? ` · <b class="over">${money(over)} over</b>` : ''}<span class="bb-x"> · ${counts.fund} fund, ${counts.maybe} maybe, ${counts.pass} pass · <a href="#appendix">log</a></span>` : 'No decisions yet';
  $('#rail-decisions').innerHTML = `<p class="kicker">Decisions so far</p>${latest.size ? `<p class="rd-line"><b>${counts.fund}</b> fund · <b>${counts.maybe}</b> maybe · <b>${counts.pass}</b> pass</p>
    ${committed ? `<p class="rd-line">${money(committed)} committed${budget ? ` of ${money(budget)}` : ''}${over ? ` <b class="over">· ${money(over)} over budget</b>` : ''}</p><div class="rd-bar" aria-hidden="true"><span style="width:${Math.min(100, Math.round((100 * committed) / (budget || committed)))}%"></span></div>` : ''}
    <a href="#appendix" class="small sans">The decision log</a>` : '<p class="rd-line faint">None yet. Decide in the margin of any profile.</p>'}`;
  // Appendix
  const rows = ds.map((d) => `<tr><td class="num nowrap">${esc(fmtShort(d.at))}<br>${esc(fmtTime(d.at))}</td><td>${esc(d.title)}</td><td><span class="dec dec-${esc(d.decision)}">${esc(d.decision)}</span></td><td class="num">${d.amount ? money(d.amount) : '—'}</td><td>${esc(d.tool_rank ?? '—')}</td><td>${d.gate_passed == null ? '—' : d.gate_passed ? 'passed' : 'failed'}</td><td>${d.note ? `<span class="funder-words">${q(d.note)}</span>` : ''}</td></tr>`).join('');
  fillSec('appendix', passage(`<p class="lede">Every decision is recorded with the time, the tool’s rank and gate result at that moment, and your reason in your own words. Later decisions on the same option supersede earlier ones in the allocation; all are kept here.</p>
    <div class="table-wrap"><table class="data"><thead><tr><th>When</th><th>Option</th><th>Decision</th><th>Amount</th><th class="nowrap">Tool rank</th><th>Gate</th><th>Your reason</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="faint">No decisions yet.</td></tr>'}</tbody></table></div>
    <p class="export-links sans small"><a href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json" data-export="json">Export this brief’s decision log (JSON)</a> · <a href="/api/log/export?format=csv" download="thesismap-log.csv" data-export="csv">All decisions on this machine (CSV)</a></p>`,
    `<div class="m-note"><span class="label">Stored locally</span>The log is kept on the machine that runs ThesisMap, not sent anywhere. The JSON export includes your words, the sealed note, what was shown and what you chose.</div>`));
  if (ctx?.r) { fillSec('s7', allocationHtml(ctx.r.portfolio, s, ctx.r)); wireAllocation($('#s7')); }
}

// ---------- contents rail: tracks position ----------
function wireRail() {
  const links = new Map($$('.rail-toc a').map((a) => [a.dataset.sec, a]));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      links.forEach((a) => a.removeAttribute('aria-current'));
      links.get(e.target.id)?.setAttribute('aria-current', 'true');
      const rh = $('#running-head'); const lk = links.get(e.target.id);
      if (rh && lk) rh.innerHTML = `<span class="rh-t">Your giving thesis</span><span class="rh-s">${esc(lk.querySelector('.n')?.textContent || '')} · ${esc([...lk.childNodes].filter((n) => !n.classList?.contains('n')).map((n) => n.textContent).join('').trim())}</span>`;
    }
  }, { rootMargin: '-20% 0px -70% 0px' });
  $$('.sec').forEach((sec) => io.observe(sec));
}
