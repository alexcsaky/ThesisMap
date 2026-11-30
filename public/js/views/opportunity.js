// Opportunity detail: one option fully accounted for. Gate first (every check and reason), then fit (score and paths),
// then every claim with its status and source, tool research, reliability. Decision controls and metadata on the side.
import { $, $$, esc, safeUrl, link, srcLink, money, num, pct, fit100, fmtDate, fmtDateTime, relTime, plural, emptyState,
  verdictBadge, claimedBadge, verifiedBadge, privateBadge, gateBadge, gateBadgeFor, isGateException, CHECK_ICON, checkCls, stanceLabel, copyText, parseAmount, edgeFade, checkName, fitBest } from '../util.js';
import { icon } from '../icons.js';
import { api, state, getOpportunity, getPipeline, decide, latestDecision, templateName } from '../api.js';
import { href, navigate, toast, setCrumbLeaf } from '../shell.js';

// ---------- research polling (module level, so it survives leaving the page) ----------
const polls = new Map(); // id -> { timer, title }
let mounted = null;      // { id, onResearch(view) }
const startKey = (id) => `thesismap.research.start.${id}`;
function researchStart(id) { try { return Number(sessionStorage.getItem(startKey(id))) || null; } catch { return null; } }
function setResearchStart(id, t) { try { if (t) sessionStorage.setItem(startKey(id), String(t)); else sessionStorage.removeItem(startKey(id)); } catch { /* storage unavailable */ } }

function pollResearch(id, title) {
  if (polls.has(id)) return;
  const tick = async () => {
    let r;
    try { r = await api(`/api/research/${encodeURIComponent(id)}`); } catch { r = null; }
    if (r && (r.state === 'done' || r.state === 'error')) {
      clearInterval(polls.get(id)?.timer);
      polls.delete(id);
      setResearchStart(id, null);
      state.pipeline = null; state.overview = null; // tallies changed
      const here = mounted?.id === id;
      if (r.state === 'done') toast(here ? 'Tool research finished. The research section is up to date.' : `Tool research finished for “${esc(title)}”. <a href="${esc(href('pipeline', id))}">Open it</a>`, { html: !here, ms: 6000 });
      else toast(`Tool research could not finish for “${title}”. You can try again.`, { kind: 'error', ms: 6000 });
      if (here) mounted.onResearch(r);
      return;
    }
    if (mounted?.id === id && r) mounted.onProgress?.(r);
  };
  polls.set(id, { timer: setInterval(tick, 4000), title });
  setTimeout(tick, 1500);
}

