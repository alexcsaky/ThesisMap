// Opportunity detail. A five-second summary on top (gate, fit, claims at a glance) beside the decision form;
// everything behind it (checks and reasons, fit arithmetic and paths, every claim with status and source, tool research,
// delivery, others likely to fund, reliability, history, listing details) in sections that open on demand.
import { $, $$, esc, safeUrl, link, srcLink, money, num, pct, fit100, fmtDate, fmtDateTime, relTime, plural, emptyState,
  verdictBadge, claimedBadge, verifiedBadge, privateBadge, isGateException, CHECK_ICON, checkCls, stanceLabel, copyText, parseAmount, checkName, fitBest } from '../util.js';
import { icon } from '../icons.js';
import { api, state, getOpportunity, getPipeline, decide, latestDecision, templateName } from '../api.js';
import { href, navigate, toast, setCrumbLeaf } from '../shell.js';

// ---------- research polling (module level, so it survives leaving the page) ----------
const polls = new Map(); // id -> { timer, title }
let mounted = null;      // { id, onResearch(view), onProgress(r) }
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
      if (r.state === 'done') toast(here ? 'Research finished' : `Research finished: <a href="${esc(href('pipeline', id))}">${esc(title)}</a>`, { html: !here, ms: 6000 });
      else toast(`Research stopped for “${title}”. Try again in a minute.`, { kind: 'error', ms: 6000 });
      if (here) mounted.onResearch(r);
      return;
    }
    if (mounted?.id === id && r) mounted.onProgress?.(r);
  };
  polls.set(id, { timer: setInterval(tick, 4000), title });
  setTimeout(tick, 1500);
}

