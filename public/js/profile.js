// Shortlist profiles (section 6) and their living margin: evidence for a note, tool research, decisions.
// Order inside a profile is fixed: quality gate first, then fit, then the applicant’s claims with status marks.
import { $, $$, esc, link, money, api, fmtDate, fmtShort, fmtTime, fmtDateTime, q, qLinked, mark, CHECK, CHECK_LABEL, toast, safeUrl } from './util.js';
import { state, tname } from './state.js';

const VERDICT_KIND = { supported: 'supported', 'partly supported': 'partly supported', contradicted: 'contradicted', 'not found': 'not found', 'could not check': 'could not check' };
let notes = []; // document-wide numbered notes: { n, kind, text, status, source_url, evidence, reason, method, fetched_at, optId }
let ctxRef = null;
let onDecided = () => {};

// Titles keep hyphenated words whole ("Open-Source" never breaks at the hyphen). Text is escaped first.
const keepHyphens = (html) => html.replace(/([^\s<>&;]+(?:-[^\s<>&;]+)+)/g, '<span class="nobr">$1</span>');
const titleLink = (u, t) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${keepHyphens(esc(t))}</a>` : keepHyphens(esc(t)));

export const anchorOf = (id) => `p-${id.replace(/[^a-zA-Z0-9]+/g, '-')}`;

// Latest decision per option.
export function decisionsFor(s) {
  const m = new Map();
  for (const d of s?.decisions || []) m.set(d.opportunity_id, d);
  return m;
}

export function profilesHtml(list, s) {
  notes = [];
  return list.map((x, i) => profileHtml(x, i, s, { prev: list[i - 1], next: list[i + 1] })).join('');
}

function addNote(o) { notes.push({ ...o, n: notes.length + 1 }); return notes.length; }
const ref = (n) => `<sup class="fn"><a href="#note-${n}" class="fn-ref" data-note="${n}" aria-label="Note ${n}: open the evidence">${n}</a></sup>`;

function wordsFor(s, templateId) {
  const inf = s.inferences.find((i) => i.kind === 'template_match' && i.template === templateId);
  return inf?.phrases || [];
}
const STANCE = { agree: 'You accept this step', depart: 'You depart from the standard argument here', partly: 'You partly accept this step', emphasised: 'You stressed this step', reject_framing: 'You reject the framing', unanswered: 'A step you were not asked about' };

function profileHtml(x, i, s, opts = {}) {
  const o = x.opportunity;
  const g = x.gate, f = x.fit;
  const anchor = anchorOf(x.id);
  const firstNote = notes.length + 1;
  // Claims and records, each with a note.
  const sig = o.signals || {};
  const verified = [...(sig.prior_grants || []), ...(sig.platform_funding || []), ...(sig.endorsements || [])];
  const recs = verified.map((v) => {
    const n = addNote({ kind: 'record', text: v.text, status: v.status === 'verified' ? 'verified' : 'claimed', source_url: v.source_url, verified_by: v.verified_by, fetched_at: v.checked_at || o.fetched_at, optId: x.id, title: o.title });
    return `<li>${mark(v.status === 'verified' ? 'verified' : 'claimed')} <span class="cl-text">${esc(v.text)}</span>${v.verified_by ? ` <span class="faint">(${esc(v.verified_by)})</span>` : ''}${ref(n)}</li>`;
  }).join('');
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const claims = (o.claims || []).filter((c) => c.text && c.field !== 'oneLiner' && norm(c.text) !== norm(o.what)).map((c) => {
    const n = addNote({ kind: 'claim', text: c.text, label: c.label, status: 'claimed', source_url: c.source_url, fetched_at: o.fetched_at, optId: x.id, title: o.title });
    return `<li class="cl-claimed"><span class="cl-head">${mark('claimed')} <span class="cl-label">${esc(c.label)}</span>${ref(n)}</span><blockquote class="applicant"><p>${qLinked(c.text)}</p></blockquote></li>`;
  }).join('');
  const R = x.research;
  const checkedItems = (R?.claims?.claims || []).map((c) => {
    const n = addNote({ kind: 'research', text: c.span, status: VERDICT_KIND[c.verdict] || c.verdict, reason: c.reason, method: c.method, evidence: c.evidence || [], fetched_at: R.ran_at, optId: x.id, title: o.title, llm: R.llm });
    return { verdict: c.verdict, html: `<li>${mark(VERDICT_KIND[c.verdict] || c.verdict)}${ref(n)}<span class="cl-on">On the applicant’s claim</span> <span class="cl-quote">${qLinked(c.span)}</span></li>` };
  });
  const decided = checkedItems.filter((c) => c.verdict !== 'could not check');
  const unchecked = checkedItems.filter((c) => c.verdict === 'could not check');
  const checked = decided.map((c) => c.html).join('') + (unchecked.length ? `<li class="cl-unchecked"><details><summary>${mark('could not check')} <span class="cl-on">${unchecked.length === 1 ? 'One claim' : `${unchecked.length} claims`} could not be checked against a public record</span></summary><ul class="claim-list inner">${unchecked.map((c) => c.html).join('')}</ul></details></li>` : '');
  const lastNote = notes.length;
  const verifiedCount = verified.filter((v) => v.status === 'verified').length;
  const waived = g.checks.some((c) => c.id === 'track' && c.result === 'pass' && /^little public record/i.test(c.reason || ''));
  const supportedCount = (R?.claims?.claims || []).filter((c) => c.verdict === 'supported').length;
  const partlyCount = (R?.claims?.claims || []).filter((c) => c.verdict === 'partly supported').length;
  const researchSay = [supportedCount ? `${supportedCount} claim${supportedCount > 1 ? 's' : ''} supported by tool research` : '', partlyCount ? `${partlyCount} partly supported` : ''].filter(Boolean).join(', ');

  // Fit: the paths to the funder’s threat models, and the applicant’s own sentence the match rests on.
  const paths = f.paths.slice(0, 3).map((p) => `<li><span class="path-head">Addresses <b>${esc(p.step_label)}</b> (${esc(p.template_name)}) through ${esc(p.intervention_name.toLowerCase())}.${state.stepRefs[`${p.template}:${p.step}`] ? ` <a class="xref" href="#${state.stepRefs[`${p.template}:${p.step}`].id}">${esc(state.stepRefs[`${p.template}:${p.step}`].label)}</a>` : ''}</span>
      <span class="path-sub">${esc(STANCE[p.step_state] || '')}${p.step_state ? '.' : ''} <span class="faint">${p.structure ? `Structured reading of the application, ${Math.round(p.structure.mean * 100)}% confident.` : p.evidence?.length ? `Matched on the listing’s words: ${esc(p.evidence.join(', '))}.` : ''}</span></span></li>`).join('');
  const why = quoteFromListing(o, f.paths[0]?.evidence || []);
  const method = f.paths.some((p) => p.structure) ? 'a structured reading of the application, checked against keyword rules' : 'keyword rules over the listing, not a reading of it';
  const failedOpt = !g.passed;
  const amount = `${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? ` to ${money(o.amount.ideal)}` : ''}`;
  const who = o.who?.org ? o.who.org.name : o.who?.name || 'unknown';
  const sourceTag = o.private ? '<span class="tag local">your data · local</span>' : `<span class="tag">${esc(o.source_label)}</span>`;

  const text = `
    <header class="pr-head">
      <p class="pr-kicker kicker"><span class="acc">6.${i + 1}</span> · ${sourceTag} ${failedOpt ? '<span class="tag accent">failed the gate</span>' : ''}</p>
      <h3 class="pr-title">${titleLink(o.source_url, o.title)}</h3>
      <p class="glance" aria-label="At a glance">
        <span class="gl gl-gate ${g.passed ? (waived ? 'waived' : 'ok') : 'no'}"><span class="gl-k">Gate</span> ${g.passed ? (waived ? '✓ passed, track record waived for a small ask' : '✓ passed') : '✗ failed'}</span>
        <span class="gl"><span class="gl-k">Fit</span> <span class="num">${Math.round(f.score * 100)}</span>/100 <span class="faint">${f.paths.some((p) => p.structure) ? 'read from the application' : 'by keyword rules'}</span></span>
        <span class="gl"><span class="gl-k">Asks</span> <span class="num">${amount}</span> <span class="faint">(platform field)</span></span>
        <span class="gl"><span class="gl-k">Beyond the applicant’s word</span> ${verifiedCount ? `${verifiedCount} verified record${verifiedCount > 1 ? 's' : ''}` : 'no verified record'}${researchSay ? `, ${researchSay}${supportedCount ? '' : ' by tool research'}` : ''}</span>
        <a class="gl gl-jump narrow-only" href="#decide-${anchor}">Decide on this option ↓</a>
      </p>
      <p class="pr-what">${mark('claimed', { short: true })} ${esc(o.what || '')}</p>
      <dl class="pr-meta">
        <div><dt>${o.who?.org ? 'Organisation' : 'Listed by'}</dt><dd>${esc(who)}</dd></div>
        ${o.closes_at ? `<div><dt>Closes</dt><dd>${esc(fmtDate(o.closes_at))}</dd></div>` : ''}
        ${(o.also_listed || []).length ? `<div><dt>Also on</dt><dd>${o.also_listed.map((a) => link(a.url, a.source)).join(', ')}</dd></div>` : ''}
      </dl>
    </header>
    ${x.fallback ? '<div class="warn-box"><strong>Possibly low quality, but the only close match.</strong>This option failed the quality gate. It is included because nothing that fits passed.</div>' : ''}
    <div class="pr-block gate ${g.passed ? 'is-pass' : 'is-fail'}">
      <h4 class="pr-h"><span class="pr-hn">I</span> Quality gate <span class="verdict ${g.passed ? 'pass' : 'fail'}">${g.passed ? '✓ passed' : '✗ failed'}</span></h4>
      <ul class="checks">${g.checks.map((c) => { const wv = isWaived(c); return `<li class="ck ck-${wv ? 'wv' : c.result === 'n/a' ? 'na' : esc(c.result)}"><span class="ck-ic" aria-hidden="true">${wv ? '–' : CHECK[c.result]}</span><span class="sr-only">${wv ? 'waived' : CHECK_LABEL[c.result]}:</span><span class="ck-t">${checkText(c)}</span></li>`; }).join('')}</ul>
      ${g.little_public_record && !g.checks.some((c) => /^little public record/i.test(c.reason || '')) ? '<p class="faint small sans">Little public record: there is not much outside the listing to check this team against.</p>' : ''}
    </div>
    <div class="pr-block fit">
      <h4 class="pr-h"><span class="pr-hn">II</span> Fit to your threat models <span class="fit-score num">${Math.round(f.score * 100)}<span class="of">/100</span></span></h4>
      <div class="fitbar" role="img" aria-label="Fit ${Math.round(f.score * 100)} out of 100"><span style="width:${Math.min(100, Math.round(f.score * 100))}%"></span></div>
      ${why ? `<figure class="why-fit"><figcaption class="label">The sentence the match rests on ${mark('claimed', { short: true })}</figcaption><blockquote class="applicant"><p>“${why}”</p></blockquote></figure>` : ''}
      ${paths ? `<ol class="paths">${paths}</ol>` : '<p class="faint">No step in your threat models matched.</p>'}
      <p class="small sans muted">Size: ${esc(f.size_reason)} Matched by ${method}.</p>
    </div>
    <div class="pr-block claims">
      <h4 class="pr-h"><span class="pr-hn">III</span> What is verified, and what the applicant claims</h4>
      ${recs ? `<p class="label">Platform records</p><ul class="claim-list">${recs}</ul>` : '<p class="small sans muted">No platform record of past funding, grants or endorsements.</p>'}
      ${claims ? `<p class="label">In the applicant’s words</p><ul class="claim-list">${claims}</ul>` : ''}
      ${checked ? `<p class="label">Checked by tool research <span class="faint">(${R.llm ? `with ${esc(R.llm)}` : 'public records and rules, without Claude'}, ${esc(fmtDate(R.ran_at))})</span></p><ul class="claim-list">${checked}</ul>` : ''}
      ${researchExtras(R)}
    </div>
    ${lastNote >= firstNote ? `<ol class="notes" start="${firstNote}" aria-label="Notes">${notes.slice(firstNote - 1, lastNote).map((nt) => `<li id="note-${esc(nt.n)}">${noteLine(nt)}</li>`).join('')}</ol>` : ''}
    ${opts.prev || opts.next ? `<nav class="pr-nav screen-only" aria-label="Profiles">${opts.prev ? `<a href="#${anchorOf(opts.prev.id)}" class="pr-prev"><span class="label">Previous · 6.${i}</span>${esc(opts.prev.opportunity.title)}</a>` : '<span></span>'}${opts.next ? `<a href="#${anchorOf(opts.next.id)}" class="pr-next"><span class="label">Next · 6.${i + 2}</span>${esc(opts.next.opportunity.title)}</a>` : `<a href="#s7" class="pr-next"><span class="label">Next</span>7 · A possible allocation</a>`}</nav>` : ''}`;

  const margin = opts.noMargin ? '' : `<div class="m-sticky">
    <div class="m-evidence" aria-live="polite"></div>
    <div class="m-decide" id="decide-${anchor}" data-id="${esc(x.id)}">${decideHtml(x, s)}</div>
    <div class="m-research">${researchMargin(x)}</div>
    ${relHtml(x)}
  </div>`;
  return `<article class="profile${i >= 5 ? ' rest' : ''}${failedOpt ? ' is-failed' : ''}${x.fallback ? ' is-fallback' : ''}" id="${anchor}" data-id="${esc(x.id)}" tabindex="-1">
    <div class="passage"><div class="text">${text}</div><div class="margin">${margin}</div></div>
  </article>`;
}

// The applicant’s own sentence containing the word the keyword match rests on (verbatim; shortened with an ellipsis).
function quoteFromListing(o, evidence) {
  const terms = evidence.filter((t) => !/^platform tag/i.test(t)).map((t) => t.toLowerCase());
  const texts = [o.what, ...(o.claims || []).map((c) => c.text)].filter(Boolean);
  for (const term of terms) {
    for (const t of texts) {
      const sent = t.split(/(?<=[.!?])\s+/).find((x) => x.toLowerCase().includes(term));
      if (!sent || sent.length < 25) continue;
      const short = sent.length > 260 ? `${sent.slice(0, 257).replace(/\s+\S*$/, '')}…` : sent;
      const i = short.toLowerCase().indexOf(term);
      return i < 0 ? esc(short) : `${esc(short.slice(0, i))}<mark class="hit">${esc(short.slice(i, i + term.length))}</mark>${esc(short.slice(i + term.length))}`;
    }
  }
  return null;
}

function noteLine(nt) {
  const src = nt.source_url ? link(nt.source_url, hostOf(nt.source_url)) : nt.evidence?.find((e) => safeUrl(e.url)) ? link(nt.evidence.find((e) => safeUrl(e.url)).url, hostOf(nt.evidence.find((e) => safeUrl(e.url)).url)) : 'no source link';
  if (nt.kind === 'research') return `${esc(nt.status)}. ${esc(nt.reason || '')} ${src}. Tool research, ${esc(fmtDate(nt.fetched_at))}.`;
  if (nt.kind === 'record') return `${nt.status === 'verified' ? 'Verified' : 'Claimed'}${nt.verified_by ? ` by ${esc(nt.verified_by)}` : ''}: ${src}, checked ${esc(fmtDate(nt.fetched_at))}.`;
  return `Applicant’s listing (${esc(nt.label || 'claim')}): ${src}, fetched ${esc(fmtDate(nt.fetched_at))}.`;
}
function hostOf(u) { try { const h = new URL(u); return h.hostname.replace(/^www\./, '') + (h.pathname.length > 1 ? h.pathname.replace(/\/$/, '').slice(0, 42) + (h.pathname.length > 43 ? '…' : '') : ''); } catch { return u; } }

function researchExtras(R) {
  if (!R?.ran_at) return '';
  const d = R.delivery;
  const rv = R.review;
  const bits = [];
  if (d && d.status !== 'no record found') bits.push(`<li><b>Past delivery:</b> ${esc(d.summary)} ${d.profile_url ? link(d.profile_url, 'Manifund profile') : ''}</li>`);
  if (rv?.budget?.percentile != null) {
    // Set out from the fields rather than the stored sentence, which writes "41th" (src/research/review.js).
    const B = rv.budget;
    const say = B.ask != null && B.n ? `Minimum ask ${money(B.ask)} sits at the ${ordinal(B.percentile)} percentile of ${B.n} public ${(state.library?.interventionById?.[B.intervention]?.name || B.intervention || 'comparable').toLowerCase()} grants${B.median != null ? ` (median ${money(B.median)}${B.p90 != null ? `, 90th percentile ${money(B.p90)}` : ''})` : ''}.` : `${ordinal(B.percentile)} percentile of comparable grants.`;
    bits.push(`<li><b>Budget:</b> ${esc(say)}</li>`);
  }
  if (rv?.overall_median != null) bits.push(`<li><b>Reviewer panel (tool):</b> median ${esc(rv.overall_median)} of 5</li>`);
  if (rv?.specificity) bits.push(`<li><b>Plan specificity (rules):</b> ${esc(rv.specificity.score)} of 5; ${esc(rv.specificity.milestones)} milestone mentions, ${rv.specificity.success_criteria ? 'states success criteria' : 'no success criteria'}</li>`);
  return bits.length ? `<p class="label">Other evidence from tool research</p><ul class="extras small sans">${bits.join('')}</ul>` : '';
}

function relHtml(x) {
  const rel = x.reliability || [];
  if (!rel.length) return '';
  return `<div class="m-note rel-note"><span class="label">Reliability checks</span>${rel.map((r) => `${esc(r.name)} <span class="faint">(${esc(r.role)})</span>: ${r.status === 'complete' ? `${esc(r.label)} ${r.report_url ? link(r.report_url, 'report') : ''}` : esc(r.status === 'little_public_record' ? 'little public record' : r.label)}`).join('<br>')}</div>`;
}

// ---------- margin: decisions ----------
function decideHtml(x, s) {
  const d = decisionsFor(s).get(x.id);
  return `<p class="label">Your decision</p>
    ${d ? `<p class="dec-now" tabindex="-1"><span class="dec dec-${esc(d.decision)}">${esc(d.decision)}</span> <span class="dec-say">${{ fund: 'You decided to fund', maybe: 'You marked this maybe', pass: 'You passed on this' }[d.decision] || esc(d.decision)}${d.amount ? `${d.decision === 'fund' ? '' : ', at'} <b class="num">${money(d.amount)}</b>` : ''}.</span><span class="faint small sans"> · ${esc(fmtShort(d.at))}, ${esc(fmtTime(d.at))}</span>${d.note ? `<br><span class="small">${q(d.note)}</span>` : ''}</p>` : ''}
    <label class="sr-only" for="amt-${esc(anchorOf(x.id))}">Amount</label>
    <input type="text" inputmode="numeric" class="dec-amt" id="amt-${esc(anchorOf(x.id))}" placeholder="Amount, e.g. 40k">
    <label class="sr-only" for="why-${esc(anchorOf(x.id))}">Your reason</label>
    <input type="text" class="dec-why" id="why-${esc(anchorOf(x.id))}" placeholder="Your reason (kept verbatim)">
    <div class="dec-btns" role="group" aria-label="Decide on this option">
      ${['fund', 'maybe', 'pass'].map((v) => `<button type="button" class="btn small" data-decide="${v}" aria-pressed="${d?.decision === v}">${{ fund: 'Fund', maybe: 'Maybe', pass: 'Pass' }[v]}</button>`).join('')}
    </div>`;
}

// ---------- margin: research ----------
const running = new Map(); // id -> { started, timer }
function researchMargin(x) {
  const R = x.research;
  if (running.has(x.id)) return waitingHtml(x.id);
  const llm = state.status?.llm?.enabled;
  return `<p class="label">Tool research</p>
    <p class="small sans">${R?.ran_at ? `Last run ${esc(fmtDate(R.ran_at))}${R.llm ? ` with ${esc(R.llm)}` : ', public records and rules only'}.` : 'Not yet researched.'}</p>
    <button type="button" class="btn small run-research" data-id="${esc(x.id)}">${R?.ran_at ? 'Run research again' : 'Run research'}</button>
    <p class="faint small sans">${llm ? 'Checks each claim against public records and the web with Claude: about two minutes, roughly $1.80.' : 'Checks each claim against public records (Crossref, OpenAlex, DataCite, Manifund) without Claude. Usually two to three minutes, because the public APIs are rate-limited.'}</p>`;
}
function waitingHtml(id) {
  const r = running.get(id);
  const secs = Math.max(0, Math.round((Date.now() - r.started) / 1000));
  return `<div class="research-wait" tabindex="-1">
    <p class="label" role="status">Tool research: <span class="rw-phase">${esc(r.phase || 'queued')}</span></p>
    <p class="rw-clock num" aria-hidden="true"><span class="rw-dot"></span><span class="rw-time">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span> <span class="faint">elapsed</span></p>
    <ol class="rw-steps small sans">
      <li>Each claim, against public records</li>
      <li>Past delivery on earlier projects</li>
      <li>The theory of change, read into your threat-model steps</li>
      <li>The budget, against comparable grants</li>
    </ol>
    <p class="faint small sans">You can keep reading; the profile updates when it finishes.</p>
  </div>`;
}
async function runResearch(x, profileEl) {
  if (running.has(x.id)) return;
  running.set(x.id, { started: Date.now(), phase: 'queued' });
  const box = $('.m-research', profileEl);
  box.innerHTML = waitingHtml(x.id);
  $('.research-wait', box)?.focus({ preventScroll: true });
  const tick = setInterval(() => {
    const r = running.get(x.id);
    if (!r) return;
    const secs = Math.round((Date.now() - r.started) / 1000);
    const t = $('.rw-time', box); if (t) t.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const ph = $('.rw-phase', box); if (ph && ph.textContent !== r.phase) ph.textContent = r.phase;
  }, 1000);
  try {
    await api(`/api/research/${encodeURIComponent(x.id)}`, { method: 'POST' });
    for (let k = 0; k < 120; k++) {
      await new Promise((r) => setTimeout(r, 3000));
      const r = await api(`/api/research/${encodeURIComponent(x.id)}`);
      running.get(x.id).phase = r.state === 'running' ? 'reading and checking' : r.state;
      if (r.state === 'done' || r.state === 'error' || (r.ran_at && r.state !== 'running' && r.state !== 'queued')) {
        x.research = r;
        break;
      }
    }
  } catch (e) { toast(`Research could not run: ${e.message}`); }
  clearInterval(tick);
  running.delete(x.id);
  rerenderProfile(x);
  toast(`Research finished: ${x.opportunity.title.slice(0, 60)}`);
}

function rerenderProfile(x) {
  const el = document.getElementById(anchorOf(x.id));
  if (!el) return;
  // Notes are numbered across the document, so re-render the whole shortlist, keeping the reader’s place.
  const y = el.getBoundingClientRect().top;
  const list = state.results.shortlist;
  const host = el.parentElement;
  const html = profilesHtml(list, state.session);
  $$('.profile', host).forEach((p) => p.remove());
  const marker = $('#failed-close', host);
  marker.insertAdjacentHTML('beforebegin', html);
  wireProfiles(host, ctxRef, onDecided, true);
  const el2 = document.getElementById(anchorOf(x.id));
  if (el2) window.scrollBy(0, el2.getBoundingClientRect().top - y);
}

// ---------- evidence in the margin ----------
// For a plain claim: what independent evidence exists for this application at all.
function independentHtml(optId) {
  const x = findItem(optId);
  if (!x) return '';
  const sig = x.opportunity.signals || {};
  const recs = [...(sig.prior_grants || []), ...(sig.platform_funding || []), ...(sig.endorsements || [])].filter((v) => v.status === 'verified').length;
  const t = x.research?.claims?.tally;
  const tally = t ? Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ') : null;
  return `<p class="small sans"><b>Independent evidence for this application.</b> ${recs ? `${recs} verified platform record${recs > 1 ? 's' : ''}` : 'No verified platform record'}; ${tally ? `tool research on its checkable claims: ${esc(tally)}` : 'no tool research yet'}.</p>`;
}
function sourceName(u) {
  try {
    const h = new URL(u).hostname.replace(/^www\./, '');
    return { 'app.grantmaking.ai': 'grantmaking.ai listing', 'grantmaking.ai': 'grantmaking.ai', 'manifund.org': 'Manifund', 'github.com': 'GitHub', 'arxiv.org': 'arXiv', 'doi.org': 'DOI record', 'openalex.org': 'OpenAlex', 'api.crossref.org': 'Crossref' }[h] || h;
  } catch { return 'source'; }
}
const VERDICT_LEAD = {
  verified: 'Verified: a platform record, not the applicant’s own statement.',
  claimed: 'Claimed by the applicant. ThesisMap has not checked this text: it is a claim, not a fact.',
  supported: 'Supported by tool research: public evidence was found. Weaker than a platform record; open the source.',
  'partly supported': 'Partly supported by tool research: some of it matches public evidence, some does not.',
  contradicted: 'Contradicted: public evidence disagrees with the claim.',
  'not found': 'Not found: the tool searched public records and found nothing either way.',
  'could not check': 'Could not check: no public record covers this kind of claim, or the source could not be reached.',
};
function evidenceHtml(nt) {
  const ev = (nt.evidence || []).map((e) => `<li><b>${esc(e.tool)}</b>: ${esc(e.detail)}${safeUrl(e.url) ? ` · ${link(e.url, sourceName(e.url))}` : ''}</li>`).join('');
  const quote = nt.text.length > 200 ? `${nt.text.slice(0, 197).replace(/\s+\S*$/, '')}…` : nt.text;
  return `<div class="evidence-card" tabindex="-1">
    <p class="label">Note ${esc(nt.n)}</p>
    <p class="ev-status">${mark(nt.status)}</p>
    <p class="ev-lead">${esc(VERDICT_LEAD[nt.status] || '')}</p>
    ${nt.kind === 'research' && nt.reason ? `<p class="small sans"><b>What was checked.</b> ${esc(nt.reason)} <span class="faint">(${esc(nt.method || 'rules')})</span></p>` : ''}
    ${ev ? `<ul class="ev-list small sans">${ev}</ul>` : ''}
    ${nt.kind === 'claim' ? independentHtml(nt.optId) : ''}
    <p class="ev-text"><span class="label">${nt.kind === 'record' ? 'The record' : 'The applicant’s words'}</span>${qLinked(quote)}</p>
    <p class="small sans ev-src">${nt.source_url ? `${link(nt.source_url, sourceName(nt.source_url) + (nt.label ? `, ${nt.label.replace(/ \(excerpt\)/, '').toLowerCase()}` : ''))}` : ''}${nt.fetched_at ? `${nt.source_url ? ' · ' : ''}<span class="faint">${nt.kind === 'research' ? 'researched' : 'fetched'} ${esc(fmtDate(nt.fetched_at))}</span>` : ''}</p>
    <button type="button" class="btn quiet small ev-close">Close <span class="faint kbd-only">(Esc)</span></button>
  </div>`;
}
function openEvidence(n) {
  const nt = notes[n - 1];
  if (!nt) return;
  const prof = document.getElementById(anchorOf(nt.optId));
  const slot = prof && $('.m-evidence', prof);
  if (!slot) return;
  slot.innerHTML = evidenceHtml(nt);
  $$('.fn-ref.active').forEach((a) => a.classList.remove('active'));
  $$(`.fn-ref[data-note="${n}"]`).forEach((a) => a.classList.add('active'));
  const card = $('.evidence-card', slot);
  card.classList.add('flash');
  const opener = document.activeElement?.closest?.('.fn-ref') || $(`.fn-ref[data-note="${n}"]`);
  document.body.classList.add('sheet-open');
  const close = () => { slot.innerHTML = ''; document.body.classList.remove('sheet-open'); $$('.fn-ref.active').forEach((a) => a.classList.remove('active')); opener?.focus(); };
  $('.ev-close', card).addEventListener('click', close);
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  // On a phone the margin sits beneath the profile: bring the card into view.
  card.focus({ preventScroll: true });
}

// ---------- wiring ----------
// '40k', '$40,000', '1.5m', '40000' are understood; anything else (ranges, negatives, words) is refused.
// A gate check as text. The track-record check may count signals that are not verified records (claims supported by
// tool research, self-reported delivery); the engine's sentence calls them all "verified", so set it out from the
// evidence instead, each signal with its real status. Tool research is never called verified.
const signalStatus = (e) => (/^tool research/i.test(e.verified_by || '') ? 'not verified' : /self-reported/i.test(e.verified_by || '') ? 'self-reported delivery, recorded on the platform' : 'verified');
const SIGNAL_PLURAL = { 'claim supported by tool research': 'claims supported by tool research', 'prior grant': 'prior grants', endorsement: 'endorsements', 'delivered a past grant': 'delivered past grants' };
const isWaived = (c) => c.id === 'track' && c.result === 'pass' && /^little public record/i.test(c.reason || '');
function checkText(c) {
  const waived = isWaived(c);
  const ev = c.id === 'track' && !waived ? (c.evidence || []) : [];
  if (ev.length && ev.some((e) => signalStatus(e) !== 'verified')) {
    const groups = new Map();
    for (const e of ev) { const k = `${e.kind}|${signalStatus(e)}`; groups.set(k, { kind: e.kind, status: signalStatus(e), n: (groups.get(k)?.n || 0) + 1 }); }
    const parts = [...groups.values()].map((g) => `${esc(g.n > 1 ? `${esc(g.n)} ${SIGNAL_PLURAL[g.kind] || g.kind}` : g.kind)} (${esc(g.status)})`);
    return `<b>Track record.</b> ${ev.length} signal${ev.length > 1 ? 's' : ''}: ${parts.join('; ')}.`;
  }
  // A waived check is not a verified record: no tick, and the label does not say "verified".
  if (waived) return `<b>Track record.</b> <span class="ck-waived">waived for a small ask</span> ${esc(c.reason)}`;
  return `<b>${esc(c.label)}.</b> ${esc(c.reason)}`;
}

const ordinal = (n) => { const v = Math.abs(n) % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th')}`; };