// ---------- small local helpers ----------
const COPY_ICON = icon('copy');
const DEC_LABEL = { fund: 'Fund', maybe: 'Maybe', pass: 'Pass' };
const STATUS_WORD = { pass: 'Passed', fail: 'Failed', unknown: 'Unknown', 'n/a': 'Not applicable' };
const elapsed = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const host0 = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const askText = (a) => (a?.min == null ? (a?.ideal != null ? money(a.ideal) : '—') : a.ideal && a.ideal !== a.min ? `${money(a.min)}–${money(a.ideal)}` : money(a.min));
/** Applicant text that may be long: clamp it, with a real button to show all. */
function longText(text, lines = 3, min = 240) {
  // Mirrored listings start with a link line ("grantmaking.ai link: <https://...> ---"); the source link is beside it already.
  const t = plainText(text);
  if (t.length <= min) return `<span class="op-text">${esc(t)}</span>`;
  return `<span class="op-text op-clamp" style="--lines:${lines}">${esc(t)}</span><button type="button" class="link-btn op-more" aria-expanded="false">Show all</button>`;
}
// Platforms escape Markdown ("2026\\."); show the applicant's text without those escape characters.
// Listing and research text can carry Markdown: show links as their text, drop bold markers, then unescape.
const unescapeMd = (t) => String(t ?? '').replace(/(?<!\\)\[([^\]\n]+)\]\((?:https?:\/\/|www\.)[^)\s]*\)/g, '$1').replace(/(?<!\\)\[([^\]\n]+)\]\s*$/, '$1').replace(/(?<!\\)\*\*(?=\S)([^*\n]+?)\*\*/g, '$1').replace(/(?<!\\)__(?=\S)([^_\n]+?)__/g, '$1').replace(/\\([\\`*_{}\[\]()#+\-.!|>~])/g, '$1');
// Listing text as plain text: drop a mirrored listing's leading link line, then the Markdown (used on the page and in the memo).
const plainText = (text) => unescapeMd(String(text || '').replace(/^\s*[a-z.]+ link:\s*<?https?:\/\/\S+?>?\s*-{3,}\s*/i, ''));
function aquote(text) { return `<blockquote class="op-aquote">${esc(unescapeMd(text))}</blockquote>`; }
function meter(v, label) {
  const w = Math.max(0, Math.min(100, Math.round((v || 0) * 100)));
  return `<span class="op-meter" role="img" aria-label="${esc(`${label}: ${w} of 100`)}"><span style="width:${w}%"></span></span>`;
}

// ---------- sections ----------
function headerHtml(x, nav, row) {
  const o = x.opportunity;
  const d = latestDecision(x.id);
  const who = o.who || {};
  const whoName = who.org?.name || who.name || 'Applicant not named';
  const whoLink = safeUrl(who.profile_url) ? link(who.profile_url, whoName) : esc(whoName);
  const site = safeUrl(who.website || who.org?.website) ? srcLink(who.website || who.org?.website, host0(who.website || who.org?.website) || 'Website') : '';
  const passedN = x.gate.checks.filter((c) => c.result === 'pass').length;
  const failedN = x.gate.checks.filter((c) => c.result === 'fail').length;
  const c = o.closes_at ? Date.parse(o.closes_at) : null;
  return `
  <div class="op-bar">
    <a class="op-back" href="${esc(nav.back)}">${icon('arrowLeft')}<span>${esc(nav.label)}</span></a>
    <button type="button" class="btn sm op-memobtn" id="op-memo" title="Download a decision memo (Markdown): gate, fit, claims with status and source, the thesis and your decision" aria-label="Download decision memo">${icon('download')}<span>Memo</span></button>
    <a class="btn sm op-mapbtn" href="${esc(href('map', null, { option: x.id }))}" title="Trace this option back to your words on the map" aria-label="Show on the map">${icon('map')}<span>Show on the map</span></a>
    <div class="op-stepper" role="group" aria-label="Move between options">
      ${nav.pos ? `<span class="op-pos"><b>${num(nav.pos)}</b> of ${num(nav.ids.length)}</span>` : ''}
      ${nav.prev ? `<a class="btn sm icon" href="${esc(href('pipeline', nav.prev, nav.from ? { from: nav.from } : null))}" aria-label="Previous option (k)" title="Previous option (k)" data-nav="prev">${icon('chevronUp')}</a>` : `<button type="button" class="btn sm icon" disabled aria-label="Previous option (k)" data-nav="prev">${icon('chevronUp')}</button>`}
      ${nav.next ? `<a class="btn sm icon" href="${esc(href('pipeline', nav.next, nav.from ? { from: nav.from } : null))}" aria-label="Next option (j)" title="Next option (j)" data-nav="next">${icon('chevronDown')}</a>` : `<button type="button" class="btn sm icon" disabled aria-label="Next option (j)" data-nav="next">${icon('chevronDown')}</button>`}
      <span class="op-kbd" aria-hidden="true"><kbd>j</kbd><kbd>k</kbd></span>
    </div>
  </div>
  <header class="card op-head">
    <div class="op-head-main">
      <div class="op-tags">
        ${x.shortlist_rank ? `<span class="op-rank">Shortlist #${x.shortlist_rank}</span>` : x.close_match ? '<span class="op-rank muted">Close match</span>' : '<span class="op-rank muted">Not a close match</span>'}
        ${o.private ? privateBadge() : `<span class="badge outline">${esc(o.source_label || o.source)}</span>`}
        ${(o.also_listed || []).map((a) => `<span class="badge outline" title="Also listed">also on ${esc(a.source)}</span>`).join('')}
        ${x.fallback ? '<span class="badge warn">Possibly low quality · only close match</span>' : ''}
      </div>
      <h1 class="op-title">${safeUrl(o.source_url) ? `<a href="${esc(safeUrl(o.source_url))}" target="_blank" rel="noopener noreferrer">${esc(o.title)}<span class="op-ext">${icon('external')}</span></a>` : esc(o.title)}</h1>
      <div class="op-who"><span class="op-who-ic">${icon(who.org ? 'layers' : 'users')}</span><span>${whoLink}</span>${who.org && who.lead_name && who.lead_name !== who.org.name ? `<span class="faint">· led by ${esc(who.lead_name)}</span>` : ''}${site ? `<span class="faint">·</span>${site}` : ''}</div>
      ${o.what ? `<div class="op-what">${claimedBadge()}<p>${esc(o.what)}</p></div>` : ''}
    </div>
    <dl class="op-facts">
      <div class="f-gate"><dt>Quality gate</dt><dd>${gateBadgeFor(x.gate)}<span class="op-fsub">${gateSummary(x)}</span></dd></div>
      <div class="f-fit"><dt>Fit</dt><dd><span class="op-big">${fit100(x.fit.score)}</span><span class="op-of">/100</span>${meter(x.fit.score, 'Fit')}</dd></div>
      ${claimsFact(x)}
      <div><dt>Ask</dt><dd><span class="op-big sm">${askText(o.amount)}</span><span class="op-fsub">${o.amount?.ideal && o.amount.ideal !== o.amount.min ? 'minimum to ideal' : 'minimum'}</span></dd></div>
      <div><dt>Closes</dt><dd><span class="op-big sm">${c ? esc(fmtDate(c)) : 'No deadline'}</span>${c ? `<span class="op-fsub">${esc(c < Date.now() ? 'closed' : relTime(c))}</span>` : '<span class="op-fsub">open listing</span>'}</dd></div>
      <div class="f-dec" id="op-fact-dec"><dt>Your decision</dt><dd>${decisionFact(d)}</dd></div>
    </dl>
  </header>
  `;
}
// Phones only (CSS): a slim bar with the gate, the fit and the decision, so the form is one tap away on a long page.
function stickyHtml(x) {
  const d = latestDecision(x.id);
  return `<div class="op-sticky-in">${gateBadgeFor(x.gate, true)}<span class="op-sticky-fit"><b>${fit100(x.fit.score)}</b> fit</span>
    <span class="op-sticky-dec">${d ? `<span class="op-dec ${esc(d.decision)}">${esc(DEC_LABEL[d.decision] || d.decision)}${d.amount ? ` ${money(d.amount)}` : ''}</span>` : '<span class="muted">Undecided</span>'}</span>
    <button type="button" class="btn sm primary" data-jump="op-decide-slot">${d ? 'Change' : 'Decide'}</button></div>`;
}
// The summary strip's claims cell: verified platform records, what the applicant claims, and tool research, kept apart.
function claimsFact(x) {
  const o = x.opportunity;
  const sg = o.signals || {};
  const verified = [...(sg.prior_grants || []), ...(sg.platform_funding || []), ...(sg.endorsements || [])].filter((v) => v.status === 'verified' && v.kind !== 'origin').length;
  const claimed = (o.claims || []).filter((c) => c.text).length;
  const t = x.research?.claims?.tally || {};
  const sup = t.supported || 0, part = t['partly supported'] || 0, contra = t.contradicted || 0;
  const cited = (x.research?.claims?.claims || []).filter(citedWorkOnly).length;
  const research = x.research?.ran_at ? [sup && `${sup} supported`, part && `${part} partly${cited ? ` (${cited} about cited work)` : ''}`, contra && `${contra} contradicted`].filter(Boolean).join(' · ') || 'nothing confirmed' : 'not researched';
  return `<div class="f-claims"><dt>Claims and records</dt><dd><span class="op-big sm">${num(verified)} verified</span><span class="op-fsub">${num(claimed)} claimed by applicant · tool research: ${esc(research)}</span><button type="button" class="link-btn op-jump" data-goto="op-claims-h">See every claim</button></dd></div>`;
}
function decisionFact(d) {
  if (!d) return '<span class="op-big sm muted">Undecided</span><span class="op-fsub"><button type="button" class="link-btn op-jump" data-jump="op-decide-slot">Fund, Maybe or Pass</button></span>';
  return `<span class="op-dec ${esc(d.decision)}">${esc(DEC_LABEL[d.decision] || d.decision)}${d.amount ? ` <span class="amt">${money(d.amount)}</span>` : ''}</span><span class="op-fsub">${esc(relTime(d.at))}</span>`;
}


// ---------- decision memo: one option, gate, fit, claims with status and source, the funder's thesis and decision ----------
function memoMarkdown(x) {
  const o = x.opportunity, g = x.gate, f = x.fit;
  const s = state.session || {};
  const words = (k) => (s.statements || []).filter((t) => t.kind === k).map((t) => `> ${t.text}`).join('\n>\n');
  const a = o.amount || {};
  const askLine = a.min == null ? 'not stated' : a.ideal && a.ideal !== a.min ? `${money(a.min)} minimum, ${money(a.ideal)} ideal` : money(a.min);
  const d = latestDecision(x.id);
  const R = x.research;
  const sig = o.signals || {};
  const verified = [...(sig.prior_grants || []), ...(sig.platform_funding || []), ...(sig.endorsements || [])];
  const L = [];
  L.push(`# ${o.title}`, '');
  L.push(`Decision memo from ThesisMap, ${fmtDateTime(new Date())}. Listing: ${o.source_url || o.source_label} (fetched ${fmtDate(o.fetched_at)}).`, '');
  L.push(`- Applicant: ${o.who?.org?.name || o.who?.name || 'not named'}`, `- Ask: ${askLine}`, `- Closes: ${o.closes_at ? fmtDate(o.closes_at) : 'no deadline'}`, `- Shortlist rank: ${x.shortlist_rank ? `#${x.shortlist_rank}` : 'not shortlisted'}`, '');
  L.push('## Quality gate (checked first)', '', `Verdict: **${isException(x) ? 'passes by exception' : g.passed ? 'passes' : 'fails'}**${x.fallback ? ' (shown only as the closest fit: possibly low quality, but the only close match)' : ''}${isException(x) ? '. The exception lets a small first ask through without a verified record; in the back-test such grants delivered at about the base rate, so read it as a chance, not a track record.' : ''}`, '');
  const ownOnly = !(sig.prior_grants || []).some((v) => v.status === 'verified' && v.amount) && (sig.platform_funding || []).some((v) => v.status === 'verified' && v.amount && !v.pending && v.kind !== 'origin');
  for (const c of g.checks) L.push(`- ${checkName(c)}: **${c.result === 'n/a' ? 'not applicable' : c.id === 'track' && isException(x) && c.result === 'pass' ? 'passed by exception' : c.result}**. ${c.reason}${/[.!?)]$/.test(String(c.reason || '').trim()) ? '' : '.'}${c.id === 'absorb' && ownOnly && /largest verified funding/i.test(c.reason || '') ? ' That verified funding is money already given to this same project on the platform, not an earlier grant the team has handled.' : ''}`);
  L.push('', '## Fit to the thesis (scored separately)', '', `Fit ${fit100(f.score)} of 100 (threat fit ${fit100(f.threat_fit)}, size fit ${fit100(f.size_fit)}). ${f.size_reason}`, '');
  const top = fitBest(f); const isTop = (p) => top && p.template === top.template && p.step === top.step && p.intervention === top.intervention;
  for (const p of [...(f.paths || [])].sort((a, b) => Number(isTop(b)) - Number(isTop(a))).slice(0, 4)) L.push(`- Addresses "${p.step_label}" in ${p.template_name} via ${String(p.intervention_name || '').toLowerCase()}; the funder's stance on this step: ${stanceLabel(p.step_state)}.${isTop(p) ? ' The fit rests on this path.' : ''}`);
  L.push('', '## Claims and records', '', 'Listings are self-reported. Only platform records are verified; tool research is never called verified.', '');
  for (const c of (o.claims || []).filter((c) => c.text)) L.push(`- [claimed by applicant] ${c.label}: ${plainText(c.text)}${c.source_url ? ` (source: ${c.source_url})` : ''}`);
  for (const v of verified) L.push(`- [${v.status}] ${plainText(v.text)}${v.source_url ? ` (source: ${v.source_url})` : ''}`);
  if (R?.claims?.claims?.length) {
    L.push('', `Tool research, ${fmtDate(R.ran_at)}${R.llm ? `, with ${R.llm}` : ', without Claude (public APIs and rules)'}:`, '');
    for (const c of R.claims.claims) L.push(`- [${VERDICT_WORD[c.verdict] || c.verdict}${citedWorkOnly(c) ? ', about cited work' : ''}] "${plainText(c.span)}". ${c.reason}${(c.evidence || []).filter((e) => e.url).slice(0, 2).map((e) => ` (${e.tool}: ${e.url})`).join('')}`);
  }
  L.push('', '## The funder\'s thesis, in their words', '');
  if (words('goal')) L.push('What they want to change:', '', words('goal'), '');
  if (words('worry')) L.push('How it goes wrong:', '', words('worry'), '');
  if (s.first_read) L.push(`First read, recorded and locked ${fmtDateTime(s.first_read.at)} before any recommendation:`, '', `> ${s.first_read.text}`, '');
  L.push('## Decision', '', d ? `**${d.decision}**${d.amount ? ` ${money(d.amount)}` : ''}, recorded ${fmtDateTime(d.at)}, tool rank ${d.tool_rank ?? 'n/a'}, gate ${d.gate_passed == null ? (d.gate_at_decision ? (d.gate_at_decision.by_exception ? 'passed by exception' : d.gate_at_decision.passed ? 'passed' : 'failed') : 'n/a') : d.gate_passed ? (d.gate_at_decision?.by_exception || isException(x) ? 'passed by exception' : 'passed') : 'failed'}.${d.note ? `\n\n> ${d.note}` : ''}` : 'No decision recorded yet.', '');
  return L.join('\n');
}
const VERDICT_WORD = { supported: 'supported by tool research', 'partly supported': 'partly supported', contradicted: 'contradicted', 'not found': 'not found', 'could not check': 'could not check' };
function downloadMemo(x) {
  const blob = new Blob([memoMarkdown(x)], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `thesismap-memo-${String(x.opportunity.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'option'}.md`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The small-ask rule: a track-record pass with no record behind it.
const ordinal = (n) => { const v = Math.round(n); const t = v % 100; const s = t >= 11 && t <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th'); return `${v}${s}`; };
function isException(x) { return x.gate.passed && x.gate.checks.some((c) => c.id === 'track' && c.result === 'pass' && !(c.evidence || []).length && /little public record/i.test(c.reason || '')); }
function gateSummary(x) {
  const ch = x.gate.checks;
  const exc = ch.filter((c) => c.id === 'track' && isException(x)).length;
  const pass = ch.filter((c) => c.result === 'pass').length - exc;
  const fail = ch.filter((c) => c.result === 'fail').length;
  const unk = ch.filter((c) => c.result === 'unknown').length;
  const na = ch.filter((c) => c.result === 'n/a').length;
  // A track record that rests only on tool research is weaker than a platform record: say so where the gate is summarised.
  const tr = ch.find((c) => c.id === 'track' && c.result === 'pass' && (c.evidence || []).length);
  const toolOnly = tr && tr.evidence.every((e) => /tool research/i.test(`${e.kind || ''} ${e.verified_by || ''}`));
  return [pass && `${num(pass)} passed`, exc && `${num(exc)} by exception`, fail && `${num(fail)} failed`, unk && `${num(unk)} unknown`, na && `${num(na)} not applicable`, toolOnly && 'track record from tool research only, no verified record'].filter(Boolean).join(' · ');
}

function gateHtml(x) {
  const g = x.gate;
  // When no earlier verified grant exists, the "largest verified funding" behind the proportion check is this project's own platform funding.
  const sgs = x.opportunity.signals || {};
  const ownFundingOnly = !(sgs.prior_grants || []).some((v) => v.status === 'verified' && v.amount) && (sgs.platform_funding || []).some((v) => v.status === 'verified' && v.amount && !v.pending && v.kind !== 'origin');
  const checks = g.checks.map((c) => {
    // A pass granted by the small-ask rule (no record, small first ask) is shown as an exception, in amber.
    const exception = c.id === 'track' && c.result === 'pass' && !(c.evidence || []).length && /little public record/i.test(c.reason || '');
    if (exception) {
      return `<li class="unknown op-exception"><span class="ic" aria-hidden="true">${icon('check')}</span><div>
      <div class="op-checkhead"><span class="lbl">${esc(checkName(c))}</span><span class="op-checkres unknown">Passed by exception</span></div>
      <div class="why">${esc(c.reason)}</div>
      <div class="op-exc-note">${icon('info')}<span>No record was found. A rule in the gate settings lets small first asks through, so treat this pass as a chance given, not a record checked.</span></div>
    </div></li>`;
    }
    const ev = (c.evidence || []).map((e) => `<li><span class="op-evkind">${esc(e.kind)}</span><span class="op-evtext">${esc(unescapeMd(e.text))}</span><span class="op-evsrc">${e.verified_by ? `<span class="faint">${esc(e.verified_by)}</span>` : ''}${srcLink(e.source_url)}</span></li>`).join('');
    return `<li class="${checkCls(c.result)}"><span class="ic" aria-hidden="true">${icon(CHECK_ICON[c.result] || 'minus')}</span><div>
      <div class="op-checkhead"><span class="lbl">${esc(checkName(c))}</span><span class="op-checkres ${checkCls(c.result)}">${esc(STATUS_WORD[c.result] || c.result)}</span></div>
      <div class="why">${esc(c.reason)}${c.source_url ? ` ${srcLink(c.source_url)}` : ''}</div>
      ${c.id === 'absorb' && ownFundingOnly && /largest verified funding/i.test(c.reason || '') ? `<div class="op-exc-note">${icon('info')}<span>The verified funding here is money already given to this same project on the platform, not an earlier grant the team has handled.</span></div>` : ''}
      ${ev ? `<ul class="op-evlist" aria-label="Evidence">${ev}</ul>` : ''}
    </div></li>`;
  }).join('');
  return `<section class="card op-sec op-gate ${g.passed ? 'is-pass' : 'is-fail'}" aria-labelledby="op-gate-h">
    <div class="card-head"><span class="op-secic">${icon(g.passed ? 'shieldCheck' : 'shield')}</span><div class="op-sechead"><h2 id="op-gate-h">Quality gate</h2><span class="sub">Checked before fit. A good idea from a team that cannot use the money well is not fundable.</span></div><span class="op-right">${gateBadgeFor(g)}</span></div>
    <div class="card-body">
      ${x.fallback ? `<div class="callout warn op-callout">${icon('warn')}<div><b>Possibly low quality, but the only close match:</b> this option failed the quality gate. It is shown because nothing that fits passed.</div></div>` : ''}
      ${g.little_public_record ? `<div class="callout warn op-callout">${icon('warn')}<div><b>Little public record.</b> No verified prior grants, platform funding or endorsements were found, so everything below is the applicant’s own account. Read the claims and their sources yourself.</div></div>` : ''}
      <ul class="gate-list op-gatelist">${checks}</ul>
    </div>
  </section>`;
}

// Ties the option to the funder's locked first read: the kinds of work they named before seeing anything.
// The arithmetic behind the fit score, from the figures on this card (config/ranking.json holds the weights).
function fitMath(f) {
  const per = f.per_template || [];
  const parts = per.filter((t) => t.weight > 0).map((t) => ({ id: t.id, w: t.weight, s: t.tfit || 0, v: t.weight * (t.tfit || 0) }));
  const maxPart = Math.max(0, ...parts.map((p) => p.v));
  const top = parts.find((p) => p.v === maxPart);
  const sumW = per.reduce((a, t) => a + (t.weight || 0), 0) || 1;
  const avg = parts.reduce((a, p) => a + p.v, 0) / sumW;
  const factor = f.threat_fit ? f.score / f.threat_fit : null;
  const r = (v) => Math.round(v * 100);
  return `<b>How the ${r(f.score)} is made.</b> Threat fit ${r(f.threat_fit)} = 0.8 × the best weighted score (${top ? `${esc(templateName(top.id))}, ${r(top.s)} × ${top.w.toFixed(1)} = ${r(maxPart)}` : r(maxPart)}) + 0.2 × the weighted average across your threat models (${r(avg)}). Fit ${r(f.score)} = threat fit ${r(f.threat_fit)} × size factor ${factor != null ? factor.toFixed(2) : '—'}, where the size factor falls when the ask does not suit your grant size.`;
}

// Counterfactual: would others fund this anyway? Public signals only, the same rule the portfolio uses.
function othersHtml(x) {
  const o = x.others_likely;
  if (!o) return '';
  const L = { high: 'High', medium: 'Medium', low: 'Low' }[o.level] || o.level;
  return `<div class="op-fr op-others">${icon('users')}<span>Others likely to fund it anyway: <b>${esc(L)}</b>. <span class="muted">${o.reasons.length ? esc(`${o.reasons.join('; ').replace(/^./, (c) => c.toUpperCase())}.`) : 'No public sign of other funders (pending offers, money raised, endorsements).'} Your grant counts for more where this is low.</span></span></div>`;
}

function firstReadLink(x) {
  const fr = state.session?.first_read;
  if (!fr?.interventions) return '';
  const named = Object.keys(fr.interventions);
  const here = Object.entries(x.interventions || {}).filter(([, v]) => (v?.score ?? 0) >= 0.5).map(([k]) => k);
  const both = here.filter((k) => named.includes(k));
  const name = (k) => state.library?.interventionById?.[k]?.name || k;
  if (!both.length) return `<div class="op-fr">${icon('lock')}<span>Not a kind of work your first read named. <span class="muted">You named ${esc(named.map(name).join(', ').toLowerCase() || 'no specific kind of work')}.</span></span></div>`;
  return `<div class="op-fr is-match">${icon('lock')}<span>Matches your first read: <b>${esc(both.map(name).join(', '))}</b>. <span class="muted">Named before you saw any recommendation.</span></span></div>`;
}

function fitHtml(x) {
  const f = x.fit;
  // The path the fit rests on (weighted by how far each threat model fits you) comes first and is marked.
  const top = fitBest(f);
  const isTop = (p) => top && p.template === top.template && p.step === top.step && p.intervention === top.intervention;
  const paths = [...(f.paths || [])].sort((a, b) => Number(isTop(b)) - Number(isTop(a)));
  const pathRow = (p) => `<li class="op-path">
      <div class="op-path-main">
        ${isTop(p) ? '<span class="badge outline op-path-top" title="The path the fit score rests on, after weighting by how far each threat model fits you">Fit rests on this</span>' : ''}
        <div class="op-path-line">Addresses <b>${esc(p.step_label)}</b> in ${esc(p.template_name)} via <b>${esc(String(p.intervention_name || '').toLowerCase())}</b></div>
        <div class="op-path-meta">
          <span class="op-stance${p.step_state === 'unanswered' || p.step_state === 'skipped' ? ' muted' : ''}" title="Your stance on this step, from the thesis conversation">${icon('flag')}You: ${esc(stanceLabel(p.step_state))}</span>
          ${p.evidence?.length ? `<span class="op-words"><span class="k">Words in the listing</span>${p.evidence.map((w) => `<span class="op-word">${esc(w)}</span>`).join('')}</span>` : ''}
        </div>
        ${p.structure ? `<div class="op-struct"><div class="op-struct-k"><span class="inference-label">${icon('sparkle')}Tool inference</span> Structured reading, ${pct(p.structure.mean)}${p.structure.spread != null ? ` ± ${Math.round(p.structure.spread * 50)}` : ''} support${p.structure.span ? ', from this passage:' : ''}</div>${p.structure.span ? aquote(p.structure.span) : ''}</div>` : ''}
      </div>
      <div class="op-path-score" title="Contribution to fit: match strength × how much this step matters to you">${fit100(p.contrib)}</div>
    </li>`;
  const first = paths.slice(0, 3).map(pathRow).join('');
  const rest = paths.slice(3).map(pathRow).join('');
  const per = (f.per_template || []).map((t) => `<li><span class="truncate">${esc(templateName(t.id))}</span><span class="faint">weight ${Number(t.weight).toFixed(1)}</span><b>${fit100(t.tfit)}</b></li>`).join('');
  return `<section class="card op-sec op-fit" aria-labelledby="op-fit-h">
    <div class="card-head"><span class="op-secic">${icon('target')}</span><div class="op-sechead"><h2 id="op-fit-h">Fit to your threat models</h2><span class="sub">Scored separately from the gate and never combined with it.</span></div><span class="op-right op-fitscore"><b>${fit100(f.score)}</b><span>/100</span></span></div>
    <div class="card-body">
      <div class="op-parts">
        <div class="op-part"><div class="k">Threat fit</div><div class="v"><b>${fit100(f.threat_fit)}</b>${meter(f.threat_fit, 'Threat fit')}</div><div class="d">How strongly the work bears on the steps in your threat models.</div></div>
        <div class="op-part"><div class="k">Size fit</div><div class="v"><b>${fit100(f.size_fit)}</b>${meter(f.size_fit, 'Size fit')}</div><div class="d">${esc(f.size_reason || '')}</div></div>
        ${per ? `<div class="op-part"><div class="k">By threat model</div><ul class="op-per">${per}</ul></div>` : ''}
      </div>
      <p class="op-note op-math">${fitMath(x.fit)}</p>
      ${firstReadLink(x)}
      ${othersHtml(x)}
      ${paths.length ? `<h3 class="op-h3">How it connects <span class="pill-count">${num(paths.length)}</span></h3><ol class="op-paths">${first}</ol>${rest ? `<details class="disclose op-morepaths"><summary>${plural(paths.length - 3, 'more path')}</summary><ol class="op-paths">${rest}</ol></details>` : ''}` : '<p class="muted op-none">No step in your threat models matched this listing.</p>'}
    </div>
  </section>`;
}

function claimsHtml(x) {
  const o = x.opportunity;
  const claims = (o.claims || []).filter((c) => c.text);
  const s = o.signals || {};
  const groups = [['Prior grant', s.prior_grants], ['Platform funding', s.platform_funding], ['Endorsement', s.endorsements]];
  // An "origin" record says where the listing was imported from: a platform fact, but not funding or a track record.
  const records = groups.flatMap(([kind, arr]) => (arr || []).map((v) => ({ ...v, origin: v.kind === 'origin', kind: v.kind === 'origin' ? 'Where the listing came from (not a track record)' : kind })));
  const a = o.amount || {};
  const claimRows = claims.map((c) => `<tr>
      <td class="op-c-status">${claimedBadge()}</td>
      <td class="op-c-what"><div class="op-c-label">${esc(c.label)}</div><div class="op-c-text">${longText(c.text)}</div></td>
      <td class="op-c-src">${srcLink(c.source_url) || (o.private ? '<span class="faint">Your upload</span>' : '<span class="faint">No link</span>')}</td>
    </tr>`).join('');
  const recRows = records.map((v) => `<tr>
      <td class="op-c-status">${v.status === 'verified' ? verifiedBadge() : `<span class="badge claimed">${esc(v.status || 'claimed by applicant')}</span>`}</td>
      <td class="op-c-what"><div class="op-c-label">${esc(v.kind)}</div><div class="op-c-text">${esc(v.text)}</div>${v.verified_by ? `<div class="op-c-by">${icon('check')}${esc(v.verified_by)}${v.checked_at ? `, checked ${esc(fmtDate(v.checked_at))}` : ''}</div>` : ''}</td>
      <td class="op-c-src">${srcLink(v.source_url) || '<span class="faint">No link</span>'}</td>
    </tr>`).join('');
  const askVerified = /verified/i.test(a.status || '');
  const askRow = a.min != null || a.ideal != null ? `<tr>
      <td class="op-c-status">${askVerified ? verifiedBadge() : `<span class="badge claimed">${esc(a.status || 'claimed by applicant')}</span>`}</td>
      <td class="op-c-what"><div class="op-c-label">Amount asked</div><div class="op-c-text">${a.min != null ? `${esc(money(a.min))} minimum` : ''}${a.ideal != null && a.ideal !== a.min ? `${a.min != null ? ', ' : ''}${esc(money(a.ideal))} ideal` : ''}${a.currency && a.currency !== 'USD' ? ` (${esc(a.currency)})` : ''}</div><div class="op-c-by">${icon('info')}${esc(a.status || 'Platform field')}: what they are asking for, not a judgement of the plan</div></td>
      <td class="op-c-src">${srcLink(a.source_url || o.source_url) || '<span class="faint">No link</span>'}</td>
    </tr>` : '';
  const verifiedN = records.filter((v) => v.status === 'verified' && !v.origin).length;
  return `<section class="card op-sec op-claims" aria-labelledby="op-claims-h">
    <div class="card-head"><span class="op-secic">${icon('file')}</span><div class="op-sechead"><h2 id="op-claims-h">Claims and records</h2><span class="sub">Listings are self-reported. Only platform records are verified; everything the applicant wrote stays “claimed by applicant”.</span></div><span class="op-right op-counts"><span>${num(claims.length)} claimed by applicant</span><span class="sep"></span><span>${num(verifiedN)} verified record${verifiedN === 1 ? '' : 's'}${askVerified ? ' · ask from the platform' : ''}</span></span></div>
    <div class="op-tablewrap"><table class="table op-ctable">
      <thead><tr><th scope="col" class="op-c-status">Status</th><th scope="col">What it says</th><th scope="col" class="op-c-src">Source</th></tr></thead>
      <tbody>
        <tr class="op-grp"><th colspan="3" scope="colgroup">What the applicant says <span class="pill-count">${num(claims.length)}</span></th></tr>
        ${claimRows || '<tr><td colspan="3" class="op-c-empty">No claims in this listing beyond its title.</td></tr>'}
        <tr class="op-grp"><th colspan="3" scope="colgroup">Records <span class="pill-count">${num(records.length + (askRow ? 1 : 0))}</span></th></tr>
        ${askRow}${recRows || `<tr><td colspan="3" class="op-c-empty">No prior grants, platform funding or endorsements on record.${x.gate.little_public_record ? ' Little public record.' : ''}</td></tr>`}
      </tbody>
    </table></div>
  </section>`;
}

// ---------- tool research ----------
const TALLY = [['supported', 'research'], ['partly supported', 'partly'], ['contradicted', 'contradicted'], ['not found', 'notfound'], ['could not check', 'unchecked']];
function researchHtml(x, run) {
  const R = x.research || {};
  const running = run || ['queued', 'running'].includes(R.state);
  const done = !!R.ran_at;
  const claudeOn = !!state.status?.llm?.enabled;
  const runTitle = claudeOn ? 'With Claude on: about two minutes and roughly $1.80 in model calls per option' : 'Without Claude: public APIs and rules only, about a minute, no model cost';
  const btn = `<button class="btn${done ? '' : ' primary'}" id="op-run" title="${esc(runTitle)}"${running ? ' disabled' : ''}>${icon(done ? 'refresh' : 'bolt')}${running ? 'Researching…' : done ? 'Re-run' : 'Run research'}</button>`;
  let body = '';
  if (running) body = runningPanel(x, R);
  else if (R.state === 'error' && !done) body = emptyState({ ic: 'warn', title: 'Research could not finish', body: 'The last run stopped with an error. Public APIs are sometimes slow or rate-limited; try again in a minute.' });
  else if (!done) body = `<div class="op-noresearch">${emptyState({ ic: 'search', title: 'Not researched yet', body: `Research agents check the applicant’s claims against public APIs (arXiv, Semantic Scholar, GitHub, Manifund and others), look up past delivery, read the theory of change into your threat-model steps and gather review evidence. ${state.status?.llm?.enabled ? 'With Claude on it takes about two minutes.' : 'Without Claude it uses evidence tools and rules only, usually about a minute.'}` })}</div>`;
  else body = researchDone(x, R);
  return `<section class="card op-sec op-research" aria-labelledby="op-res-h" id="op-research">
    <div class="card-head"><span class="op-secic">${icon('search')}</span><div class="op-sechead"><h2 id="op-res-h">Tool research</h2><span class="sub">${done ? `Ran ${esc(fmtDateTime(R.ran_at))} ${R.llm ? `with ${esc(R.llm)}` : 'without Claude (evidence tools and rules only)'}` : 'Public evidence gathered by research agents, then judged'}</span></div><span class="op-right">${btn}</span></div>
    ${body}
  </section>`;
}

const STAGE_NAMES = { text: 'Reading the full application', claims: 'Checking claims', delivery: 'Looking up past delivery', structure: 'Reading the theory of change', review: 'Gathering review evidence' };
function stageClass(p, k) { if (!p) return ''; if (p.stages_done?.includes(k)) return 'is-done'; return p.stage === k ? 'is-current' : ''; }
function stageNote(p) {
  if (!p) return 'Waiting for the server to report progress.';
  if (p.stage === 'queued') return p.position > 1 ? `Queued behind ${p.position - 1} other run${p.position > 2 ? 's' : ''}.` : 'Queued: starts in a moment.';
  return `Now: ${STAGE_NAMES[p.stage] || p.stage}. ${(p.stages_done || []).filter((k) => k !== 'text').length} of 4 stages done.`;
}
function markStages(host, p) {
  const ol = host.querySelector('.op-stages');
  if (!ol || !p) return;
  ol.classList.add('has-progress');
  ol.querySelectorAll('li').forEach((li, i) => { const k = li.dataset.stage; li.className = stageClass(p, k); const n = li.querySelector('.n'); const done = p.stages_done?.includes(k); if (n && (done ? !n.querySelector('svg') : n.querySelector('svg'))) n.innerHTML = done ? icon('check') : String(i + 1); });
  const f = host.querySelector('#op-run-foot'); if (f) f.firstChild.textContent = `${stageNote(p)} `;
}
function runningPanel(x, R) {
  const started = researchStart(x.id) || Date.now();
  const claude = state.status?.llm?.enabled;
  const stages = [
    ['claims', 'Claims checked against public APIs', 'Each checkable claim (papers, code, grants, organisations) looked up at the source.'],
    ['delivery', 'Past delivery', 'Earlier funded projects by the same people, and whether they reported back.'],
    ['structure', 'Structured reading', 'The theory of change read into steps of the threat models.'],
    ['review', 'Review evidence', 'Budget against comparable grants, prior work, plan specificity' + (claude ? ', reviewer panel.' : '.')],
  ];
  return `<div class="op-run" role="status" aria-live="polite">
    <div class="op-run-top">
      <span class="op-spin" aria-hidden="true"></span>
      <div class="op-run-title"><b>${R.state === 'queued' ? 'Queued for research' : 'Researching this option'}</b><span>Runs in the background on the server. Keep working: open other options or leave this page, and a notice appears when it is done.</span></div>
      <div class="op-run-time"><span class="k">Elapsed</span><span class="v" id="op-elapsed" data-start="${started}">${elapsed(Date.now() - started)}</span><span class="k">${claude ? 'about 2 min with Claude' : 'usually about a minute'}</span></div>
    </div>
    <div class="op-run-bar" aria-hidden="true"><span></span></div>
    <ol class="op-stages${R.progress ? ' has-progress' : ''}">${stages.map(([k, t, d], i) => `<li style="--i:${i}" data-stage="${k}" class="${stageClass(R.progress, k)}"><span class="n">${R.progress?.stages_done?.includes(k) ? icon('check') : i + 1}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join('')}</ol>
    <p class="op-run-foot" id="op-run-foot">${esc(stageNote(R.progress))} Results replace this panel when the run finishes${x.research?.ran_at ? '; the previous results stay on record until then' : ''}.</p>
  </div>`;
}

function researchDone(x, R) {
  const t = R.claims?.tally || {};
  const cl = R.claims?.claims || [];
  const d = R.delivery;
  const st = R.structure;
  const rv = R.review;
  const tabs = [
    { id: 'claims', label: 'Claims checked', n: cl.length },
    { id: 'delivery', label: 'Past delivery', n: d ? (d.past || []).length : null, off: !d },
    { id: 'structure', label: 'Theory of change', n: st?.steps?.length || 0, off: !st?.steps?.length },
    { id: 'review', label: 'Review evidence', n: null, off: !rv },
  ];
  const tallyBadges = TALLY.map(([k]) => (t[k]
    ? `<button type="button" class="op-tally" data-vfilter="${esc(k)}" aria-pressed="false" title="Show only these claims">${verdictBadge(k).replace('</span>', ` <b>${num(t[k])}</b></span>`)}</button>`
    : `<span class="op-tally zero">${verdictBadge(k).replace('</span>', ' <b>0</b></span>')}</span>`)).join('');
  const summaryBits = [];
  if (d) summaryBits.push(`<span>Past delivery: <b>${esc(d.status)}</b>${d.rate != null ? ` (${num(d.delivered)} of ${num(d.delivered + d.no_report)})` : ''}</span>`);
  if (rv?.budget?.percentile != null) summaryBits.push(`<span>Ask at the <b>${ordinal(rv.budget.percentile)}</b> percentile of comparable grants</span>`);
  if (rv?.overall_median != null) summaryBits.push(`<span>Reviewer panel median <b>${esc(rv.overall_median)}/5</b></span>`);
  return `<div class="op-res-sum">
      <div class="op-tallies" aria-label="Claims checked, by verdict">${tallyBadges}</div>
      ${summaryBits.length ? `<div class="op-res-bits">${summaryBits.join('<span class="sep" aria-hidden="true"></span>')}</div>` : ''}
      ${(() => { const n = cl.filter(citedWorkOnly).length; return n ? `<p class="op-note op-note-cited">${num(n)} of the ${num(t['partly supported'] || 0)} “partly supported” ${n === 1 ? 'is' : 'are'} public records of work the applicant cites, not of the applicant’s own part in it.</p>` : ''; })()}
      <p class="op-note">“Supported by tool research” means the tool found public evidence. It is weaker than a platform record: open the source before relying on it.</p>
    </div>
    <div class="tabs op-rtabs" role="tablist" aria-label="Research results">${tabs.map((tb, i) => `<button class="tab" role="tab" id="op-rt-${tb.id}" aria-controls="op-rp-${tb.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-rt="${tb.id}">${esc(tb.label)}${tb.n != null ? `<span class="count">${num(tb.n)}</span>` : ''}</button>`).join('')}</div>
    <div class="op-rpanel" role="tabpanel" id="op-rp-claims" aria-labelledby="op-rt-claims">${rClaims(cl)}</div>
    <div class="op-rpanel" role="tabpanel" id="op-rp-delivery" aria-labelledby="op-rt-delivery" hidden>${rDelivery(d)}</div>
    <div class="op-rpanel" role="tabpanel" id="op-rp-structure" aria-labelledby="op-rt-structure" hidden>${rStructure(st)}</div>
    <div class="op-rpanel" role="tabpanel" id="op-rp-review" aria-labelledby="op-rt-review" hidden>${rReview(rv)}</div>`;
}

// A partly-supported verdict that rests on a record of cited work, not of the applicant (src/research/claims.js says so in its reason).
function citedWorkOnly(c) { return c.verdict === 'partly supported' && /does not clearly name the applicant/i.test(c.reason || ''); }
function rClaims(cl) {
  if (!cl.length) return '<p class="op-none muted">No checkable claims found: nothing in the listing names a paper, repository, grant or organisation that a public API could confirm.</p>';
  // Most telling first: contradicted, supported, partly supported, then not found and could not check.
  const ORDER = { contradicted: 0, supported: 1, 'partly supported': 2, 'not found': 3, 'could not check': 4 };
  const sorted = cl.map((c, i) => ({ c, i })).sort((a, b) => (ORDER[a.c.verdict] ?? 5) - (ORDER[b.c.verdict] ?? 5) || a.i - b.i).map((x) => x.c);
  const FIRST = 4; // the most telling first; the rest one tap away
  return `<ol class="op-checked">${sorted.map((c, i) => `<li data-verdict="${esc(c.verdict)}"${i >= FIRST ? ' data-more hidden' : ''}>
      <div class="op-ck-badges">${verdictBadge(c.verdict)}${claimedBadge()}${citedWorkOnly(c) ? '<span class="badge outline op-cited-only" title="The public record is of the work the applicant cites; it does not show the applicant did it">about cited work</span>' : ''}${c.type ? `<span class="op-cktype">${esc(String(c.type).replace(/_/g, ' '))}</span>` : ''}</div>
      ${aquote(c.span)}
      <div class="op-ck-why"><span>${esc(c.reason)}</span><span class="op-method">Method: ${esc(c.method || c.extracted_by || 'rules')}</span></div>
      ${c.evidence?.length ? `<details class="disclose op-evd-wrap"><summary>Evidence: ${c.evidence.length} lookup${c.evidence.length === 1 ? '' : 's'}${c.evidence.some((e) => safeUrl(e.url)) ? ', with sources' : ''}</summary><ul class="op-ev">${c.evidence.map((e) => `<li><span class="op-tool">${esc(e.tool)}</span><span class="op-evd">${esc(e.detail)}${e.ok === false && /could not be reached|HTTP (401|403|429|5\d\d)/i.test(e.detail || '') ? '<span class="op-evnote"> · our access failed, not a finding about the applicant</span>' : ''}</span>${srcLink(e.url)}</li>`).join('')}</ul></details>` : ''}
    </li>`).join('')}</ol>${sorted.length > FIRST ? `<button type="button" class="btn sm op-showall" data-showall>Show all ${num(sorted.length)} checked claims</button>` : ''}`;
}
function rDelivery(d) {
  if (!d) return '<p class="op-none muted">No past-delivery check in this run.</p>';
  const past = d.past || [];
  return `<div class="op-deliv">
      <div class="op-deliv-head"><span class="badge outline">${esc(d.status)}</span><span>${esc(d.summary)}</span>${srcLink(d.profile_url, 'Manifund profile')}</div>
      <div class="op-method">${esc(d.method || '')}${d.matched_by ? `; linked by ${esc(d.matched_by)}` : ''}</div>
      ${past.length ? `<div class="op-tablewrap"><table class="table op-ptable"><thead><tr><th>Earlier project</th><th>Started</th><th>Outcome</th><th class="num">Updates</th></tr></thead><tbody>${past.map((p) => `<tr>
          <td><div>${link(p.url, p.title)}</div>${p.final_report ? `<div class="op-fr"><span class="k">Final report, ${esc(p.final_report.date)}, self-reported</span>${aquote(p.final_report.excerpt)}</div>` : ''}${p.comparison ? `<div class="op-cmp"><span class="inference-label">${icon('sparkle')}Tool inference</span> Promises against report: <b>${esc(p.comparison.verdict)}</b>. ${esc(p.comparison.reason)}</div>` : ''}</td>
          <td class="nowrap">${esc(p.created)}</td><td><b>${esc(p.label)}</b></td><td class="num">${num(p.updates || 0)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div>`;
}
function rStructure(st) {
  if (!st?.steps?.length) return '<p class="op-none muted">No theory-of-change steps could be read from the listing.</p>';
  return `<div class="op-structw"><div class="inference op-inf"><span class="inference-label">${icon('sparkle')}Tool inference</span><span>The listing read into steps of the threat-model library (${esc(st.method || 'rules')}). Confidence is how sure the reading is, not how good the work is.</span></div>
    <ol class="op-tsteps">${st.steps.map((s) => `<li>${aquote(s.span)}<ul class="op-maps">${(s.maps_to || []).map((m) => `<li>${icon('arrowRight')}<span><b>${esc(m.label)}</b> <span class="muted">in ${esc(templateName(m.template))}</span></span><span class="op-conf">${meter(m.confidence, 'Confidence')}<b>${pct(m.confidence)}</b></span></li>`).join('')}</ul></li>`).join('')}</ol></div>`;
}
function rReview(rv) {
  if (!rv) return '<p class="op-none muted">No review evidence in this run.</p>';
  const b = rv.budget || {};
  const pa = rv.prior_art || {};
  const sp = rv.specificity;
  const crit = rv.criteria ? Object.entries(rv.criteria) : [];
  return `<div class="op-review">
    <div class="op-rv-method">${esc(rv.method || '')}</div>
    <div class="op-rv-grid">
      <div class="op-rv"><div class="k">Budget against comparable grants</div>
        ${b.percentile != null ? `<div class="op-pctl" role="img" aria-label="${esc(`Ask at percentile ${b.percentile}`)}"><span class="track"></span><span class="mark" style="left:${Math.max(0, Math.min(100, b.percentile))}%"><b>${ordinal(b.percentile)}</b></span></div>` : ''}
        <p>${esc(b.note || 'Not available.')}</p></div>
      <div class="op-rv"><div class="k">Plan specificity <span class="faint">(rule-based)</span></div>
        ${sp ? `<div class="op-spec"><b>${esc(sp.score)}</b><span>/5</span>${meter(sp.score / 5, 'Plan specificity')}</div><p>${num(sp.milestones)} milestone mentions, ${num(sp.numbers)} quantities${sp.budget_lines != null ? `, ${num(sp.budget_lines)} budget lines` : ''}; ${sp.success_criteria ? 'states success criteria' : 'no success criteria'}.</p>` : '<p>Not available.</p>'}</div>
    </div>
    <div class="op-rv"><div class="k">Prior work</div><p>${esc(pa.note || 'Not available.')}</p>
      ${(pa.similar_listings || []).length || (pa.similar_papers || []).length ? `<ul class="op-prior">${(pa.similar_listings || []).map((l) => `<li><span class="op-tool">Similar listing</span>${link(l.url, l.title)}</li>`).join('')}${(pa.similar_papers || []).map((pp) => `<li><span class="op-tool">Similar paper</span>${link(pp.url, `${pp.title}${pp.year ? ` (${pp.year})` : ''}`)}</li>`).join('')}</ul>` : ''}</div>
    ${crit.length || rv.overall_median != null ? `<div class="op-rv"><div class="k">Reviewer panel${rv.overall_median != null ? ` · median ${esc(rv.overall_median)}/5` : ''} <span class="inference-label">${icon('sparkle')}Tool inference</span></div><ul class="op-crit">${crit.map(([k, v]) => `<li><div class="op-crit-h"><b>${esc(k.replace(/_/g, ' '))}</b><span>median ${esc(v.median)}/5 <span class="faint">(range ${esc(v.min)} to ${esc(v.max)})</span></span></div>${(v.notes || []).filter((n) => n.quote).slice(0, 1).map((n) => `${aquote(n.quote)}<div class="muted op-small">${esc(n.reason)}</div>`).join('')}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}

function reliabilityHtml(x) {
  const rel = x.reliability || [];
  const configured = state.status?.reliability?.configured;
  const rows = rel.map((r) => `<li><div class="op-rel-name"><b>${esc(r.name || r.subject)}</b><span class="muted">${esc(r.role || '')}</span></div><div class="op-rel-st">${r.status === 'complete' ? `<span class="badge outline">${esc(r.label)}</span>${srcLink(r.report_url, 'Report')}` : `<span class="muted">${esc(r.status === 'little_public_record' ? 'Little public record' : r.status === 'not_configured' ? 'Not checked' : r.label || r.status)}</span>${srcLink(r.report_url, 'Report')}`}</div></li>`).join('');
  return `<section class="card op-sec op-rel" aria-labelledby="op-rel-h">
    <div class="card-head"><span class="op-secic">${icon('plug')}</span><div class="op-sechead"><h2 id="op-rel-h">Reliability checks</h2><span class="sub">Organisations and the bodies the application cites, checked in the background by the external reliability API.</span></div><span class="op-right"><span class="op-conn ${configured ? 'on' : ''}"><span class="dot ${configured ? 'on' : 'off'}"></span>${configured ? 'Connected' : 'Not connected'}</span></span></div>
    <div class="card-body">
      ${!configured && rel.length
        ? `<p class="op-note op-note-top">Not connected, so nothing here was checked. When it is (Data and connections), ${rel.length === 1 ? 'this organisation would be' : `these ${rel.length} organisations and bodies would be`} checked in the background: ${esc(rel.slice(0, 3).map((r) => r.name || r.subject).join(', '))}${rel.length > 3 ? ` and ${rel.length - 3} more` : ''}.</p>
          <details class="disclose op-rel-more"><summary>Show the ${rel.length === 1 ? 'one' : rel.length} that would be checked</summary><ul class="op-rellist">${rows}</ul></details>`
        : rel.length ? `<ul class="op-rellist">${rows}</ul>` : '<p class="muted op-none">Little public record: no organisation or cited bodies to check.</p>'}
    </div>
  </section>`;
}

let smallAskLimit = null;
async function loadSmallAskLimit() {
  if (smallAskLimit == null) { try { smallAskLimit = (await api('/api/config'))?.gate?.small_ask_without_record_usd || 0; } catch { smallAskLimit = 0; } }
  return smallAskLimit;
}
function decideHtml(x) {
  const d = latestDecision(x.id);
  const all = (state.session?.decisions || []).filter((e) => e.opportunity_id === x.id).slice().reverse();
  const typical = state.session?.funder?.money?.typical_grant?.best;
  const exc = isGateException(x.gate);
  const minAsk = x.opportunity.amount?.min;
  const ideal = x.opportunity.amount?.ideal;
  const clampAsk = (v) => (v == null ? v : Math.max(minAsk || 0, ideal ? Math.min(v, ideal) : v));
  const ph = exc && minAsk ? minAsk : clampAsk(typical);
  return `<section class="card op-decide" aria-labelledby="op-dec-h">
    <div class="card-head"><h2 id="op-dec-h">Your decision</h2>${d ? `<span class="op-right op-dec ${esc(d.decision)}">${esc(DEC_LABEL[d.decision] || d.decision)}</span>` : '<span class="op-right faint">Undecided</span>'}</div>
    <form class="card-body op-decform" id="op-decform">
      <div class="op-seg" role="radiogroup" aria-label="Decision">
        ${['fund', 'maybe', 'pass'].map((k) => `<button type="button" role="radio" aria-checked="${d?.decision === k}" data-d="${k}" class="op-segbtn ${k}">${icon(k === 'fund' ? 'check' : k === 'maybe' ? 'question' : 'x')}${DEC_LABEL[k]}</button>`).join('')}
      </div>
      <label class="field"><span>Amount <span class="faint">(optional)</span></span><span class="op-amt"><span class="cur">$</span><input class="input" name="amount" inputmode="decimal" autocomplete="off" placeholder="${ph ? esc(`e.g. ${ph >= 1000 ? String(Math.round(ph / 1000)) + 'k' : String(ph)}`) : 'e.g. 40k'}" value="${d?.amount ? esc(Number(d.amount).toLocaleString('en-GB')) : ''}"></span></label>
      ${exc ? '<p class="op-excnote" id="op-excnote" role="status" hidden></p>' : ''}
      <label class="field"><span>Why <span class="faint">(optional, kept in the log)</span></span><textarea class="textarea" name="note" rows="2" placeholder="What tipped it"></textarea></label>
      <button type="submit" class="btn primary op-save" disabled>Record decision</button>
      <p class="op-small muted">Each decision is logged with the tool’s rank at the time. Ask ${esc(askText(x.opportunity.amount))}${typical ? ` · your typical grant ${esc(money(typical))}` : ''}.</p>
    </form>
    ${all.length ? `<div class="op-hist"><div class="overline">History</div><ol class="timeline">${all.map((e) => `<li><span class="node ${e.decision === 'fund' ? 'accent' : ''}"></span><div class="op-hist-row"><b>${esc(DEC_LABEL[e.decision] || e.decision)}${e.amount ? ` · ${money(e.amount)}` : ''}</b><span class="muted">${esc(fmtDateTime(e.at))}</span></div>${e.note ? `<div class="op-hist-note">${esc(e.note)}</div>` : ''}</li>`).join('')}</ol></div>` : ''}
  </section>`;
}

function metaHtml(x, row) {
  const o = x.opportunity;
  const who = o.who || {};
  const web = who.website || who.org?.website;
  const cited = o.cited || {};
  const item = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');
  return `<section class="card op-meta" aria-labelledby="op-meta-h">
    <div class="card-head"><h2 id="op-meta-h">Details</h2></div>
    <div class="card-body"><dl class="meta-list">
      ${item('Source', o.private ? `${privateBadge()}<div class="op-small muted" style="margin-top:6px">From your uploads. Stored only on this machine.</div>` : `${esc(o.source_label || o.source)}${safeUrl(o.source_url) ? `<div>${srcLink(o.source_url, host0(o.source_url) || 'Open listing')}</div>` : ''}`)}
      ${item('Also listed on', (o.also_listed || []).map((a) => link(a.url, a.source)).join(', '))}
      ${item('Applicant', `${esc(who.org?.name || who.name || '—')}${who.org && who.name && who.name !== who.org.name ? `<div class="muted">${esc(who.name)}</div>` : ''}${who.listed_by && who.listed_by !== who.name ? `<div class="muted">Listed by ${esc(who.listed_by)}</div>` : ''}${safeUrl(who.profile_url) ? `<div>${srcLink(who.profile_url, 'Profile')}</div>` : ''}`)}
      ${item('Organisation website', web && safeUrl(web) ? srcLink(web, host0(web) || web) : '')}
      ${item('Fetched', o.fetched_at ? `<span title="${esc(fmtDateTime(o.fetched_at))}">${esc(fmtDateTime(o.fetched_at))}</span>` : '')}
      ${item('Closes', o.closes_at ? esc(fmtDate(o.closes_at)) : 'No deadline on the listing')}
      ${item('Created', row?.created_at ? esc(fmtDate(row.created_at)) : '')}
      ${item('Platform tags', (o.platform_tags || []).length ? `<div class="op-tagrow">${o.platform_tags.map((t) => `<span class="op-tag">${esc(t)}</span>`).join('')}</div>` : '')}
      ${item('Cited domains', (cited.domains || []).length ? `<div class="op-tagrow">${cited.domains.map((dm) => `<span class="op-tag mono">${esc(dm)}</span>`).join('')}</div>${(cited.urls || []).length ? `<details class="disclose op-cited"><summary>${plural(cited.urls.length, 'cited link')}</summary><ul>${cited.urls.map((u) => `<li>${link(u, u.replace(/^https?:\/\/(www\.)?/, ''))}</li>`).join('')}</ul></details>` : ''}` : '')}
      ${item('Cited organisations', (cited.orgs || []).length ? `<div class="op-tagrow">${cited.orgs.map((t) => `<span class="op-tag">${esc(t)}</span>`).join('')}</div>` : '')}
      ${item('Interventions matched', Object.keys(x.interventions || {}).length ? `<div class="op-tagrow">${Object.entries(x.interventions).map(([k, v]) => `<span class="op-tag" title="${esc((v.hits || []).join(', '))}">${esc(state.library?.interventionById?.[k]?.name || k)} <b>${fit100(v.score)}</b></span>`).join('')}</div><div class="op-small faint" style="margin-top:4px">Tool inference from words in the listing</div>` : '')}
      ${item('ID', `<span class="op-id"><code>${esc(x.id)}</code><button type="button" class="btn ghost sm icon" id="op-copy" aria-label="Copy ID" title="Copy ID">${COPY_ICON}</button></span>`)}
      ${state.session ? item('As data', `<a href="/api/sessions/${esc(encodeURIComponent(state.session.id))}/opportunities/${esc(encodeURIComponent(x.id))}" target="_blank" rel="noopener">Open this record as JSON</a><span class="op-json-note">The same record this page is drawn from; see Data and connections for the endpoints.</span>`) : ''}
    </dl></div>
  </section>`;
}

function tocHtml(x) {
  const R = x.research || {};
  const t = R.claims?.tally || {};
  const claimsN = (x.opportunity.claims || []).filter((c) => c.text).length;
  const items = [
    ['op-gate-h', 'Quality gate', isGateException(x.gate) ? '<span class="op-toc-v exc">By exception</span>' : x.gate.passed ? '<span class="op-toc-v pass">Pass</span>' : '<span class="op-toc-v fail">Fail</span>'],
    ['op-fit-h', 'Fit', `<span class="op-toc-v">${fit100(x.fit.score)}</span>`],
    ['op-claims-h', 'Claims and records', `<span class="op-toc-v">${num(claimsN)}</span>`],
    ['op-res-h', 'Tool research', R.ran_at ? `<span class="op-toc-v">${num(Object.values(t).reduce((a, b) => a + b, 0))} checked</span>` : '<span class="op-toc-v faint">Not run</span>'],
    ['op-rel-h', 'Reliability', state.status?.reliability?.configured ? `<span class="op-toc-v">${num((x.reliability || []).length)} checked</span>` : '<span class="op-toc-v faint">Not connected</span>'],
  ];
  return `<nav class="card op-toc" aria-label="On this page"><div class="overline">On this page</div><ol>${items.map(([id, l, v]) => `<li><button type="button" data-goto="${id}"><span>${esc(l)}</span>${v}</button></li>`).join('')}</ol></nav>`;
}

// ---------- navigation list ----------
function navFor(id, query, pipe) {
  let ids = null, label = 'Pipeline', back = href('pipeline'), from = query.from || null;
  if (from) {
    try {
      const n = JSON.parse(sessionStorage.getItem('thesismap.pipeline.nav') || 'null');
      if (n && n.view === from && n.ids.includes(id)) { ids = n.ids; label = n.label; back = `#/pipeline${n.query ? `?${n.query}` : ''}`; }
    } catch { /* storage unavailable */ }
  }
  if (!ids && pipe) {
    const rows = pipe.rows;
    const short = rows.filter((r) => r.shortlist_rank).sort((a, b) => a.shortlist_rank - b.shortlist_rank).map((r) => r.id);
    if (short.includes(id)) { ids = short; label = 'Shortlist'; back = href('pipeline', null, { view: 'shortlist' }); }
    else if (rows.find((r) => r.id === id)?.close_match) { ids = rows.filter((r) => r.close_match).map((r) => r.id); label = 'All close matches'; back = href('pipeline', null, { view: 'all' }); }
    else { ids = rows.map((r) => r.id); label = 'All open listings'; back = href('pipeline', null, { view: 'open' }); }
    if (!ids.includes(id)) ids = null;
    from = null;
  }
  const i = ids ? ids.indexOf(id) : -1;
  return { ids: ids || [], label: `Back to ${label === 'Pipeline' ? 'pipeline' : label.toLowerCase()}`, back, from, pos: i >= 0 ? i + 1 : null, prev: i > 0 ? ids[i - 1] : null, next: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null };
}

// ---------- render ----------
export async function render(host, { id, query = {} } = {}) {
  if (!id) { navigate('pipeline', null, null, { replace: true }); return; }
  let x;
  try { x = await getOpportunity(id); } catch (e) {
    host.innerHTML = `<div class="op-bar"><a class="op-back" href="#/pipeline">${icon('arrowLeft')}<span>Back to pipeline</span></a></div><div class="card">${emptyState({ ic: e.status === 404 ? 'search' : 'warn', title: e.status === 404 ? 'No such option' : 'This option could not load', body: e.status === 404 ? 'It may have closed or been removed since the data was fetched, or the link is wrong.' : esc(e.message), actions: '<a class="btn primary" href="#/pipeline">Open the pipeline</a>' })}</div>`;
    setCrumbLeaf(e.status === 404 ? 'Not found' : 'Error');
    return;
  }
  let pipe = null;
  try { pipe = await getPipeline(); } catch { pipe = null; }
  const row = pipe?.rows.find((r) => r.id === id) || null;
  const nav = navFor(id, query, pipe);
  const title = x.opportunity.title;
  setCrumbLeaf(title);
  document.title = `${title} · ThesisMap`;

  let runLocal = polls.has(id);
  host.innerHTML = `
    ${headerHtml(x, nav, row)}
    ${!x.close_match ? `<div class="callout info op-banner">${icon('info')}<div>This option is <b>not a close match</b> for your thesis: its fit is below the threshold of ${fit100(x.fit_threshold)}. It is shown because you opened it directly.</div></div>` : ''}
    ${x.opportunity.private ? `<div class="callout private op-banner">${icon('lock')}<div><b>Your data · local.</b> This application came from your own uploads. It is ranked with the same gate and fit, and never leaves this machine.</div></div>` : ''}
    <div class="op-grid">
      <div class="op-main">
        ${gateHtml(x)}
        ${fitHtml(x)}
        ${claimsHtml(x)}
        <div id="op-research-slot">${researchHtml(x, runLocal)}</div>
        ${reliabilityHtml(x)}
      </div>
      <div class="op-decide-slot" id="op-decide-slot">${decideHtml(x)}</div>
      <aside class="op-side" aria-label="Details">${tocHtml(x)}${metaHtml(x, row)}</aside>
    </div>
    <div class="op-sticky" id="op-sticky" hidden>${stickyHtml(x)}</div>`;
  $('#op-memo', host)?.addEventListener('click', () => { downloadMemo(x); toast('Decision memo downloaded (Markdown)'); });
  // The map draws only the top of the shortlist; for any other option say so here rather than open a map without it.
  api('/api/config').then((cfg) => {
    const max = cfg?.shortlist?.max_map_options;
    const onMap = x.shortlist_rank && (!max || x.shortlist_rank <= max);
    const btn = $('.op-mapbtn', host);
    if (onMap || !btn || !max) return;
    btn.outerHTML = `<span class="btn sm op-mapbtn is-off" title="The map draws the top ${max} of your shortlist, so it stays readable; this option's paths are under “How it connects” below">${icon('map')}<span>Not on the map</span></span>`;
  }).catch(() => {});

  // ----- wiring -----
  const wireMore = (root) => $$('.op-more', root).forEach((b) => b.addEventListener('click', () => {
    const t = b.previousElementSibling; const open = t.classList.toggle('open');
    b.textContent = open ? 'Show less' : 'Show all'; b.setAttribute('aria-expanded', String(open));
  }));
  wireMore(host);

  let elapsedTimer = null;
  function wireResearch() {
    const slot = $('#op-research-slot', host);
    wireMore(slot);
    const tabs = $$('[data-rt]', slot);
    const pick = (t) => { tabs.forEach((b) => { const on = b === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $(`#op-rp-${b.dataset.rt}`, slot).hidden = !on; }); };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => pick(t));
      t.addEventListener('keydown', (e) => {
        let n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (n) { e.preventDefault(); n.focus(); pick(n); }
      });
    });
    $('#op-run', slot)?.addEventListener('click', startResearch);
    // Verdict badges filter the claims list.
    $$('[data-vfilter]', slot).forEach((b) => b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      $$('[data-vfilter]', slot).forEach((y) => y.setAttribute('aria-pressed', String(y === b && on)));
      const claimsTab = $('[data-rt="claims"]', slot);
      if (claimsTab && claimsTab.getAttribute('aria-selected') !== 'true') claimsTab.click();
      // A verdict filter shows every claim with that verdict; clearing it returns to the first few.
      $$('#op-rp-claims li[data-verdict]', slot).forEach((li) => { li.hidden = on ? li.dataset.verdict !== b.dataset.vfilter : li.hasAttribute('data-more') && !showAll; });
      const sa = $('[data-showall]', slot); if (sa) sa.hidden = on || showAll;
    }));
    let showAll = false;
    $('[data-showall]', slot)?.addEventListener('click', (e) => {
      showAll = true;
      $$('#op-rp-claims li[data-more]', slot).forEach((li) => { li.hidden = false; });
      e.currentTarget.hidden = true;
      $$('#op-rp-claims li[data-more]', slot)[0]?.querySelector('blockquote, .op-ck-why')?.setAttribute('tabindex', '-1');
      $$('#op-rp-claims li[data-more]', slot)[0]?.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
    });
    clearInterval(elapsedTimer);
    const el = $('#op-elapsed', slot);
    if (el) elapsedTimer = setInterval(() => { el.textContent = elapsed(Date.now() - Number(el.dataset.start)); }, 1000);
  }
  function drawResearch(run) { $('#op-research-slot', host).innerHTML = researchHtml(x, run); wireResearch(); }

  async function startResearch() {
    const b = $('#op-run', host);
    if (b) { b.disabled = true; b.innerHTML = `${icon('refresh')}Starting…`; }
    try {
      const r = await api(`/api/research/${encodeURIComponent(id)}`, { method: 'POST' });
      setResearchStart(id, Date.now());
      x.research = { ...(x.research || {}), state: r.state || 'queued' };
      runLocal = true;
      drawResearch(true);
      pollResearch(id, title);
      toast('Research started. It runs in the background; you can keep working.', { kind: 'info' });
    } catch (e) {
      toast(`Research could not start: ${e.message}`, { kind: 'error' });
      drawResearch(false);
    }
  }
  wireResearch();
  // A run started earlier (here or elsewhere) is still going: resume watching it.
  if (['queued', 'running'].includes(x.research?.state)) { if (!researchStart(id)) setResearchStart(id, Date.now()); pollResearch(id, title); }

  mounted = {
    id,
    onProgress: (r) => { markStages(host, r.progress); if (r.state !== x.research?.state) { x.research = { ...(x.research || {}), state: r.state }; const lab = $('.op-run-title b', host); if (lab) lab.textContent = r.state === 'queued' ? 'Queued for research' : 'Researching this option'; } },
    onResearch: async () => {
      runLocal = false;
      const y = window.scrollY;
      try { x = await getOpportunity(id); } catch { /* keep the old item */ }
      drawResearch(false);
      // Research can change the gate (claims supported by tool research count as track record): refresh it too.
      const g = $('.op-gate', host); if (g) { g.outerHTML = gateHtml(x); }
      window.scrollTo(0, y);
      $('#op-research', host)?.classList.add('op-flash');
    },
  };

  // decision
  function wireDecide() {
    const slot = $('#op-decide-slot', host);
    const form = $('#op-decform', slot);
    let choice = latestDecision(id)?.decision || null;
    const save = $('.op-save', form);
    const segs = $$('[data-d]', form);
    // Until something changes, a recorded decision reads "Recorded", so it is clear it was saved.
    let dirty = false;
    const sync = () => {
      segs.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.d === choice)));
      const saved = !dirty && choice && latestDecision(id)?.decision === choice;
      save.disabled = !choice || saved;
      save.textContent = saved ? `Recorded: ${DEC_LABEL[choice]}` : choice ? `Record: ${DEC_LABEL[choice]}` : 'Record decision';
    };
    const touch = () => { dirty = true; sync(); };
    form.amount.addEventListener('input', touch);
    form.note.addEventListener('input', touch);
    segs.forEach((b, i) => {
      b.addEventListener('click', () => { choice = b.dataset.d; dirty = true; sync(); });
      b.addEventListener('keydown', (e) => {
        let n = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = segs[(i + 1) % segs.length];
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = segs[(i - 1 + segs.length) % segs.length];
        if (n) { e.preventDefault(); n.focus(); choice = n.dataset.d; dirty = true; sync(); }
      });
    });
    sync();
    // Passed by exception: the exception covers small first asks only, so say so when the amount goes above it.
    const excNote = $('#op-excnote', form);
    if (excNote) {
      const check = () => {
        const v = parseAmount(form.amount.value.trim() || '');
        const lim = smallAskLimit;
        excNote.hidden = !(lim && v && v > lim);
        if (!excNote.hidden) excNote.innerHTML = `${icon('warn')}<span>This option passed the gate <b>by exception</b>: a first ask of up to ${esc(money(lim))} from a team with little public record. ${esc(money(v))} is above what the exception covers.</span>`;
      };
      form.amount.addEventListener('input', check);
      loadSmallAskLimit().then(check);
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!choice) return;
      const raw = form.amount.value.trim();
      const amount = raw ? parseAmount(raw) : null;
      if (raw && amount == null) { toast('Amount not understood. Try 40k, 40000 or $1.2m.', { kind: 'error' }); form.amount.focus(); return; }
      save.disabled = true; save.textContent = 'Saving…';
      try {
        await decide(id, choice, amount, form.note.value.trim());
        toast(`Recorded: ${DEC_LABEL[choice]}${amount ? ` ${money(amount)}` : ''} for “${title}”`);
        slot.innerHTML = decideHtml(x);
        $('#op-fact-dec dd', host).innerHTML = decisionFact(latestDecision(id));
        const stk = $('#op-sticky', host); if (stk) stk.innerHTML = stickyHtml(x);
        wireDecide();
        $('[data-d][aria-checked="true"]', slot)?.focus();
      } catch (err) {
        toast(`Could not record the decision: ${err.message}`, { kind: 'error' });
        sync();
      }
    });
  }
  wireDecide();

  $$('[data-goto]', host).forEach((b) => b.addEventListener('click', () => {
    const h = document.getElementById(b.dataset.goto);
    const sec = h?.closest('section');
    if (!sec) return;
    sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    sec.setAttribute('tabindex', '-1'); sec.focus({ preventScroll: true });
  }));
  host.addEventListener('click', (e) => {
    const j = e.target.closest('[data-jump]');
    const el = j && document.getElementById(j.dataset.jump);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.querySelector('button, input, textarea')?.focus({ preventScroll: true });
  });
  const offFade = edgeFade($('.op-rtabs', host));
  const sticky = $('#op-sticky', host);
  let io = null;
  if (sticky && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(([e]) => { sticky.hidden = e.isIntersecting; }, { threshold: 0.15 });
    io.observe($('#op-decide-slot', host));
  }
  $('#op-copy', host)?.addEventListener('click', async () => { toast((await copyText(id)) ? 'ID copied' : 'Could not copy the ID', { kind: 'info' }); });

  // j / k between options
  let lastG = 0;
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const a = document.activeElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName) || a?.isContentEditable || document.querySelector('.palette')) return;
    const to = e.key === 'j' ? nav.next : e.key === 'k' ? nav.prev : null;
    if (to) { e.preventDefault(); navigate('pipeline', to, nav.from ? { from: nav.from } : null); return; }
    // f, m, p choose Fund, Maybe or Pass in the decision form; then Enter on the focused button records it.
    const afterG = lastG && Date.now() - lastG < 1200;
    lastG = e.key === 'g' ? Date.now() : 0;
    const d = !afterG && { f: 'fund', m: 'maybe', p: 'pass' }[e.key];
    const seg = d && host.querySelector(`#op-decform [data-d="${d}"]`);
    if (seg) { e.preventDefault(); seg.click(); host.querySelector('#op-decform .op-save')?.focus(); }
  };
  document.addEventListener('keydown', onKey);

  return () => { document.removeEventListener('keydown', onKey); offFade(); io?.disconnect(); clearInterval(elapsedTimer); if (mounted?.id === id) mounted = null; };
}