// ---------- small local helpers ----------
const DEC_LABEL = { fund: 'Fund', maybe: 'Maybe', pass: 'Pass' };
const STATUS_WORD = { pass: 'Passed', fail: 'Failed', unknown: 'Unknown', 'n/a': 'Not applicable' };
const CHECK_SHORT = { ask: 'Ask', absorb: 'Size', track: 'Track record', reliability: 'Reliability', delivery: 'Delivery', claims: 'Claims', review: 'Reviewers' };
const elapsed = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const host0 = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const askText = (a) => (a?.min == null ? (a?.ideal != null ? money(a.ideal) : '—') : a.ideal && a.ideal !== a.min ? `${money(a.min)}–${money(a.ideal)}` : money(a.min));
/** Applicant text that may be long: clamp it, with a real button to show all. */
function longText(text, lines = 3, min = 240) {
  const t = plainText(text);
  if (t.length <= min) return `<span class="op-text" data-content>${esc(t)}</span>`;
  return `<span class="op-text op-clamp" style="--lines:${lines}" data-content>${esc(t)}</span><button type="button" class="link-btn op-more" aria-expanded="false">Show all</button>`;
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
/** One section that opens on demand: a summary row (icon, name, verdict or count) over its detail. */
function det(id, ic, title, value, body, open = false) {
  return `<details class="op-det" id="${id}"${open ? ' open' : ''}><summary><span class="op-det-ic" aria-hidden="true">${icon(ic)}</span><h2>${esc(title)}</h2><span class="op-dv">${value}</span></summary><div class="op-det-body">${body}</div></details>`;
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

// ---------- gate: what kind of pass ----------
// A pass on a verified record, a pass that rests on tool research alone, a pass by the small-ask exception, a fail:
// each with its own shape, colour and word, and the reason one hover or tap away.
function trackToolOnly(x) {
  const tr = x.gate.checks.find((c) => c.id === 'track' && c.result === 'pass' && (c.evidence || []).length);
  return !!tr && tr.evidence.every((e) => /tool research/i.test(`${e.kind || ''} ${e.verified_by || ''}`));
}
function gateKind(x) {
  if (!x.gate.passed) return 'fail';
  if (isException(x) || isGateException(x.gate)) return 'exc';
  return trackToolOnly(x) ? 'tool' : 'pass';
}
function gateVerdict(x) {
  const k = gateKind(x);
  const failed = x.gate.checks.filter((c) => c.result === 'fail').map(checkName);
  return {
    pass: { cls: 'pass', ic: 'shieldCheck', word: 'Passes gate', short: 'Passes gate', why: 'Every check passed on verified records' },
    tool: { cls: 'research', ic: 'search', word: 'Passes on tool research', short: 'Pass · tool research', why: 'Track record rests on tool research only, no verified record. Open the sources before relying on it.' },
    exc: { cls: 'warn', ic: 'minus', word: 'Passes by exception', short: 'Pass · exception', why: 'No verified record. A small first ask is let through by rule: a chance given, not a record checked.' },
    fail: { cls: 'fail', ic: 'x', word: 'Fails gate', short: 'Fails gate', why: `Failed: ${failed.join(', ') || 'a check'}` },
  }[k];
}
function verdictEl(x, small = false) {
  const v = gateVerdict(x);
  return `<button type="button" class="op-verdict ${v.cls}${small ? ' sm' : ''}" data-open="op-det-gate" title="${esc(v.why)}" aria-label="${esc(`${v.word}. ${v.why}`)}">${icon(v.ic)}<span>${esc(small ? v.short : v.word)}</span></button>`;
}
// An optional service that is not set up is not a fault: say so, rather than read like something broken.
const checkWhy = (c) => (c.id === 'reliability' && c.result === 'n/a' && /not connected/i.test(c.reason || '') ? 'Optional service, not connected yet' : c.reason || '');
const isExcCheck = (x, c) => c.id === 'track' && c.result === 'pass' && !(c.evidence || []).length && (c.by_exception || /little public record/i.test(c.reason || ''));
function gateMarks(x) {
  return `<ul class="op-marks" aria-label="Gate checks">${x.gate.checks.map((c) => {
    const exc = isExcCheck(x, c);
    const tool = c.id === 'track' && c.result === 'pass' && trackToolOnly(x);
    const cls = exc ? 'exc' : tool ? 'tool' : checkCls(c.result);
    const word = exc ? 'Passed by exception' : tool ? 'Passed on tool research' : STATUS_WORD[c.result] || c.result;
    return `<li><button type="button" class="op-mark ${cls}" data-open="op-det-gate" data-check="${esc(c.id)}" title="${esc(`${checkName(c)}. ${word}: ${checkWhy(c)}`)}" aria-label="${esc(`${checkName(c)}: ${word}`)}"><span class="ic" aria-hidden="true">${c.result === 'n/a' && !exc ? '' : icon(exc ? 'minus' : tool ? 'search' : CHECK_ICON[c.result] || 'minus')}</span>${esc(CHECK_SHORT[c.id] || checkName(c))}${c.result === 'n/a' ? '<span class="op-na">n/a</span>' : ''}</button></li>`;
  }).join('')}</ul>`;
}

// ---------- the five-second summary ----------
function headerHtml(x) {
  const o = x.opportunity;
  const who = o.who || {};
  const whoName = who.org?.name || who.name || 'Applicant not named';
  const whoLink = safeUrl(who.profile_url) ? link(who.profile_url, whoName) : esc(whoName);
  const web = who.website || who.org?.website;
  const site = safeUrl(web) ? srcLink(web, host0(web) || 'Website') : '';
  const c = o.closes_at ? Date.parse(o.closes_at) : null;
  return `<header class="card op-head">
    <div class="op-head-main">
      <div class="op-tags">
        ${x.shortlist_rank ? `<span class="op-rank">Shortlist #${x.shortlist_rank}</span>` : x.close_match ? '<span class="op-rank muted">Close match</span>' : `<span class="op-rank muted" title="${esc(`Fit below the threshold of ${fit100(x.fit_threshold)}`)}">Not a close match</span>`}
        ${o.private ? privateBadge() : `<span class="badge outline" title="Source">${esc(o.source_label || o.source)}</span>`}
        ${(o.also_listed || []).map((a) => `<span class="badge outline" title="Also listed">also on ${esc(a.source)}</span>`).join('')}
        ${x.fallback ? `<span class="badge warn" title="Nothing that fits passes the gate, so the closest fits are shown">${icon('warn')}Possibly low quality · only close match</span>` : ''}
      </div>
      <h1 class="op-title" data-content>${safeUrl(o.source_url) ? `<a href="${esc(safeUrl(o.source_url))}" target="_blank" rel="noopener noreferrer" title="Open the listing">${esc(o.title)}<span class="op-ext">${icon('external')}</span></a>` : esc(o.title)}</h1>
      <div class="op-who">
        <span class="op-who-ic" aria-hidden="true">${icon(who.org ? 'layers' : 'users')}</span><span data-content>${whoLink}</span>${who.org && who.lead_name && who.lead_name !== who.org.name ? `<span class="faint" data-content>· ${esc(who.lead_name)}</span>` : ''}${site ? `<span class="faint">·</span>${site}` : ''}
        <span class="op-kv"><span class="k">Ask</span><b>${askText(o.amount)}</b></span>
        <span class="op-kv"><span class="k">Closes</span><b>${c ? esc(c < Date.now() ? 'Closed' : fmtDate(c)) : 'Open'}</b></span>
      </div>
      ${o.what ? `<div class="op-what">${claimedBadge()}<p>${longText(o.what, 2, 220)}</p></div>` : ''}
    </div>
    <div class="op-blocks" id="op-blocks">${blocksHtml(x)}</div>
  </header>`;
}
function blocksHtml(x, run = false) {
  const f = x.fit;
  const best = fitBest(f);
  const fr = firstReadMatch(x);
  return `
    <section class="op-blk op-blk-gate" aria-label="Gate">
      <div class="op-blk-k">Gate</div>
      ${verdictEl(x)}
      ${gateMarks(x)}
    </section>
    <section class="op-blk op-blk-fit" aria-label="Fit">
      <div class="op-blk-k">Fit</div>
      <button type="button" class="op-fitv" data-open="op-det-fit" title="Fit to your threat models, 0 to 100" aria-label="${esc(`Fit ${fit100(f.score)} of 100`)}"><b>${fit100(f.score)}</b><span>/100</span>${meter(f.score, 'Fit')}</button>
      ${best ? `<div class="op-best" title="${esc(`The path the fit rests on: ${best.step_label}, in ${best.template_name}`)}"><span class="op-best-iv">${esc(best.intervention_name || '')}</span>${icon('arrowRight')}<span class="op-best-step">${esc(best.step_label)}</span></div>` : '<div class="op-best muted">No matching step</div>'}
      ${fr ? `<div class="op-frm${fr.match ? ' is-match' : ''}" title="${esc(fr.title)}">${icon('lock')}${fr.match ? 'In your first read' : 'Not in your first read'}</div>` : ''}
    </section>
    <section class="op-blk op-blk-claims" aria-label="Claims">
      <div id="op-glance">${glanceHtml(x, run)}</div>
    </section>`;
}
// Every row of the "Claims and records" section, with whether it is a verified platform record.
function claimRows(x) {
  const o = x.opportunity;
  const s = o.signals || {};
  const a = o.amount || {};
  const claims = (o.claims || []).filter((c) => c.text).map(() => ({ verified: false }));
  const recs = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].map((v) => ({ verified: v.status === 'verified' }));
  const ask = a.min != null || a.ideal != null ? [{ verified: /verified/i.test(a.status || '') }] : [];
  return [...claims, ...ask, ...recs];
}
// Claims at a glance: verified records, what the applicant claims, and tool-research verdicts, counted apart.
const TALLY = ['supported', 'partly supported', 'contradicted', 'not found', 'could not check'];
function glanceHtml(x, run) {
  // Row one counts the rows of the "Claims and records" section by status; row two the claims in "Tool research" by verdict.
  const rows = claimRows(x);
  const verified = rows.filter((r) => r.verified).length;
  const R = x.research || {};
  const t = R.claims?.tally || {};
  const cnt = (badge, n, attrs) => `<button type="button" class="op-cnt${n ? '' : ' zero'}" ${attrs}>${badge.replace(/<\/span>$/, `<b>${num(n)}</b></span>`)}</button>`;
  const tools = R.ran_at ? TALLY.filter((k) => t[k]).map((k) => cnt(verdictBadge(k), t[k], `data-vfilter="${esc(k)}" aria-pressed="false" title="Show these claims"`)).join('') : '';
  return `<div class="op-row"><div class="op-blk-k">Claims and records</div><div class="op-glance">
      ${cnt(verifiedBadge(), verified, 'data-open="op-det-claims" title="Platform records"')}
      ${cnt(claimedBadge(), rows.length - verified, 'data-open="op-det-claims" title="What the applicant wrote"')}
    </div></div>
    <div class="op-row"><div class="op-blk-k">Tool research</div>${tools ? `<div class="op-glance">${tools}</div>` : ''}
    ${runHtml(x, run)}</div>`;
}
function runHtml(x, run) {
  const R = x.research || {};
  const running = run || ['queued', 'running'].includes(R.state);
  const claudeOn = !!state.status?.llm?.enabled;
  const tip = claudeOn ? 'Uses Claude: about two minutes and about $1.80' : 'Claude is off: public APIs and rules only, about a minute, no cost';
  if (running) {
    const p = R.progress;
    const n = (p?.stages_done || []).filter((k) => k !== 'text').length;
    const started = researchStart(x.id) || Date.now();
    return `<div class="op-runline" role="status" aria-live="polite"><span class="op-spin" aria-hidden="true"></span><span class="op-run-t">${R.state === 'queued' || p?.stage === 'queued' ? 'Queued' : 'Researching'}</span><span class="op-runbar" title="${esc(`${n} of 4 stages`)}" aria-label="${esc(`${n} of 4 stages done`)}" role="img"><span style="width:${Math.max(6, n * 25)}%"></span></span><span class="op-run-el" id="op-elapsed" data-start="${started}">${elapsed(Date.now() - started)}</span></div>`;
  }
  if (R.state === 'error' && !R.ran_at) return `<div class="op-runline err" role="status">${icon('warn')}<span>Research stopped. Try again in a minute.</span><button type="button" class="btn sm" id="op-run" title="${esc(tip)}">${icon('refresh')}Run again</button></div>`;
  if (!R.ran_at) return `<div class="op-runline"><button type="button" class="btn sm" id="op-run" title="${esc(tip)}">${icon('bolt')}Run research</button><span class="faint op-run-cost">${claudeOn ? '~2 min · ~$1.80' : '~1 min · rules only'}</span></div>`;
  return `<div class="op-runline"><button type="button" class="btn ghost sm" id="op-run" title="${esc(`Last run ${fmtDateTime(R.ran_at)}. ${tip}`)}">${icon('refresh')}Re-run research</button></div>`;
}
function firstReadMatch(x) {
  const fr = state.session?.first_read;
  if (!fr?.interventions) return null;
  const named = Object.keys(fr.interventions);
  const here = Object.entries(x.interventions || {}).filter(([, v]) => (v?.score ?? 0) >= 0.5).map(([k]) => k);
  const both = here.filter((k) => named.includes(k));
  const name = (k) => state.library?.interventionById?.[k]?.name || k;
  return both.length
    ? { match: true, title: `Your locked first read named ${both.map(name).join(', ').toLowerCase()}` }
    : { match: false, title: `Your locked first read named ${named.map(name).join(', ').toLowerCase() || 'no specific kind of work'}` };
}
// Phones only (CSS): a slim bar with the gate, the fit and the decision, so the form is one tap away on a long page.
function stickyHtml(x) {
  const d = latestDecision(x.id);
  return `<div class="op-sticky-in">${verdictEl(x, true)}<span class="op-sticky-fit"><b>${fit100(x.fit.score)}</b> fit</span>
    <span class="op-sticky-dec">${d ? `<span class="op-dec ${esc(d.decision)}">${esc(DEC_LABEL[d.decision] || d.decision)}${d.amount ? ` ${money(d.amount)}` : ''}</span>` : '<span class="muted">Undecided</span>'}</span>
    <button type="button" class="btn sm primary" data-jump="op-decide-slot">${d ? 'Change' : 'Decide'}</button></div>`;
}

// The small-ask rule: a track-record pass with no record behind it.
const ordinal = (n) => { const v = Math.round(n); const t = v % 100; const s = t >= 11 && t <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th'); return `${v}${s}`; };
function isException(x) { return x.gate.passed && x.gate.checks.some((c) => c.id === 'track' && c.result === 'pass' && !(c.evidence || []).length && (c.by_exception || /little public record/i.test(c.reason || ''))); }

// ---------- detail sections ----------
function gateDet(x) {
  const g = x.gate;
  const sgs = x.opportunity.signals || {};
  const ownFundingOnly = !(sgs.prior_grants || []).some((v) => v.status === 'verified' && v.amount) && (sgs.platform_funding || []).some((v) => v.status === 'verified' && v.amount && !v.pending && v.kind !== 'origin');
  const checks = g.checks.map((c) => {
    const exc = isExcCheck(x, c);
    const cls = exc ? 'unknown op-exception' : checkCls(c.result);
    const word = exc ? 'Passed by exception' : STATUS_WORD[c.result] || c.result;
    const ev = (c.evidence || []).map((e) => `<li><span class="op-evkind${/tool research/i.test(`${e.kind} ${e.verified_by || ''}`) ? ' tool' : ''}">${esc(e.kind)}</span><span class="op-evtext" data-content>${esc(unescapeMd(e.text))}</span><span class="op-evsrc">${e.verified_by ? `<span class="faint">${esc(e.verified_by)}</span>` : ''}${srcLink(e.source_url)}</span></li>`).join('');
    return `<li class="${cls}" id="op-ck-${esc(c.id)}" tabindex="-1"><span class="ic" aria-hidden="true">${icon(exc ? 'minus' : CHECK_ICON[c.result] || 'minus')}</span><div>
      <div class="op-checkhead"><span class="lbl">${esc(checkName(c))}</span><span class="op-checkres ${exc ? 'unknown' : checkCls(c.result)}">${esc(word)}</span></div>
      <div class="why">${esc(checkWhy(c))}${c.source_url ? ` ${srcLink(c.source_url)}` : ''}</div>
      ${exc ? `<div class="op-exc-note">${icon('info')}<span>A chance given by rule, not a record checked.</span></div>` : ''}
      ${c.id === 'absorb' && ownFundingOnly && /largest verified funding/i.test(c.reason || '') ? `<div class="op-exc-note">${icon('info')}<span>That funding is for this same project.</span></div>` : ''}
      ${ev ? `<ul class="op-evlist" aria-label="Evidence">${ev}</ul>` : ''}
    </div></li>`;
  }).join('');
  const by = (r) => g.checks.filter((c) => c.result === r).length;
  const excN = g.checks.filter((c) => isExcCheck(x, c)).length;
  const tally = [by('pass') - excN && `${num(by('pass') - excN)} passed`, excN && `${num(excN)} passed by exception`, by('fail') && `${num(by('fail'))} failed`, by('unknown') && `${num(by('unknown'))} unknown`, by('n/a') && `${num(by('n/a'))} n/a`].filter(Boolean).join(' · ');
  return det('op-det-gate', g.passed ? 'shieldCheck' : 'shield', 'Gate checks', tally,
    `${g.little_public_record ? `<p class="op-line warn">${icon('warn')}Little public record: every claim is the applicant’s own.</p>` : ''}<ul class="gate-list op-gatelist">${checks}</ul>`);
}

// The arithmetic behind the fit score, from the figures on this page (config/ranking.json holds the weights).
function fitMath(f) {
  const per = f.per_template || [];
  const parts = per.filter((t) => t.weight > 0).map((t) => ({ id: t.id, w: t.weight, s: t.tfit || 0, v: t.weight * (t.tfit || 0) }));
  const maxPart = Math.max(0, ...parts.map((p) => p.v));
  const top = parts.find((p) => p.v === maxPart);
  const sumW = per.reduce((a, t) => a + (t.weight || 0), 0) || 1;
  const avg = parts.reduce((a, p) => a + p.v, 0) / sumW;
  const factor = f.threat_fit ? f.score / f.threat_fit : null;
  const r = (v) => Math.round(v * 100);
  return `<div class="op-math"><span>Fit <b>${r(f.score)}</b> = threat fit ${r(f.threat_fit)} × size factor ${factor != null ? factor.toFixed(2) : '—'}</span><span>Threat fit ${r(f.threat_fit)} = 0.8 × best (${top ? `${esc(templateName(top.id))} ${r(top.s)} × ${top.w.toFixed(1)}` : r(maxPart)}) + 0.2 × average (${r(avg)})</span></div>`;
}
function fitDet(x) {
  const f = x.fit;
  const top = fitBest(f);
  const isTop = (p) => top && p.template === top.template && p.step === top.step && p.intervention === top.intervention;
  const paths = [...(f.paths || [])].sort((a, b) => Number(isTop(b)) - Number(isTop(a)));
  const pathRow = (p) => `<li class="op-path">
      <div class="op-path-main">
        <div class="op-path-line">${isTop(p) ? `<span class="op-path-star" title="The fit rests on this path" aria-label="The fit rests on this path">${icon('target')}</span>` : ''}<b>${esc(p.step_label)}</b> <span class="muted">· ${esc(p.template_name)}</span></div>
        <div class="op-path-meta">
          <span class="op-tag">${esc(p.intervention_name || '')}</span>
          <span class="op-stance${p.step_state === 'unanswered' || p.step_state === 'skipped' ? ' muted' : ''}" title="Your stance on this step">${icon('flag')}${esc(stanceLabel(p.step_state))}</span>
          ${p.evidence?.length ? `<span class="op-words" title="Words in the listing">${icon('quote')}${p.evidence.map((w) => `<span class="op-word" data-content>${esc(w)}</span>`).join('')}</span>` : ''}
        </div>
        ${p.structure ? `<div class="op-struct"><span class="inference-label">${icon('sparkle')}Tool inference</span> <span class="muted">${pct(p.structure.mean)}${p.structure.spread != null ? ` ± ${Math.round(p.structure.spread * 50)}` : ''} support</span>${p.structure.span ? aquote(p.structure.span) : ''}</div>` : ''}
      </div>
      <div class="op-path-score" title="Contribution to fit">${fit100(p.contrib)}</div>
    </li>`;
  const first = paths.slice(0, 3).map(pathRow).join('');
  const rest = paths.slice(3).map(pathRow).join('');
  const per = (f.per_template || []).map((t) => `<li><span class="truncate">${esc(templateName(t.id))}</span><span class="faint" title="Weight">×${Number(t.weight).toFixed(1)}</span><b>${fit100(t.tfit)}</b></li>`).join('');
  const fr = firstReadMatch(x);
  const body = `
    <div class="op-parts">
      <div class="op-part"><div class="k">Threat fit</div><div class="v"><b>${fit100(f.threat_fit)}</b>${meter(f.threat_fit, 'Threat fit')}</div></div>
      <div class="op-part"><div class="k">Size fit</div><div class="v"><b>${fit100(f.size_fit)}</b>${meter(f.size_fit, 'Size fit')}</div><div class="d">${esc(f.size_reason || '')}</div></div>
      ${per ? `<div class="op-part"><div class="k">By threat model</div><ul class="op-per">${per}</ul></div>` : ''}
    </div>
    ${fitMath(f)}
    ${fr ? `<p class="op-line${fr.match ? ' match' : ''}">${icon('lock')}${esc(fr.title)}</p>` : ''}
    ${paths.length ? `<ol class="op-paths">${first}</ol>${rest ? `<details class="disclose op-morepaths"><summary>${plural(paths.length - 3, 'more path')}</summary><ol class="op-paths">${rest}</ol></details>` : ''}` : '<p class="muted op-none">No step in your threat models matched.</p>'}`;
  return det('op-det-fit', 'target', 'Fit', `${num(paths.length)} ${paths.length === 1 ? 'path' : 'paths'}`, body);
}

function claimsDet(x) {
  const o = x.opportunity;
  const claims = (o.claims || []).filter((c) => c.text);
  const s = o.signals || {};
  const groups = [['Prior grant', s.prior_grants], ['Platform funding', s.platform_funding], ['Endorsement', s.endorsements]];
  // An "origin" record says where the listing was imported from: a platform fact, but not funding or a track record.
  const records = groups.flatMap(([kind, arr]) => (arr || []).map((v) => ({ ...v, origin: v.kind === 'origin', kind: v.kind === 'origin' ? 'Listing origin' : kind })));
  const a = o.amount || {};
  const row = (badge, label, text, src, by = '', labelTitle = '') => `<tr>
      <td class="op-c-status">${badge}</td>
      <td class="op-c-what"><div class="op-c-label"${labelTitle ? ` title="${esc(labelTitle)}"` : ''}>${esc(label)}</div><div class="op-c-text">${text}</div>${by}</td>
      <td class="op-c-src">${src}</td>
    </tr>`;
  const claimRows = claims.map((c) => row(claimedBadge(), c.label, longText(c.text), srcLink(c.source_url) || (o.private ? '<span class="faint">Your upload</span>' : '<span class="faint">No link</span>'))).join('');
  const recRows = records.map((v) => row(v.status === 'verified' ? verifiedBadge() : `<span class="badge claimed">${esc(v.status || 'claimed by applicant')}</span>`, v.kind,
    `<span data-content>${esc(v.text)}</span>`, srcLink(v.source_url) || '<span class="faint">No link</span>',
    v.verified_by ? `<div class="op-c-by">${icon('check')}${esc(v.verified_by)}${v.checked_at ? `, ${esc(fmtDate(v.checked_at))}` : ''}</div>` : '', v.origin ? 'Where the listing came from: not funding or a track record' : '')).join('');
  const askVerified = /verified/i.test(a.status || '');
  const askRow = a.min != null || a.ideal != null
    ? row(askVerified ? verifiedBadge() : `<span class="badge claimed">${esc(a.status || 'claimed by applicant')}</span>`, 'Amount asked',
      `${a.min != null ? `${esc(money(a.min))} minimum` : ''}${a.ideal != null && a.ideal !== a.min ? `${a.min != null ? ', ' : ''}${esc(money(a.ideal))} ideal` : ''}${a.currency && a.currency !== 'USD' ? ` (${esc(a.currency)})` : ''}`,
      srcLink(a.source_url || o.source_url) || '<span class="faint">No link</span>', '', 'What they ask for, not a judgement of the plan')
    : '';
  const n = claims.length + records.length + (askRow ? 1 : 0);
  const body = `<div class="op-tablewrap"><table class="table op-ctable">
      <thead><tr><th scope="col" class="op-c-status">Status</th><th scope="col">Claim</th><th scope="col" class="op-c-src">Source</th></tr></thead>
      <tbody>${claimRows}${askRow}${recRows}${n ? '' : '<tr><td colspan="3" class="op-c-empty">Nothing beyond the title.</td></tr>'}</tbody>
    </table></div>`;
  return det('op-det-claims', 'file', 'Claims and records', num(n), body);
}

// ---------- tool research ----------
// A partly-supported verdict that rests on a record of cited work, not of the applicant (src/research/claims.js says so in its reason).
function citedWorkOnly(c) { return c.verdict === 'partly supported' && /does not clearly name the applicant/i.test(c.reason || ''); }
function researchDets(x) {
  const R = x.research || {};
  if (!R.ran_at) return '';
  const cl = R.claims?.claims || [];
  const d = R.delivery, st = R.structure, rv = R.review;
  const how = R.llm ? esc(R.llm) : 'rules';
  let out = det('op-det-research', 'search', 'Tool research', `${num(cl.length)} checked · ${how} · ${esc(fmtDate(R.ran_at))}`,
    `<p class="op-filterline" id="op-filterline" hidden><span></span><button type="button" class="link-btn" data-vclear>Show all</button></p>${rClaims(cl)}`);
  if (d) out += det('op-det-delivery', 'clock', 'Delivery record', `${esc(d.status)}${d.rate != null ? ` · ${num(d.delivered)} of ${num(d.delivered + d.no_report)}` : ''}`, rDelivery(d));
  if (st?.steps?.length) out += det('op-det-structure', 'layers', 'Theory of change', `${plural(st.steps.length, 'step')} · tool inference`, rStructure(st));
  if (rv) {
    const bits = [rv.budget?.percentile != null && `ask at ${ordinal(rv.budget.percentile)} percentile`, rv.overall_median != null && `panel ${esc(rv.overall_median)}/5`].filter(Boolean).join(' · ');
    out += det('op-det-review', 'scale', 'Review evidence', bits || '—', rReview(rv));
  }
  return out;
}
function rClaims(cl) {
  if (!cl.length) return '<p class="op-none muted">No checkable claims: nothing names a paper, repository, grant or organisation.</p>';
  // Most telling first: contradicted, supported, partly supported, then not found and could not check.
  const ORDER = { contradicted: 0, supported: 1, 'partly supported': 2, 'not found': 3, 'could not check': 4 };
  const sorted = cl.map((c, i) => ({ c, i })).sort((a, b) => (ORDER[a.c.verdict] ?? 5) - (ORDER[b.c.verdict] ?? 5) || a.i - b.i).map((x) => x.c);
  const FIRST = 4; // the most telling first; the rest one tap away
  return `<ol class="op-checked">${sorted.map((c, i) => `<li data-verdict="${esc(c.verdict)}"${i >= FIRST ? ' data-more hidden' : ''}>
      <div class="op-ck-badges">${verdictBadge(c.verdict)}${claimedBadge()}${citedWorkOnly(c) ? '<span class="badge outline op-cited-only" title="The public record is of the work the applicant cites; it does not show the applicant did it">about cited work</span>' : ''}${c.type ? `<span class="op-cktype">${esc(String(c.type).replace(/_/g, ' '))}</span>` : ''}</div>
      ${aquote(c.span)}
      <div class="op-ck-why"><span>${esc(c.reason)}</span><span class="op-method" title="Method">${esc(c.method || c.extracted_by || 'rules')}</span></div>
      ${c.evidence?.length ? `<details class="disclose op-evd-wrap"><summary>${plural(c.evidence.length, 'lookup')}</summary><ul class="op-ev">${c.evidence.map((e) => `<li><span class="op-tool">${esc(e.tool)}</span><span class="op-evd">${esc(e.detail)}${e.ok === false && /could not be reached|HTTP (401|403|429|5\d\d)/i.test(e.detail || '') ? '<span class="op-evnote"> · our access failed, not a finding</span>' : ''}</span>${srcLink(e.url)}</li>`).join('')}</ul></details>` : ''}
    </li>`).join('')}</ol>${sorted.length > FIRST ? `<button type="button" class="btn sm op-showall" data-showall>Show all ${num(sorted.length)}</button>` : ''}`;
}
function rDelivery(d) {
  const past = d.past || [];
  return `<div class="op-deliv">
      <div class="op-deliv-head"><span>${esc(d.summary)}</span>${srcLink(d.profile_url, 'Manifund profile')}</div>
      <div class="op-method">${esc(d.method || '')}${d.matched_by ? `; linked by ${esc(d.matched_by)}` : ''}</div>
      ${past.length ? `<div class="op-tablewrap"><table class="table op-ptable"><thead><tr><th>Earlier project</th><th>Started</th><th>Outcome</th><th class="num">Updates</th></tr></thead><tbody>${past.map((p) => `<tr>
          <td><div data-content>${link(p.url, p.title)}</div>${p.final_report ? `<div class="op-frep"><span class="k">Final report, ${esc(p.final_report.date)}, self-reported</span>${aquote(p.final_report.excerpt)}</div>` : ''}${p.comparison ? `<div class="op-cmp"><span class="inference-label">${icon('sparkle')}Tool inference</span> Promises against report: <b>${esc(p.comparison.verdict)}</b>. ${esc(p.comparison.reason)}</div>` : ''}</td>
          <td class="nowrap">${esc(p.created)}</td><td><b>${esc(p.label)}</b></td><td class="num">${num(p.updates || 0)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div>`;
}
function rStructure(st) {
  return `<div class="op-structw"><p class="op-line"><span class="inference-label">${icon('sparkle')}Tool inference</span><span class="muted">${esc(st.method || 'rules')} · confidence in the reading, not the work</span></p>
    <ol class="op-tsteps">${st.steps.map((s) => `<li>${aquote(s.span)}<ul class="op-maps">${(s.maps_to || []).map((m) => `<li>${icon('arrowRight')}<span><b>${esc(m.label)}</b> <span class="muted">· ${esc(templateName(m.template))}</span></span><span class="op-conf">${meter(m.confidence, 'Confidence')}<b>${pct(m.confidence)}</b></span></li>`).join('')}</ul></li>`).join('')}</ol></div>`;
}
function rReview(rv) {
  const b = rv.budget || {};
  const pa = rv.prior_art || {};
  const sp = rv.specificity;
  const crit = rv.criteria ? Object.entries(rv.criteria) : [];
  return `<div class="op-review">
    ${rv.method ? `<div class="op-method">${esc(rv.method)}</div>` : ''}
    <div class="op-rv-grid">
      <div class="op-rv"><div class="k">Budget vs comparable grants</div>
        ${b.percentile != null ? `<div class="op-pctl" role="img" aria-label="${esc(`Ask at percentile ${b.percentile}`)}"><span class="track"></span><span class="mark" style="left:${Math.max(0, Math.min(100, b.percentile))}%"><b>${ordinal(b.percentile)}</b></span></div>` : ''}
        <p>${esc(b.note || 'Not available.')}</p></div>
      <div class="op-rv"><div class="k">Plan specificity <span class="faint">rules</span></div>
        ${sp ? `<div class="op-spec"><b>${esc(sp.score)}</b><span>/5</span>${meter(sp.score / 5, 'Plan specificity')}</div><p>${num(sp.milestones)} milestones, ${num(sp.numbers)} quantities${sp.budget_lines != null ? `, ${num(sp.budget_lines)} budget lines` : ''}; ${sp.success_criteria ? 'success criteria stated' : 'no success criteria'}.</p>` : '<p>Not available.</p>'}</div>
    </div>
    <div class="op-rv"><div class="k">Prior work</div><p>${esc(pa.note || 'Not available.')}</p>
      ${(pa.similar_listings || []).length || (pa.similar_papers || []).length ? `<ul class="op-prior">${(pa.similar_listings || []).map((l) => `<li><span class="op-tool">Listing</span>${link(l.url, l.title)}</li>`).join('')}${(pa.similar_papers || []).map((pp) => `<li><span class="op-tool">Paper</span>${link(pp.url, `${pp.title}${pp.year ? ` (${pp.year})` : ''}`)}</li>`).join('')}</ul>` : ''}</div>
    ${crit.length || rv.overall_median != null ? `<div class="op-rv"><div class="k">Reviewer panel${rv.overall_median != null ? ` · median ${esc(rv.overall_median)}/5` : ''} <span class="inference-label">${icon('sparkle')}Tool inference</span></div><ul class="op-crit">${crit.map(([k, v]) => `<li><div class="op-crit-h"><b>${esc(k.replace(/_/g, ' '))}</b><span>median ${esc(v.median)}/5 <span class="faint">(${esc(v.min)} to ${esc(v.max)})</span></span></div>${(v.notes || []).filter((n) => n.quote).slice(0, 1).map((n) => `${aquote(n.quote)}<div class="muted op-small">${esc(n.reason)}</div>`).join('')}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}

// Counterfactual: would others fund this anyway? Public signals only, the same rule the portfolio uses.
function othersDet(x) {
  const o = x.others_likely;
  if (!o) return '';
  const L = { high: 'High', medium: 'Medium', low: 'Low' }[o.level] || o.level;
  const body = `<p class="op-line">${icon('users')}<span>${o.reasons.length ? esc(`${o.reasons.join('; ').replace(/^./, (c) => c.toUpperCase())}.`) : 'No public sign of other funders.'}</span></p>`;
  return det('op-det-others', 'users', 'Others likely to fund', `<span class="op-lvl ${esc(o.level)}">${esc(L)}</span>`, body);
}

function reliabilityDet(x) {
  const rel = x.reliability || [];
  const configured = state.status?.reliability?.configured;
  const rows = rel.map((r) => `<li><div class="op-rel-name"><b data-content>${esc(r.name || r.subject)}</b><span class="muted">${esc(r.role || '')}</span></div><div class="op-rel-st">${r.status === 'complete' ? `<span class="badge outline">${esc(r.label)}</span>` : `<span class="muted">${esc(r.status === 'little_public_record' ? 'Little public record' : r.status === 'not_configured' ? 'Not checked' : r.label || r.status)}</span>`}${srcLink(r.report_url, 'Report')}</div></li>`).join('');
  const body = `${!configured ? `<p class="op-line">${icon('plug')}<a href="#/data">Connect the reliability API</a></p>` : ''}${rel.length ? `<ul class="op-rellist">${rows}</ul>` : '<p class="muted op-none">Nothing to check.</p>'}`;
  return det('op-det-rel', 'plug', 'Reliability', `<span class="op-conn ${configured ? 'on' : ''}"><span class="dot ${configured ? 'on' : 'off'}"></span>${configured ? `${num(rel.length)} checked` : 'Not connected'}</span>`, body);
}

function historyDet(x) {
  const all = (state.session?.decisions || []).filter((e) => e.opportunity_id === x.id).slice().reverse();
  if (!all.length) return '';
  return det('op-det-hist', 'clock', 'History', num(all.length), `<ol class="timeline">${all.map((e) => `<li><span class="node ${e.decision === 'fund' ? 'accent' : ''}"></span><div class="op-hist-row"><b>${esc(DEC_LABEL[e.decision] || e.decision)}${e.amount ? ` · ${money(e.amount)}` : ''}</b><span class="muted">${esc(fmtDateTime(e.at))}</span></div>${e.note ? `<div class="op-hist-note" data-content>${esc(e.note)}</div>` : ''}</li>`).join('')}</ol>`);
}

let smallAskLimit = null;
async function loadSmallAskLimit() {
  if (smallAskLimit == null) { try { smallAskLimit = (await api('/api/config'))?.gate?.small_ask_without_record_usd || 0; } catch { smallAskLimit = 0; } }
  return smallAskLimit;
}
function decideHtml(x) {
  const d = latestDecision(x.id);
  const typical = state.session?.funder?.money?.typical_grant?.best;
  const exc = isGateException(x.gate) || isException(x);
  const minAsk = x.opportunity.amount?.min;
  const ideal = x.opportunity.amount?.ideal;
  const clampAsk = (v) => (v == null ? v : Math.max(minAsk || 0, ideal ? Math.min(v, ideal) : v));
  const ph = exc && minAsk ? minAsk : clampAsk(typical);
  return `<section class="card op-decide" aria-labelledby="op-dec-h">
    <div class="card-head"><h2 id="op-dec-h">Decision</h2>${d ? `<span class="op-right op-dec ${esc(d.decision)}" title="${esc(fmtDateTime(d.at))}">${esc(DEC_LABEL[d.decision] || d.decision)}${d.amount ? ` <span class="amt">${money(d.amount)}</span>` : ''}</span>` : '<span class="op-right faint">Undecided</span>'}</div>
    <form class="card-body op-decform" id="op-decform">
      <div class="op-seg" role="radiogroup" aria-label="Decision">
        ${['fund', 'maybe', 'pass'].map((k) => `<button type="button" role="radio" aria-checked="${d?.decision === k}" data-d="${k}" class="op-segbtn ${k}" title="${DEC_LABEL[k]} (${k[0]})">${icon(k === 'fund' ? 'check' : k === 'maybe' ? 'question' : 'x')}${DEC_LABEL[k]}</button>`).join('')}
      </div>
      <label class="field"><span class="op-flabel">Amount <span class="faint" title="Ask${typical ? ` · your typical grant ${esc(money(typical))}` : ''}">ask ${esc(askText(x.opportunity.amount))}</span></span><span class="op-amt"><span class="cur">$</span><input class="input" name="amount" inputmode="decimal" autocomplete="off" placeholder="${ph ? esc(`e.g. ${ph >= 1000 ? String(Math.round(ph / 1000)) + 'k' : String(ph)}`) : 'e.g. 40k'}" value="${d?.amount ? esc(Number(d.amount).toLocaleString('en-GB')) : ''}"></span></label>
      ${exc ? '<p class="op-excnote" id="op-excnote" role="status" hidden></p>' : ''}
      <label class="field"><span>Why <span class="faint">optional</span></span><textarea class="textarea" name="note" rows="2" placeholder="What tipped it"></textarea></label>
      <button type="submit" class="btn primary op-save" disabled>Choose Fund, Maybe or Pass</button>
    </form>
  </section>`;
}

function metaDet(x, row) {
  const o = x.opportunity;
  const who = o.who || {};
  const web = who.website || who.org?.website;
  const cited = o.cited || {};
  const item = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');
  const body = `<dl class="meta-list op-metalist">
      ${item('Source', o.private ? privateBadge() : `${esc(o.source_label || o.source)}${safeUrl(o.source_url) ? ` ${srcLink(o.source_url, host0(o.source_url) || 'Open listing')}` : ''}`)}
      ${item('Also listed on', (o.also_listed || []).map((a) => link(a.url, a.source)).join(', '))}
      ${item('Applicant', `<span data-content>${esc(who.org?.name || who.name || '—')}</span>${who.org && who.name && who.name !== who.org.name ? `<div class="muted" data-content>${esc(who.name)}</div>` : ''}${who.listed_by && who.listed_by !== who.name ? `<div class="muted" data-content>Listed by ${esc(who.listed_by)}</div>` : ''}${safeUrl(who.profile_url) ? `<div>${srcLink(who.profile_url, 'Profile')}</div>` : ''}`)}
      ${item('Website', web && safeUrl(web) ? srcLink(web, host0(web) || web) : '')}
      ${item('Fetched', o.fetched_at ? esc(fmtDateTime(o.fetched_at)) : '')}
      ${item('Created', row?.created_at ? esc(fmtDate(row.created_at)) : '')}
      ${item('Platform tags', (o.platform_tags || []).length ? `<div class="op-tagrow">${o.platform_tags.map((t) => `<span class="op-tag" data-content>${esc(t)}</span>`).join('')}</div>` : '')}
      ${item('Cited domains', (cited.domains || []).length ? `<div class="op-tagrow">${cited.domains.map((dm) => `<span class="op-tag mono" data-content>${esc(dm)}</span>`).join('')}</div>${(cited.urls || []).length ? `<details class="disclose op-cited"><summary>${plural(cited.urls.length, 'cited link')}</summary><ul>${cited.urls.map((u) => `<li>${link(u, u.replace(/^https?:\/\/(www\.)?/, ''))}</li>`).join('')}</ul></details>` : ''}` : '')}
      ${item('Cited organisations', (cited.orgs || []).length ? `<div class="op-tagrow">${cited.orgs.map((t) => `<span class="op-tag" data-content>${esc(t)}</span>`).join('')}</div>` : '')}
      ${item('Interventions', Object.keys(x.interventions || {}).length ? `<div class="op-tagrow"><span class="inference-label">${icon('sparkle')}Tool inference</span>${Object.entries(x.interventions).map(([k, v]) => `<span class="op-tag" title="${esc((v.hits || []).join(', '))}">${esc(state.library?.interventionById?.[k]?.name || k)} <b>${fit100(v.score)}</b></span>`).join('')}</div>` : '')}
      ${item('ID', `<span class="op-id"><code>${esc(x.id)}</code><button type="button" class="btn ghost sm icon" id="op-copy" aria-label="Copy ID" title="Copy ID">${icon('copy')}</button></span>`)}
      ${state.session ? item('API', `<a href="/api/sessions/${esc(encodeURIComponent(state.session.id))}/opportunities/${esc(encodeURIComponent(x.id))}" target="_blank" rel="noopener" title="The record this page is drawn from">Open as JSON</a>`) : ''}
    </dl>`;
  return det('op-det-meta', 'info', 'Listing details', o.private ? 'your data · local' : esc(o.source_label || o.source || ''), body);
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
const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
export async function render(host, { id, query = {} } = {}) {
  if (!id) { navigate('pipeline', null, null, { replace: true }); return; }
  let x;
  try { x = await getOpportunity(id); } catch (e) {
    host.innerHTML = `<div class="op-bar"><a class="op-back" href="#/pipeline">${icon('arrowLeft')}<span>Back to pipeline</span></a></div><div class="card">${emptyState({ ic: e.status === 404 ? 'search' : 'warn', title: e.status === 404 ? 'Option not found. Open the pipeline to pick another.' : `Could not load: ${esc(e.message)}`, actions: '<a class="btn primary" href="#/pipeline">Open the pipeline</a>' })}</div>`;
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
  host.innerHTML = `<div class="op-page">
    <div class="op-bar">
      <a class="op-back" href="${esc(nav.back)}">${icon('arrowLeft')}<span>${esc(nav.label)}</span></a>
      <button type="button" class="btn sm op-memobtn" id="op-memo" title="Download the decision memo (Markdown)" aria-label="Download memo">${icon('download')}<span>Memo</span></button>
      <a class="btn sm op-mapbtn" href="${esc(href('map', null, { option: x.id }))}" title="Trace this option back to your words" aria-label="Show on the map">${icon('map')}<span>Show on the map</span></a>
      <div class="op-stepper" role="group" aria-label="Move between options">
        ${nav.pos ? `<span class="op-pos"><b>${num(nav.pos)}</b> of ${num(nav.ids.length)}</span>` : ''}
        ${nav.prev ? `<a class="btn sm icon" href="${esc(href('pipeline', nav.prev, nav.from ? { from: nav.from } : null))}" aria-label="Previous option (k)" title="Previous option (k)" data-nav="prev">${icon('chevronUp')}</a>` : `<button type="button" class="btn sm icon" disabled aria-label="Previous option (k)" data-nav="prev">${icon('chevronUp')}</button>`}
        ${nav.next ? `<a class="btn sm icon" href="${esc(href('pipeline', nav.next, nav.from ? { from: nav.from } : null))}" aria-label="Next option (j)" title="Next option (j)" data-nav="next">${icon('chevronDown')}</a>` : `<button type="button" class="btn sm icon" disabled aria-label="Next option (j)" data-nav="next">${icon('chevronDown')}</button>`}
      </div>
    </div>
    <div class="op-grid">
      ${headerHtml(x)}
      <div class="op-decide-slot" id="op-decide-slot">${decideHtml(x)}</div>
      <div class="card op-dets" id="op-dets">
        ${gateDet(x)}
        ${fitDet(x)}
        ${claimsDet(x)}
        <div id="op-research-slot" class="op-slot">${researchDets(x)}</div>
        ${othersDet(x)}
        ${reliabilityDet(x)}
        <div id="op-hist-slot" class="op-slot">${historyDet(x)}</div>
        ${metaDet(x, row)}
      </div>
    </div>
    <div class="op-sticky" id="op-sticky" hidden>${stickyHtml(x)}</div></div>`;
  // The map draws only the top of the shortlist; for any other option say so here rather than open a map without it.
  api('/api/config').then((cfg) => {
    const max = cfg?.shortlist?.max_map_options;
    const onMap = x.shortlist_rank && (!max || x.shortlist_rank <= max);
    const btn = $('.op-mapbtn', host);
    if (onMap || !btn || !max) return;
    btn.outerHTML = `<span class="btn sm op-mapbtn is-off" title="${esc(`The map draws your top ${max}; this option's paths are under Fit`)}">${icon('map')}<span>Not on the map</span></span>`;
  }).catch(() => {});

  // ----- research -----
  let elapsedTimer = null;
  let vfilter = null, showAll = false;
  const tickElapsed = () => {
    clearInterval(elapsedTimer);
    const el = $('#op-elapsed', host);
    if (el) elapsedTimer = setInterval(() => { el.textContent = elapsed(Date.now() - Number(el.dataset.start)); }, 1000);
  };
  function drawResearch(run) {
    const open = $$('#op-research-slot details[open]', host).map((d) => d.id);
    $('#op-glance', host).innerHTML = glanceHtml(x, run);
    $('#op-research-slot', host).innerHTML = researchDets(x);
    open.forEach((i) => { const d = document.getElementById(i); if (d) d.open = true; });
    vfilter = null; showAll = false;
    tickElapsed();
  }
  function applyFilter(k) {
    vfilter = vfilter === k ? null : k;
    $$('[data-vfilter]', host).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vfilter === vfilter)));
    $$('#op-det-research li[data-verdict]', host).forEach((li) => { li.hidden = vfilter ? li.dataset.verdict !== vfilter : li.hasAttribute('data-more') && !showAll; });
    const sa = $('[data-showall]', host); if (sa) sa.hidden = !!vfilter || showAll;
    const fl = $('#op-filterline', host);
    if (fl) { fl.hidden = !vfilter; if (vfilter) fl.firstElementChild.innerHTML = verdictBadge(vfilter); }
  }
  async function startResearch() {
    const b = $('#op-run', host);
    if (b) { b.disabled = true; b.innerHTML = `${icon('refresh')}Starting…`; }
    try {
      const r = await api(`/api/research/${encodeURIComponent(id)}`, { method: 'POST' });
      setResearchStart(id, Date.now());
      x.research = { ...(x.research || {}), state: r.state || 'queued', progress: null };
      runLocal = true;
      drawResearch(true);
      pollResearch(id, title);
    } catch (e) {
      toast(`Research could not start: ${e.message}. Try again in a minute.`, { kind: 'error' });
      drawResearch(false);
    }
    $('#op-glance .op-runline', host)?.setAttribute('tabindex', '-1');
    $('#op-glance .op-runline', host)?.focus({ preventScroll: true });
  }
  tickElapsed();
  // A run started earlier (here or elsewhere) is still going: resume watching it.
  if (['queued', 'running'].includes(x.research?.state)) { if (!researchStart(id)) setResearchStart(id, Date.now()); pollResearch(id, title); }

  mounted = {
    id,
    onProgress: (r) => {
      x.research = { ...(x.research || {}), state: r.state, progress: r.progress };
      const line = $('#op-glance .op-runline', host);
      const fresh = document.createElement('div'); fresh.innerHTML = runHtml(x, true);
      if (line && fresh.firstElementChild) { line.replaceWith(fresh.firstElementChild); tickElapsed(); }
    },
    onResearch: async () => {
      runLocal = false;
      const y = window.scrollY;
      const hadFocus = !!document.activeElement?.closest?.('#op-blocks');
      try { x = await getOpportunity(id); } catch { /* keep the old item */ }
      // Research can change the gate (claims supported by tool research count as track record): refresh it too.
      const gOpen = $('#op-det-gate', host)?.open;
      $('#op-blocks', host).innerHTML = blocksHtml(x);
      const g = $('#op-det-gate', host); if (g) { g.outerHTML = gateDet(x); if (gOpen) $('#op-det-gate', host).open = true; }
      drawResearch(false);
      const st = $('#op-sticky', host); if (st) st.innerHTML = stickyHtml(x);
      window.scrollTo(0, y);
      if (hadFocus) $('#op-run', host)?.focus({ preventScroll: true });
      $('#op-blocks .op-blk-claims', host)?.classList.add('op-flash');
    },
  };

  // ----- one delegated click handler: survives re-renders of any part -----
  const openDet = (did) => { const d = document.getElementById(did); if (d && host.contains(d)) d.open = true; return d; };
  $('.op-page', host).addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-open]');
    if (!t || !host.contains(t)) return;
    if (t.id === 'op-run') { startResearch(); return; }
    if (t.id === 'op-memo') { downloadMemo(x); toast('Memo downloaded'); return; }
    if (t.id === 'op-copy') { toast((await copyText(id)) ? 'ID copied' : 'Could not copy the ID', { kind: 'info' }); return; }
    if (t.classList.contains('op-more')) {
      const txt = t.previousElementSibling; const open = txt.classList.toggle('open');
      t.textContent = open ? 'Show less' : 'Show all'; t.setAttribute('aria-expanded', String(open)); return;
    }
    if (t.dataset.vfilter) {
      const d = openDet('op-det-research');
      applyFilter(t.dataset.vfilter);
      if (vfilter && d) d.scrollIntoView({ behavior: smooth(), block: 'start' });
      return;
    }
    if (t.hasAttribute('data-vclear')) { applyFilter(vfilter); return; }
    if (t.hasAttribute('data-showall')) {
      showAll = true;
      const more = $$('#op-det-research li[data-more]', host);
      more.forEach((li) => { li.hidden = false; });
      t.hidden = true;
      const f = more[0]?.querySelector('blockquote'); if (f) { f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); }
      return;
    }
    if (t.dataset.open) {
      const d = openDet(t.dataset.open);
      if (!d) return;
      const target = t.dataset.check ? document.getElementById(`op-ck-${t.dataset.check}`) : d;
      (target || d).scrollIntoView({ behavior: smooth(), block: t.dataset.check ? 'center' : 'start' });
      if (target && target !== d) { target.focus({ preventScroll: true }); target.classList.remove('op-hl'); void target.offsetWidth; target.classList.add('op-hl'); }
      else d.querySelector('summary')?.focus({ preventScroll: true });
      return;
    }
    if (t.dataset.jump) {
      const el = document.getElementById(t.dataset.jump);
      if (!el) return;
      el.scrollIntoView({ behavior: smooth(), block: 'start' });
      el.querySelector('button, input, textarea')?.focus({ preventScroll: true });
    }
  });

  // ----- decision -----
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
      save.textContent = saved ? `Recorded: ${DEC_LABEL[choice]}` : choice ? `Record: ${DEC_LABEL[choice]}` : 'Choose Fund, Maybe or Pass';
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
        if (!excNote.hidden) excNote.innerHTML = `${icon('warn')}<span>Above the ${esc(money(lim))} the exception covers</span>`;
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
        toast(`Recorded: ${DEC_LABEL[choice]}${amount ? ` ${money(amount)}` : ''}`);
        slot.innerHTML = decideHtml(x);
        const hs = $('#op-hist-slot', host); if (hs) { const was = $('#op-det-hist', hs)?.open; hs.innerHTML = historyDet(x); if (was) $('#op-det-hist', hs).open = true; }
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

  const sticky = $('#op-sticky', host);
  let io = null;
  if (sticky && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(([en]) => { sticky.hidden = en.isIntersecting; }, { threshold: 0.15 });
    io.observe($('#op-decide-slot', host));
  }

  // j / k between options; f, m, p choose Fund, Maybe or Pass, then Enter on the focused button records it.
  let lastG = 0;
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const a = document.activeElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName) || a?.isContentEditable || document.querySelector('.palette')) return;
    const to = e.key === 'j' ? nav.next : e.key === 'k' ? nav.prev : null;
    if (to) { e.preventDefault(); navigate('pipeline', to, nav.from ? { from: nav.from } : null); return; }
    const afterG = lastG && Date.now() - lastG < 1200;
    lastG = e.key === 'g' ? Date.now() : 0;
    const d = !afterG && { f: 'fund', m: 'maybe', p: 'pass' }[e.key];
    const seg = d && host.querySelector(`#op-decform [data-d="${d}"]`);
    if (seg) { e.preventDefault(); seg.click(); host.querySelector('#op-decform .op-save')?.focus(); }
  };
  document.addEventListener('keydown', onKey);

  return () => { document.removeEventListener('keydown', onKey); io?.disconnect(); clearInterval(elapsedTimer); if (mounted?.id === id) mounted = null; };
}