export function parseAmount(raw) {
  const t0 = String(raw || '').trim();
  if (/^[£€]/.test(t0)) return { error: 'The listings are in US dollars, so the allocation is too. Write the amount in dollars, for example 40k.' };
  const t = t0.replace(/^\$\s*/, '').replace(/\s+/g, '');
  if (!t) return { amount: null };
  // "40.000" may be forty thousand written the European way; ask rather than read it as $40.
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return { error: `“${raw}” is ambiguous: write it as ${t.replace(/\./g, ',')}, or with k or m.` };
  const m = t.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(k|m)?$/i);
  if (!m) return { error: `“${raw}” is not an amount the tool can read. Write it as 40k, 40,000 or 1.5m.` };
  const n = parseFloat(`${m[1].replace(/,/g, '')}${m[2] ? `.${m[2]}` : ''}`) * (m[3]?.toLowerCase() === 'k' ? 1e3 : m[3]?.toLowerCase() === 'm' ? 1e6 : 1);
  if (!Number.isFinite(n) || n < 1) return { error: 'The amount must be at least $1.' };
  if (n >= 1e9) return { error: `“${raw}” is a billion dollars or more; check the amount.` };
  return { amount: Math.round(n) };
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) document.querySelector('.evidence-card .ev-close')?.click(); });
export function wireProfiles(root, ctx, decided, again = false) {
  ctxRef = ctx; onDecided = decided;
  if (!again) {
    root.addEventListener('click', (e) => {
      const fn = e.target.closest('.fn-ref');
      if (fn) { e.preventDefault(); openEvidence(Number(fn.dataset.note)); return; }
      const dec = e.target.closest('[data-decide]');
      if (dec) { decide(dec); return; }
      const rr = e.target.closest('.run-research');
      if (rr) { const x = findItem(rr.dataset.id); if (x) runResearch(x, rr.closest('.profile')); }
    });
    // Enter in the amount or reason cannot know which decision is meant: take the reader to the three buttons.
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('.dec-amt, .dec-why')) return;
      e.preventDefault();
      const box = e.target.closest('.m-decide');
      if (e.target.matches('.dec-amt') && !$('.dec-why', box).value) { $('.dec-why', box).focus(); return; }
      $('[data-decide="fund"]', box)?.focus();
      toast('Choose Fund, Maybe or Pass to record it.');
    });
  }
}
function findItem(id) { return [...(state.results?.shortlist || []), ...(state.results?.gate_failed_close || [])].find((x) => x.id === id); }

async function decide(btn) {
  const box = btn.closest('.m-decide');
  const id = box.dataset.id;
  const parsed = btn.dataset.decide === 'pass' ? { amount: null } : parseAmount($('.dec-amt', box).value);
  if (parsed.error) { const f = $('.dec-amt', box); f.setAttribute('aria-invalid', 'true'); toast(parsed.error); f.focus(); return; }
  const amount = parsed.amount;
  const note = $('.dec-why', box).value;
  $$('button', box).forEach((b) => { b.disabled = true; });
  try {
    state.session = await api(`/api/sessions/${encodeURIComponent(state.session.id)}/decision`, { method: 'POST', body: { opportunity_id: id, decision: btn.dataset.decide, amount, note } });
    const x = findItem(id);
    box.innerHTML = decideHtml(x, state.session);
    $('.dec-now', box)?.focus({ preventScroll: true });
    box.classList.add('flash');
    onDecided();
    toast(`Recorded: ${btn.dataset.decide}${amount ? ` ${money(amount)}` : ''}. See the allocation and the appendix.`);
  } catch (e) { toast(`Not recorded: ${e.message}`); $$('button', box).forEach((b) => { b.disabled = false; }); }
}

// Close fits that failed the gate: listed after the shortlist, compact, with the reason.
export function failedHtml(list) {
  if (!list?.length) return '<div id="failed-close"></div>';
  return `<div id="failed-close" class="passage"><div class="text">
    <h3 class="sub">Close fits that failed the quality gate</h3>
    <p class="small">These address your threat models but did not pass the gate. They are listed so you can see what was set aside, and why.</p>
    <ol class="failed-list">${list.map((x) => {
      const fails = x.gate.checks.filter((c) => c.result === 'fail' || c.result === 'unknown');
      return `<li><span class="fl-title">${link(x.opportunity.source_url, x.opportunity.title)}</span> <span class="faint num">· fit ${Math.round(x.fit.score * 100)} · asks ${money(x.opportunity.amount?.min)}</span>${x.opportunity.private ? ' <span class="tag local">your data · local</span>' : ''}
        <span class="fl-why">${fails.map((c) => `<span class="ck-ic" aria-hidden="true">${CHECK[c.result]}</span> ${esc(c.label)}: ${esc(c.reason)}`).join('<br>')}</span></li>`;
    }).join('')}</ol></div><div class="margin"><div class="m-note"><span class="label">Why not here</span>Quality is a gate, not a weight: a strong fit cannot make up for a team that may not be able to use the money well.</div></div></div>`;
}
void tname;
