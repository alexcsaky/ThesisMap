// 04 Committee paper: one page per opportunity, designed to print on A4. Diligence (the gate) and alignment
// (fit) are separate sections and never combined. Every representation carries its status and a footnoted source.
import { $, $$, esc, link, money, dateTime, dateOnly, timeOnly, host, safeUrl, api, toast, skeleton, claimedMark, verdictMark, statusMark, privMark, CHECK_MARK, VERDICT_LABEL, checkState, checkSummary, jumpTo, unmd, hasText, gateLabel, method , decisionName , errText , scenarioLabel , reasonText , plural , tidy , refOnly, refOnlyCount , weakMatch } from '../util.js';
import { stanceOn, state, portfolio, findItem, fetchItem, decisionFor, decide, parseAmount, rankOf, loadResults, emit } from '../state.js';
import { verifiedCount, claimedCount, picked } from './pipeline.js';

let el = null;
let currentId = null;
const runs = {}; // research runs in progress, by opportunity id: { started, state, timer }

export function render(root, params) {
  el = root;
  currentId = params[0] || state.results?.shortlist[0]?.id || null;
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 04 · Committee paper</div><h1>Committee paper</h1></div></div>${state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(10)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  paint();
}
export function update(what) {
  if (!el || !document.body.contains(el)) return false;
  if (what === 'decision' || what === 'results' || what === 'research') { if (state.results) paint(); else render(el, []); return true; }
  return false;
}

// ---------- footnotes ----------
function notes(prefix = '') {
  const list = [];
  const ref = (url, label) => {
    if (!safeUrl(url)) return '';
    let i = list.findIndex((n) => n.url === url);
    if (i < 0) { list.push({ url, label: label || host(url) }); i = list.length - 1; }
    return `<a class="fn" href="#${prefix}fn-${i + 1}" aria-label="Note ${i + 1}">${i + 1}</a>`;
  };
  const html = () => (list.length ? `<ol class="notes">${list.map((n, i) => `<li id="${prefix}fn-${i + 1}">${esc(n.label)}: ${link(n.url, n.url)}</li>`).join('')}</ol>` : '');
  return { ref, html };
}

// id: 'p-reps' and so on on the paper; '@p-reps' in the board pack (class only, since many papers share the page).
const sec = (no, id, title, plain, body) => `<section class="doc-sec${id ? ` sec-${id.replace('@', '')}` : ''}"${id && id[0] !== '@' ? ` id="${id}"` : ''}><h3${id && id[0] !== '@' ? ' aria-level="2"' : ''}><span class="no">${no}</span>${esc(title)}${plain ? `<span class="plain">${esc(plain)}</span>` : ''}</h3>${body}</section>`;

function beliefsFor(template) {
  const R = state.results;
  const ids = R.map.edges.filter((e) => e.to === `t:${template}` && e.from.startsWith('b:')).map((e) => e.from.slice(2));
  return state.session.statements.filter((s) => ids.includes(s.id));
}
const POS = { agree: 'concurs with the consensus view', partly: 'partly dissents', depart: 'dissents from the consensus view', reject_framing: 'rejects the framing', emphasised: 'stresses this step', unanswered: 'was not challenged in the interview (standard weight)' };

function alignmentHtml(x) {
  const f = x.fit;
  const s = state.session;
  if (!f.paths.length) return '<p class="empty-line">No step in the mandate\'s threat models matched this opportunity.</p>';
  const seenT = new Set(), seenB = new Set();
  // Paths in the order they count towards the fit: strength × the weight of the threat model (adopted in part counts less).
  const tw = (p) => state.config?.fit?.template_weight?.[s.funder?.templates?.find((t) => t.id === p.template)?.status] ?? 1;
  let toldWeak = 0;
  const paths = [...f.paths].sort((a, b) => b.contrib * tw(b) - a.contrib * tw(a)).slice(0, 3).map((p) => {
    const reason = s.statements.find((st) => st.kind === 'crux_reason' && st.ref?.template === p.template && st.ref?.step === p.step);
    const stance = s.statements.find((st) => st.kind === 'crux' && st.ref?.template === p.template && st.ref?.step === p.step);
    const amend = s.statements.filter((st) => st.kind === 'crux_amendment' && st.ref?.template === p.template && st.ref?.step === p.step).at(-1);
    const how = stanceOn(p.template, p.step);
    let belief = '';
    if (!seenT.has(p.template)) {
      seenT.add(p.template);
      const b = beliefsFor(p.template).find((st) => !seenB.has(st.id));
      if (b) seenB.add(b.id);
      if (b) belief = `<blockquote class="words sm">${esc(b.text)}<cite>The mandate, ${b.kind === 'goal' ? 'objectives' : 'beliefs'} · verbatim</cite></blockquote>`;
    }
    return `<div class="align-path">
      ${belief}
      <div class="chain"><span class="tmn">${esc(p.template_name)}</span><span class="arr">→</span><span class="stp">${esc(p.step_label)}</span><span class="arr">→</span><span class="ivn">${esc(p.intervention_name)}</span><span class="muted num" style="margin-left:auto" title="How strongly this path counts towards the fit: how well the work matches the step, times the step's weight in the mandate and the threat model's weight">counts ${Math.round(p.contrib * tw(p) * 100)}${tw(p) < 1 ? ` <span class="muted">(×${tw(p)}: threat model adopted in part)</span>` : ''}</span></div>
      <div class="small stance" style="margin-top:4px">On this step the funder ${how === 'amended' ? 'first dissented, then accepted the consensus view after the challenge (accepted amendment)' : how === 'own_words' ? 'answered in their own words, which the tool read as agreement' : esc(POS[p.step_state] || p.step_state)}.${p.evidence.length ? ` Words in the listing: ${p.evidence.map((w) => `<span class="quote">“${esc(w)}”</span>`).join(', ')}.` : ''}${weakMatch(p) ? (toldWeak++ ? ' <span class="waived-tag">weak match</span>' : ' <b>Weak match:</b> only generic words or the applicant\'s own platform tags tie this listing to the step; read the summary before relying on it.') : ''}</div>
      ${p.structure ? `<div class="small muted" style="margin-top:4px">Structured reading of the application (${Math.round(p.structure.mean * 100)}%${p.structure.spread != null ? ` ± ${Math.round(p.structure.spread * 50)}` : ''}): <span class="quote">“${esc(p.structure.span || '')}”</span> ${claimedMark()}</div>` : ''}
      ${stance && stance.ref?.choice !== 'same' ? `<blockquote class="words sm" style="margin-top:8px">${esc(stance.text)}<cite>${amend && how === 'amended' ? 'The funder\'s first position on this step' : 'The funder\'s position on this step'} · verbatim</cite></blockquote>` : ''}
      ${amend && how === 'amended' ? `<blockquote class="words sm amend">${esc(amend.text || 'I accept the consensus view.')}<cite>After the challenge: accepted amendment · verbatim</cite></blockquote>` : ''}
      ${reason ? `<blockquote class="words sm">${esc(reason.text)}<cite>The funder's reasoning · verbatim</cite></blockquote>` : ''}
    </div>`;
  }).join('');
  return `<p class="small" style="margin-bottom:10px"><b class="num" style="font-size:15px">${Math.round(f.score * 100)}</b> out of 100, from the threat models and steps below and the ticket size. ${esc(f.size_reason)}${(() => { const o = x.opportunity; const lo = state.session.funder?.money?.typical_grant?.low; const max = Math.max(o.amount?.ideal || 0, o.amount?.min || 0); return lo && max && max < lo ? ` The whole ask (${money(max)}) is below the smallest grant in the mandate (${money(lo)}); the size score does not count that.` : ''; })()}</p>${paths}`;
}

function repsHtml(x, fn) {
  const o = x.opportunity;
  const s = o.signals || {};
  const rec = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])];
  const rows = [];
  // keep: the row also appears on the one-page summary (two verified records, the applicant's own main claim and the
  // most telling research verdict), so the summary is a fair sample, not only the verified rows.
  const row = (a, b, c, keep = false) => `<tr${keep ? ' class="brief-keep"' : ''}><td data-l="Representation"><span class="rep-t">${a}</span></td><td data-l="Status">${b}</td><td data-l="Source">${c}</td></tr>`;
  let nRec = 0, nClaim = 0;
  for (const v of rec) rows.push(row(`${esc(v.text)}${v.verified_by ? `<span class="sub">${esc(v.verified_by)}${v.kind === 'origin' ? ' · provenance, not counted as a track record' : ''}${sameProject(v, o) ? ' · funding to this same project' : ''}</span>` : ''}`, v.kind === 'origin' ? '<span class="st src" title="Where the listing came from: a platform record, not a statement about the team">record</span>' : statusMark(v.status), o.private ? `Your records${fn.ref(v.source_url, 'Your records')}` : `Platform record${fn.ref(v.source_url, 'Platform record')}`, v.kind !== 'origin' && nRec++ < 2));
  for (const c of (o.claims || []).filter((c) => hasText(c.text))) rows.push(row(`<b>${esc(c.label)}.</b> ${esc(unmd(c.text))}`, claimedMark(), `Application${fn.ref(c.source_url, `Application on ${o.source_label}`)}`, nClaim++ < 1));
  const R = x.research;
  const RANK = { contradicted: 0, supported: 1, 'partly supported': 2, 'not found': 3, 'could not check': 4 };
  const cost = (c) => (RANK[c.verdict] ?? 5) + (refOnly(c) ? 1.5 : 0) + (/https?:\/\//.test(c.span || '') ? 1 : 0) + Math.min(1, String(c.span || '').length / 400);
  const best = [...(R?.claims?.claims || [])].sort((a, b) => cost(a) - cost(b))[0];
  for (const c of R?.claims?.claims || []) {
    // A lookup that failed (for example GitHub refusing an unauthenticated request) is not a source: it is named
    // as a gap in the checking, and only lookups that answered are footnoted.
    // A search that answered but found nothing is named, not footnoted: its query URL is not a source.
    const ok = (c.evidence || []).filter((e) => e.ok !== false && !e.none);
    const empty = [...new Set((c.evidence || []).filter((e) => e.ok !== false && e.none).map((e) => e.tool))];
    const failed = [...new Set((c.evidence || []).filter((e) => e.ok === false).map((e) => e.tool))];
    const isLink = /^https?:\/\/\S+$/.test(String(c.span).trim());
    rows.push(row(`${isLink ? `<span class="muted">Link cited:</span> ${link(c.span.trim(), c.span.trim().replace(/^https?:\/\//, ''))}` : `<span class="quote">“${esc(unmd(c.span))}”</span>`}<span class="sub">${esc(c.reason)} <span class="muted">Checked by ${esc(method(c.method))}.</span>${empty.length ? ` <span class="muted">Searched ${esc(empty.join(', '))}: nothing matching found.</span>` : ''}${failed.length ? ` <span class="muted">Not checked: ${esc(failed.join(', '))} could not be reached from this server.</span>` : ''}</span>`, `${claimedMark()}<div style="margin-top:4px">${verdictMark(c.verdict)}</div>${refOnly(c) ? '<span class="sub">reference only: not tied to the applicant</span>' : ''}`, `Application<span class="sub">checked by tool research${[...new Set(ok.map((e) => fn.ref(e.url, `${e.tool}: ${e.detail}`)))].join('') || ': no source to cite'}</span>`, c === best));
  }
  if (!rows.length) return '<p class="empty-line">No representations recorded.</p>';
  const t = R?.claims?.tally || {};
  const tallyLine = Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${v} ${VERDICT_LABEL[k] || k}${k === 'partly supported' && refOnlyCount(R) ? (refOnlyCount(R) === v ? ' (references only)' : ` (${refOnlyCount(R)} references only)`) : ''}`).join(', ');
  const brief = `<p class="brief-only small"><b>${verifiedCount(o)} verified, ${claimedCount(x)} claimed by the applicant</b>${tallyLine ? `; tool research on ${R.claims.claims.length} of the claims: ${esc(tallyLine)}` : ''}. A sample is shown below.</p>`;
  return `<p class="plain">Platform records are <b>verified</b>. Everything the applicant wrote is <b>claimed by applicant</b>. Tool research reports what public evidence it found; it is never called verified.</p>
    ${brief}<div class="table-wrap"><table class="ledger reps stack"><thead><tr><th>Representation</th><th>Status</th><th>Source</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function risksOf(x) {
  const o = x.opportunity;
  const out = [];
  const g = x.gate;
  for (const c of g.checks.filter((c) => c.result === 'fail' || c.result === 'unknown')) out.push(`<b>Diligence ${c.result === 'fail' ? 'failed' : 'could not decide'}: ${esc(c.label)}.</b> ${esc(c.reason)}`);
  if (g.checks.some((c) => checkState(c, g) === 'waived')) {
    out.push('<b>No verified track record.</b> The track-record check was waived because the minimum ask is small; nothing about this team has been verified.');
    const min = o.amount?.min ?? o.amount?.ideal;
    const limit = state.config?.gate?.small_ask_without_record_usd;
    const pfAmt = portfolio()?.items?.find((i) => i.id === x.id)?.amount;
    const decAmt = decisionFor(x.id)?.amount;
    const big = Math.max(pfAmt || 0, decAmt || 0);
    if (min && big > min) out.push(`<b>Diligence tested the minimum ask (${money(min)}), not the amount on the table.</b> ${pfAmt ? `The proposed allocation is ${money(pfAmt)}` : ''}${pfAmt && decAmt ? ' and ' : ''}${decAmt ? `the minuted decision is ${money(decAmt)}` : ''}${limit && big > limit ? `; at that size the small-ask waiver (up to ${money(limit)}) would not apply` : ''}.`);
  }
  const same = [...(o.signals?.prior_grants || []), ...(o.signals?.platform_funding || [])].filter((v) => v.status === 'verified' && sameProject(v, o));
  if (same.length) out.push(`<b>Already funded for this same project.</b> ${same.map((v) => esc(v.text)).join('; ')}. It counts towards the track record and the ask ratio here; check what the new money adds, and whether that funder is likely to continue.`);
  if (x.fallback) out.push('<b>Possibly low quality, but the only close match.</b> Nothing that fits the mandate passed diligence.');
  if (g.little_public_record) out.push('<b>Little public record.</b> No organisation or cited bodies could be checked by an external reliability service.');
  const t = x.research?.claims?.tally;
  if (t?.contradicted) out.push(`<b>${t.contradicted} claim${t.contradicted > 1 ? 's' : ''} contradicted</b> by tool research.`);
  if (t && (t['not found'] || t['could not check'])) out.push(`Of the applicant's statements tool research tried to check, ${[t['not found'] ? `${t['not found']} found no supporting record` : '', t['could not check'] ? `${t['could not check']} could not be checked` : ''].filter(Boolean).join(' and ')} (see Representations).`);
  const d = x.research?.delivery;
  if (d && /poor|not delivered|no report/i.test(`${d.status} ${d.summary}`)) out.push(`<b>Past delivery:</b> ${esc(d.summary)}`);
  const b = x.research?.review?.budget;
  if (b?.percentile != null && b.percentile >= 75) out.push(`The minimum ask is at or above ${b.percentile}% of comparable public grants (median ${money(b.median)}).`);
  if (x.fit.size_fit != null && x.fit.size_fit < 1) out.push(`Ticket size: ${esc(x.fit.size_reason)}`);
  const pf = portfolio()?.items?.find((i) => i.id === x.id);
  if (pf?.others_likely?.level && pf.others_likely.level !== 'low') out.push(`Additionality: the chance that others fund this anyway is ${esc(pf.others_likely.level)} (${esc(pf.others_likely.reasons.join('; '))}).`);
  if (!x.research?.ran_at) out.push('No tool research has been run on this application yet.');
  return out;
}

// One line for the one-page summary: how the fit stands up when each belief is reversed (the full table is in section 6).
function briefScenarios(x) {
  const R = state.results;
  const scen = R.sensitivity?.items?.[x.id] ? { labels: R.sensitivity.scenarios.map((v) => v.label), changes: R.sensitivity.items[x.id] }
    : x.sensitivity ? { labels: x.sensitivity.scenarios.map((v) => v.label), changes: x.sensitivity.changes } : null;
  if (!scen?.changes?.length) return '';
  const weak = scen.changes.map((c, k) => ({ c, label: scen.labels[k] })).filter((v) => v.c.weakens);
  const holds = scen.changes.length - weak.length;
  return `<p class="brief-only small" style="margin-top:6px"><b>What would change the view.</b> The fit holds under ${holds} of ${scen.changes.length} reversed beliefs${weak.length ? `; it weakens ${weak.map((v) => `${esc(scenarioLabel(v.label).replace(/^If /, 'if '))} (fit ${Math.round(v.c.from * 100)} → ${Math.round(v.c.to * 100)})`).join('; ')}` : ''}.</p>`;
}

function changeHtml(x) {
  const R = state.results;
  const s = state.session;
  const inAlloc = portfolio()?.items?.some((i) => i.id === x.id);
  // Scenarios for any opportunity: from the results (pipeline and declined) or from the item fetched on its own.
  const scen = R.sensitivity?.items?.[x.id] ? { labels: R.sensitivity.scenarios.map((v) => v.label), changes: R.sensitivity.items[x.id] }
    : x.sensitivity ? { labels: x.sensitivity.scenarios.map((v) => v.label), changes: x.sensitivity.changes } : null;
  const drop = state.config?.portfolio?.robustness_drop ?? 0.3;
  const table = scen?.changes?.length ? `<div class="table-wrap"><table class="ledger stack"><thead><tr><th>If this belief in the mandate is wrong</th><th class="r">Fit</th><th class="r">Change</th><th>Result</th></tr></thead><tbody>${scen.labels.map((label, k) => ({ label, k, n: (portfolio()?.scenarios || []).findIndex((v) => v.label === label) })).sort((x, y) => (x.n < 0 ? 99 : x.n) - (y.n < 0 ? 99 : y.n)).map(({ label, k, n }) => {
    const c = scen.changes[k];
    const a = Math.round(c.from * 100), b = Math.round(c.to * 100);
    return `<tr${c.weakens ? ' class="weak"' : ''}><td data-l="Scenario">${n >= 0 ? `<span class="muted num">S${n + 1}</span> ` : ''}${esc(scenarioLabel(label).replace(/^If you are wrong/, 'Wrong').replace(/^If /, '').replace(/^./, (ch) => ch.toUpperCase()))}</td><td data-l="Fit" class="r num nowrap">${a} → ${b}</td><td data-l="Change" class="r num">${b === a ? '0' : `${b > a ? '+' : '−'}${Math.abs(b - a)}`}</td><td data-l="Result">${c.weakens ? '<b style="color:var(--fail)">weakens</b>' : 'holds'}</td></tr>`;
  }).join('')}</tbody></table></div>
    <p class="plain" style="margin-top:6px">Each belief reversed in turn and the fit re-scored; it weakens if fit falls by ${Math.round(drop * 100)}% or more. A rise means a step the mandate discounted counts for more once that belief is reversed.${inAlloc ? ' This opportunity is in the proposed allocation, so these are the same results as the stress-test grid in section 05.' : ''}</p>` : '<p class="empty-line">The mandate took no positions on the challenges, so there is nothing to reverse.</p>';
  const stepsHere = new Set(x.fit.paths.map((p) => `${p.template}:${p.step}`));
  const minds = s.statements.filter((st) => st.kind === 'crux_reason' && stepsHere.has(`${st.ref?.template}:${st.ref?.step}`));
  return `${table}
    ${minds.length ? `<p class="small" style="margin-top:12px">In the funder's own words, what would change their mind on the steps this opportunity addresses:</p>${minds.map((m) => `<blockquote class="words sm">${esc(m.text)}<cite>Verbatim, from the challenge</cite></blockquote>`).join('')}` : ''}`;
}

function researchHtml(x, pack = false) {
  const R = x.research;
  const run = runs[x.id];
  const llm = state.status?.llm?.enabled;
  let head;
  if (pack) head = `<p class="small">${R?.ran_at ? `Research ran ${esc(dateTime(R.ran_at))} ${R.llm ? `with ${esc(R.llm)}` : 'without Claude (public APIs and rules only)'}.` : 'Not researched yet.'}</p>`;
  else if (run && (run.state === 'queued' || run.state === 'running')) {
    const secs = Math.round((Date.now() - run.started) / 1000);
    head = `<div class="research-wait" role="status"><span class="ring" aria-hidden="true"></span><div><b>Research agents at work</b> · <span id="r-state">${esc(run.state)}</span> · <span class="num" id="r-elapsed">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span> elapsed
      <div class="muted small">${llm ? 'With Claude on this takes about two minutes and costs about $1.80.' : 'Without Claude it uses public APIs and rules only; how long it takes depends on those services.'} You can leave this page; the results are saved.</div>
      <ul class="agents"><li>Claims: extracts each checkable claim and looks for public evidence</li><li>Delivery: links the applicant to earlier funded projects and their reports</li><li>Structure: reads the theory of change into threat-model steps</li><li>Review: the ask against comparable grants, prior work, plan specificity</li></ul></div></div>`;
  } else {
    head = `<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap" class="no-print"><span class="small">${R?.ran_at ? `Research ran ${esc(dateTime(R.ran_at))} ${R.llm ? `with ${esc(R.llm)}` : 'without Claude (public APIs and rules only)'}.` : 'Not researched yet.'}${run?.state === 'error' ? ' <b style="color:var(--fail)">The last run failed.</b>' : ''}</span>
      ${R?.llm && !llm ? '<span class="small muted" style="max-width:34ch">Claude is off on this machine, so re-running would replace this Claude research with rule-based checks. Re-run where Claude is on.</span>' : `<button class="btn sm" type="button" id="run-research">${R?.ran_at ? 'Re-run research' : 'Run research'}</button>`}</div>`;
  }
  if (!R?.ran_at) return head;
  const d = R.delivery, rv = R.review, st = R.structure;
  return `${head}
    <dl class="facts" style="margin-top:12px">
      ${R.claims ? `<dt>Claims checked</dt><dd>${Object.entries(R.claims.tally || {}).map(([k, v]) => `${v} ${esc(VERDICT_LABEL[k] || k)}${k === 'partly supported' && refOnlyCount(R) ? ` (${refOnlyCount(R) === v ? (v === 1 ? 'a cited reference found, not tied to the applicant' : 'each only a cited reference found, not tied to the applicant') : `${refOnlyCount(R)} of them only a cited reference found`})` : ''}`).join(' · ')} <span class="muted">(${esc(R.claims.method || '')})</span></dd>` : ''}
      ${d ? `<dt>Past delivery</dt><dd>${esc(d.summary)}${[...(x.opportunity.signals?.prior_grants || [])].some((v) => v.status === 'verified') ? ' <span class="muted">(Manifund reports only; verified grants from other records are listed under Representations.)</span>' : ''} ${d.profile_url ? link(d.profile_url, 'Manifund profile') : ''}${(d.past || []).map((p) => `<div class="small">${link(p.url, p.title)} · ${esc(p.created)} · <b>${esc(p.label)}</b>${p.comparison ? ` · promises against report: ${esc(p.comparison.verdict)}` : ''}</div>`).join('')}</dd>` : ''}
      ${rv?.budget ? `<dt>Ask against comparable grants</dt><dd>${rv.budget.status === 'ok' && rv.budget.median != null ? `Minimum ask ${money(rv.budget.ask)} is at or above ${rv.budget.percentile}% of ${rv.budget.n} public grants for ${esc((state.library?.interventionById?.[rv.budget.intervention]?.name || rv.budget.intervention).toLowerCase())}: median ${money(rv.budget.median)}, middle half ${money(rv.budget.p25)} to ${money(rv.budget.p75)}, 90th percentile ${money(rv.budget.p90)}.` : esc(tidy(rv.budget.note || ''))}</dd>` : ''}
      ${rv?.prior_art ? `<dt>Prior work</dt><dd>${esc(tidy(rv.prior_art.note || ''))}${[...new Map((rv.prior_art.similar_listings || []).filter((l) => !/^manifund funding goal$/i.test(String(l.title || '').trim())).map((l) => [l.url, l])).values()].slice(0, 3).map((l) => `<div class="small">Similar listing: ${link(l.url, l.title)}</div>`).join('')}${(rv.prior_art.similar_papers || []).slice(0, 3).map((pp) => `<div class="small">Similar paper: ${link(pp.url, `${pp.title} (${pp.year})`)}</div>`).join('')}</dd>` : ''}
      ${rv?.specificity ? `<dt>Plan specificity</dt><dd>${rv.specificity.score} of 5 on a rule-based count · ${plural(rv.specificity.milestones, 'milestone mention')}, ${plural(rv.specificity.numbers, 'quantity', 'quantities')}, ${rv.specificity.success_criteria ? 'states success criteria' : 'no success criteria'}</dd>` : ''}
      ${rv?.overall_median != null ? `<dt>Reviewer panel</dt><dd>median ${rv.overall_median}/5</dd>` : ''}
      ${st?.steps?.length ? `<dt>Theory of change</dt><dd>${st.steps.every((x2) => (x2.maps_to[0]?.confidence ?? 0) < 0.5) ? '<div class="small muted">No sentence reads onto a threat-model step with 50% confidence or more.</div>' : ''}${[...new Map(st.steps.filter((x2) => (x2.maps_to[0]?.confidence ?? 0) >= 0.5).map((x2) => [x2.span, x2])).values()].slice(0, 3).map((x2) => `<div class="small" style="margin-bottom:4px"><span class="quote">“${esc(unmd(x2.span))}”</span>${x2.maps_to.slice(0, 1).map((m) => ` <span class="muted">reads as</span> ${esc(m.label)}${outsideMandate(m) ? ' <span class="muted">(a threat model outside the mandate)</span>' : ''}${/rule|keyword/i.test(st.method || '') ? ' <span class="muted">(keyword match)</span>' : ` <span class="muted">(confidence ${Math.round(m.confidence * 100)}%)</span>`}`).join('')}</div>`).join('')}<div class="muted small">Method: ${esc(st.method)}</div></dd>` : ''}
    </dl>`;
}

// How this opportunity's main kind of work stands against the sealed first read (attribution, not a judgement).
function preCommitLine(x) {
  const c = state.results.comparison;
  const p = x.fit.paths[0];
  if (!c || !p) return '';
  const kind = esc(p.intervention_name);
  const where = c.agree.some((k) => k.id === p.intervention) ? `<b>${kind}</b> work, which the funder's sealed first read also named`
    : c.tool_only.some((k) => k.id === p.intervention) ? `<b>${kind}</b> work, which the funder's sealed first read did not mention: the tool brings it in for the step “${esc(p.step_label)}”`
      : `<b>${kind}</b> work, not among the kinds of work the funder's first read named`;
  return `<p class="small precommit-line"><span class="kicker" style="margin-right:6px">Against the pre-commitment</span>This is ${where}.<span class="no-print"> <a href="#/precommit">The sealed record</a>.</span></p>`;
}

function decisionHtml(x, pack = false) {
  const all = (state.session.decisions || []).filter((d) => d.opportunity_id === x.id);
  const last = all.at(-1);
  return `<div class="decision-block">
    <div class="kicker">Committee decision</div>
    ${pack ? '' : `<p class="small no-print" style="margin:4px 0 8px">Enter the amount and the reason first; choosing a decision minutes it at once, with the evidence as it stands.</p>
    <div class="fields no-print"><label class="sr" for="dec-amount">Amount</label><input id="dec-amount" inputmode="numeric" placeholder="Amount, e.g. 40k" value="${last?.amount ? esc(Math.round(last.amount).toLocaleString('en-GB')) : ''}">
      <label class="sr" for="dec-note">Reason</label><input id="dec-note" placeholder="Reason, in your words (recorded verbatim)"></div>
    <div class="opts no-print" role="group" aria-label="Decision">
      <button class="btn" type="button" data-decide="fund" aria-pressed="${last?.decision === 'fund'}">Fund</button>
      <button class="btn" type="button" data-decide="maybe" aria-pressed="${last?.decision === 'maybe'}">Hold for discussion</button>
      <button class="btn" type="button" data-decide="pass" aria-pressed="${last?.decision === 'pass'}">Decline</button>
    </div>
    <div id="dec-confirm-box"></div>`}
    <div class="record">${all.length ? all.map((d) => `<div>Minuted ${esc(dateTime(d.at))}: <span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span>${d.amount ? ` <b class="num">${money(d.amount)}</b>` : ''}${d.note ? ` · <span class="quote">“${esc(d.note)}”</span>` : ''}</div>`).join('') : 'No decision minuted yet. Each decision is minuted with the state of the evidence at that moment.'}</div>
  </div>`;
}

function paint() {
  const R = state.results;
  const x = findItem(currentId);
  el.className = 'view wide';
  if (!currentId) {
    if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 04 · Committee paper</div><h1>Committee paper</h1></div></div><div class="empty"><h3>No opportunity in the pipeline</h3><p>Nothing close to the mandate passed diligence, and there is no close fit to show instead. Search every open listing to open a paper on any of them.</p><a class="btn" href="#/pipeline/beyond">Search beyond the pipeline</a></div>`;
    return;
  }
  if (!x) {
    if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
    const want = currentId;
    el.innerHTML = `<div class="paper-wrap"><article class="sheet paper">${skeleton(12)}</article></div>`;
    fetchItem(want).then(() => { if (currentId === want && location.hash.startsWith('#/paper/')) paint(); }).catch(() => {
      if (currentId !== want || !location.hash.startsWith('#/paper/')) return;
      el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 04 · Committee paper</div><h1>Paper not found</h1><p class="lede">There is no open opportunity with this reference. It may have closed since the listings were fetched.</p></div><div class="actions"><a class="btn" href="#/pipeline">Back to the pipeline</a></div></div>`;
    });
    return;
  }
  const list = R.shortlist;
  const idx = list.findIndex((y) => y.id === x.id);
  const prev = idx > 0 ? list[idx - 1] : null, next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
  el.innerHTML = `<div class="paper-wrap">
    <article class="sheet paper" aria-label="Committee paper">${paperDoc(x)}</article>
    <aside class="paper-side no-print" aria-label="Paper tools">
      <div class="box"><h4>This paper</h4><div style="display:grid;gap:6px"><button class="btn sm" type="button" id="print-paper">Print or save as PDF (A4)</button><button class="btn sm" type="button" id="print-brief">One-page summary (A4)</button><a class="btn sm" href="#/pack">Board pack with all papers</a><button class="btn sm" type="button" id="cmp-add" aria-pressed="${picked.has(x.id)}">${picked.has(x.id) ? 'In the comparison' : 'Add to comparison'}</button>${picked.size >= 2 ? `<a class="btn sm" href="#/compare/${[...picked].map(encodeURIComponent).join(',')}">Compare ${picked.size}</a>` : ''}<a class="btn sm" href="#/pipeline">Back to the pipeline</a></div></div>
      <div class="box"><h4>Contents</h4><div style="display:grid;gap:3px">${[['p-summary', '1 Summary'], ['p-diligence', '2 Due diligence'], ['p-alignment', '3 Fit to the mandate'], ['p-reps', '4 Representations'], ['p-risks', '5 Risks'], ['p-change', '6 What would change the view'], ['p-research', '7 Research record'], ['p-decision', '8 Decision']].map(([id, t]) => `<a href="#${id}" data-jump="${id}">${esc(t)}</a>`).join('')}</div></div>
      <div class="box"><h4>Pipeline</h4>${prev || next ? '<p class="plain keys-hint" style="margin:0 0 6px">Keys <kbd>[</kbd> and <kbd>]</kbd> move between papers.</p>' : ''}${prev ? `<p class="pn"><span class="kicker">← Previous · ${idx}</span><a href="#/paper/${encodeURIComponent(prev.id)}">${esc(prev.opportunity.title)}</a></p>` : ''}${next ? `<p class="pn"><span class="kicker">Next · ${idx + 2} →</span><a href="#/paper/${encodeURIComponent(next.id)}">${esc(next.opportunity.title)}</a></p>` : ''}${!prev && !next ? `<span class="muted">${idx >= 0 ? 'Only paper.' : x.place?.list === 'other' ? 'Outside the pipeline.' : 'Failed diligence: listed in section 2 of the pipeline.'}</span>` : ''}</div>
    </aside></div>`;
  wire(x);
}

/** The committee paper as an HTML string. pack: no controls, ids prefixed so several papers can share a page. */
export function paperDoc(x, { pack = false, prefix = '' } = {}) {
  const R = state.results;
  const o = x.opportunity;
  const g = x.gate;
  const rank = rankOf(x.id);
  void o;
  const list = R.shortlist;
  const last = decisionFor(x.id);
  const fn = notes(prefix);
  const id = (k) => (pack ? `@${k}` : k);
  const risks = risksOf(x);
  const reps = repsHtml(x, fn);
  const head = `
    <div class="doc-kicker"><span>Committee paper${rank ? ` · ${rank} of ${list.length} in the pipeline` : x.place?.list === 'other' ? ' · outside the pipeline' : ' · failed diligence'}</span><span>Prepared ${esc(dateOnly(new Date().toISOString()))} · data as of ${esc(dateOnly(R.data_as_of))}</span></div>
    <${pack ? 'h2' : 'h1'} class="doc-title" tabindex="-1">${esc(o.title)}</${pack ? 'h2' : 'h1'}>
    <div class="doc-meta"><span>${esc(o.who?.org?.name || o.who?.name || 'Applicant not named')}${o.who?.org ? '' : o.who?.kind && o.who.kind !== 'unknown' ? ` (${esc(o.who.kind)})` : ''}</span><span>Listed on ${o.private ? privMark() : link(o.source_url, o.source_label)}${(o.also_listed || []).map((a) => `, also ${link(a.url, a.source)}`).join('')}</span><span class="num">Ask ${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? ` to ${money(o.amount.ideal)}` : ''}</span>${o.closes_at ? `<span>Closes ${esc(dateOnly(o.closes_at))}</span>` : ''}</div>
    <div class="status-strip">
      <div><div class="k">Diligence</div><div class="v ${gateLabel(g).cls}">${gateLabel(g).text}</div><div class="s">${esc(checkSummary(g))}</div></div>
      <div><div class="k">Mandate fit</div><div class="v">${Math.round(x.fit.score * 100)}<span class="muted" style="font-weight:400;font-size:12px"> / 100</span></div><div class="s">Scored separately from diligence</div></div>
      <div><div class="k">Representations</div><div class="v">${verifiedCount(o)} verified</div><div class="s">against ${claimedCount(x)} claimed by the applicant${x.research?.claims?.claims?.length ? `, ${x.research.claims.claims.length} of them checked by tool research` : ''}</div></div>
      <div><div class="k">Decision</div><div class="v">${last ? `<span class="decided-tag ${esc(last.decision)}" style="font-size:13px">${esc(decisionName(last.decision))}</span>${last.amount ? ` ${money(last.amount)}` : ''}` : '<span class="muted" style="font-weight:500">Open</span>'}</div><div class="s">${last ? `Minuted ${esc(timeOnly(last.at))}` : 'Not yet decided'}</div></div>
    </div>
    ${x.fallback ? '<div class="banner fail"><b>Possibly low quality, but the only close match.</b> This opportunity failed diligence; it is shown because nothing that fits the mandate passed.</div>' : ''}`;
  const body = `
    ${sec('1', id('p-summary'), 'Summary', 'What is proposed, in the applicant\'s words', `<div class="doc-body"><p>${hasText(o.what) ? `${esc(unmd(o.what))} ${claimedMark()}` : '<span class="empty-line">The listing gives no summary.</span>'}</p></div>
      <p class="small">The tool does not recommend. It reports: this opportunity ${g.passed ? 'passes' : '<b>fails</b>'} diligence and ${x.fallback ? `is shown as ${rank} of ${list.length} closest fits only because nothing that fits the mandate passed diligence` : rank ? `ranks ${rank} of ${list.length} on fit to the mandate among those that pass` : x.place?.list === 'other' ? `is not in the pipeline: its fit to the mandate is ${Math.round(x.fit.score * 100)}${list.length ? `, against ${Math.round(list.at(-1).fit.score * 100)} for the last opportunity in the pipeline` : ''}. It was opened by hand, so any decision on it is minuted as outside the shortlist` : 'is shown only because it is close to the mandate'}. The decision is the committee's.</p>
      ${preCommitLine(x)}
      ${(o.platform_tags || []).length ? `<p class="plain">Platform tags: ${o.platform_tags.map(esc).join(', ')}</p>` : ''}`)}
    ${sec('2', id('p-diligence'), 'Due diligence', 'The quality gate: pass or fail, check by check', `<ul class="checklist">${g.checks.map((c) => { const st = checkState(c, g); return `<li>${CHECK_MARK[st] || ''}<div><span class="lab">${esc(c.id === 'track' ? 'Track record' : c.label)}.</span>${st === 'waived' ? '<span class="waived-tag">waived: small ask</span>' : ''} <span class="why">${esc(reasonText(c))}</span></div></li>`; }).join('')}</ul>
      <p class="plain" style="margin-top:8px">An opportunity passes only if no applicable check fails. A good idea from a team that cannot use the money well is not fundable, so diligence is a gate, not a weight. <a href="#/pipeline/policy">The diligence policy</a> sets out every rule and threshold.</p>
      ${(() => {
        const rel = x.reliability || [];
        if (!rel.length) return '';
        const lab = (r) => (r.status === 'complete' ? r.label : r.status === 'little_public_record' ? 'little public record' : r.label);
        // When the service is not connected every body reads the same: say it once and name the bodies.
        if (rel.every((r) => r.status !== 'complete' && lab(r) === lab(rel[0]))) return `<p class="small">External reliability: ${esc(lab(rel[0]))} for ${rel.map((r) => `${esc(r.name)} (${esc(r.role)})`).join(', ')}.</p>`;
        return `<p class="small">External reliability: ${rel.map((r) => `${esc(r.name)} (${esc(r.role)}): ${esc(lab(r))}`).join('; ')}</p>`;
      })()}`)}
    ${sec('3', id('p-alignment'), 'Fit to the mandate', 'From the funder\'s words to this opportunity', alignmentHtml(x) + briefScenarios(x))}
    ${sec('4', id('p-reps'), 'Representations', 'What is claimed, against what is verified or supported', `${reps}<p class="brief-note">One-page summary: a sample of the representations and the main risks. The full list, what would change the view, the research record and the numbered sources are in the full paper.</p>`)}
    ${risks.length ? `<div class="brief-only small brief-risks" style="margin-top:8px"><b>Main risks.</b> ${risks.slice(0, 2).map((r) => r.replace(/<\/?b>/g, '')).join(' ')}${risks.length > 2 ? ` (${risks.length - 2} more in the full paper.)` : ''}</div>` : ''}
    ${sec('5', id('p-risks'), 'Risks', 'Drawn from diligence and the research record', risks.length ? `<ul class="risk-list">${risks.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p class="empty-line">No risk flags from diligence or research.</p>')}
    ${sec('6', id('p-change'), 'What would change the view', 'Scenario results and the funder\'s own tests', changeHtml(x))}
    ${sec('7', id('p-research'), 'Research record', 'Tool research: evidence found, never called verified', researchHtml(x, pack))}
    ${sec('8', id('p-decision'), 'Decision', 'Minuted with the evidence as it stands', `${decisionHtml(x, pack)}<div class="signoff ${pack ? '' : 'print-only'}"><div>Committee chair</div><div>Date</div></div>`)}
    <section class="doc-sec sec-p-notes"${pack ? '' : ' id="p-notes"'}><h3${pack ? '' : ' aria-level="2"'}><span class="no">§</span>Notes and sources</h3>${fn.html() || '<p class="empty-line">No sources.</p>'}
      <p class="plain" style="margin-top:8px">This listing was first fetched ${esc(dateTime(o.fetched_at))} from ${o.source_url ? link(o.source_url, o.source_label) : esc(o.source_label)}; the data set it belongs to (every open listing) was last refreshed ${esc(dateTime(state.results?.data_as_of))}, the “data as of” date at the head of this paper.</p></section>`;
  return head + body;
}

let spy = null;
let keyHandler = null;
function wire(x) {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  const list = state.results.shortlist, idx = list.findIndex((y) => y.id === x.id);
  keyHandler = (e) => {
    // Only on this paper, and only for a paper in the pipeline (a paper outside it has no neighbours).
    if (idx < 0 || location.hash !== `#/paper/${encodeURIComponent(x.id)}` || e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    const to = e.key === ']' ? list[idx + 1] : e.key === '[' ? list[idx - 1] : null;
    if (to) { e.preventDefault(); location.hash = `#/paper/${encodeURIComponent(to.id)}`; }
  };
  document.addEventListener('keydown', keyHandler);
  // Contents follow the reader: the section in view is marked in the side panel.
  spy?.disconnect();
  if ('IntersectionObserver' in window) {
    spy = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) $$('[data-jump]', el).forEach((a) => a.classList.toggle('here', a.dataset.jump === e.target.id));
    }, { rootMargin: '-15% 0px -70% 0px' });
    $$('.paper .doc-sec[id]', el).forEach((sct) => spy.observe(sct));
  }
  $('#cmp-add')?.addEventListener('click', () => {
    if (picked.has(x.id)) picked.delete(x.id);
    else { if (picked.size >= 4) { toast('A comparison holds at most four.'); return; } picked.add(x.id); }
    paint();
    $('#cmp-add')?.focus({ preventScroll: true });
  });
  $('#print-paper').addEventListener('click', () => window.print());
  // The one-page summary prints the same paper with the long parts left out (print.css, body.print-brief).
  $('#print-brief').addEventListener('click', () => {
    document.body.classList.add('print-brief');
    const off = () => { document.body.classList.remove('print-brief'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
    setTimeout(off, 1000);
  });
  $$('[data-jump]', el).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(a.dataset.jump); }));
  $$('.fn', el).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(a.getAttribute('href').slice(1)); }));
  $$('[data-decide]', el).forEach((b) => b.addEventListener('click', async () => {
    const amount = parseAmount($('#dec-amount').value);
    const note = $('#dec-note').value.trim();
    const which = b.dataset.decide;
    // A pass by the small-ask waiver verified nothing about the team. Funding above the waiver ceiling needs a
    // deliberate second step, and the minutes record that diligence tested a smaller ask.
    const limit = state.config?.gate?.small_ask_without_record_usd;
    const waived = x.gate.checks.some((c) => checkState(c, x.gate) === 'waived');
    if (which === 'fund' && waived && limit && amount > limit && !b.dataset.confirmed) {
      const box = $('#dec-confirm-box');
      box.innerHTML = `<div class="banner" role="alert" style="margin:10px 0 0"><b>Above the waiver ceiling.</b> This opportunity passed diligence only because its minimum ask is ${money(x.opportunity.amount?.min)}, under the ${money(limit)} small-ask waiver; nothing about the team has been verified. You are minuting ${money(amount)}.
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sm" type="button" id="dec-confirm">Minute ${money(amount)} anyway</button><button class="btn sm" type="button" id="dec-limit">Fund ${money(limit)} instead</button></div></div>`;
      $('#dec-confirm').addEventListener('click', () => { b.dataset.confirmed = '1'; box.innerHTML = ''; b.click(); });
      $('#dec-limit').addEventListener('click', () => { $('#dec-amount').value = String(limit); box.innerHTML = ''; b.click(); });
      $('#dec-confirm').focus();
      return;
    }
    delete b.dataset.confirmed;
    b.disabled = true;
    try { await decide(x.id, which, amount, note); toast(`Minuted: ${decisionName(which)}${amount ? ` ${money(amount)}` : ''}.`); $(`[data-decide="${which}"]`)?.focus({ preventScroll: true }); }
    catch (e) { toast(errText(e)); b.disabled = false; }
  }));
  $('#run-research')?.addEventListener('click', () => startResearch(x.id));
}

async function startResearch(id) {
  try {
    const r = await api(`/api/research/${encodeURIComponent(id)}`, { method: 'POST' });
    runs[id] = { started: Date.now(), state: r.state || 'queued' };
  } catch (e) { toast(e.message); return; }
  if (location.hash.startsWith('#/paper/')) paint();
  const tick = setInterval(() => {
    const e = $('#r-elapsed');
    if (e && runs[id]) { const s = Math.round((Date.now() - runs[id].started) / 1000); e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  }, 1000);
  const poll = setInterval(async () => {
    let r;
    try { r = await api(`/api/research/${encodeURIComponent(id)}`); } catch { return; }
    runs[id].state = r.state;
    if ($('#r-state')) $('#r-state').textContent = r.state;
    if (r.state === 'done' || r.state === 'error') {
      clearInterval(poll); clearInterval(tick);
      // Research feeds the gate (research-supported claims, contradicted claims) and the fit, so the whole ranking
      // is fetched again rather than patching the research record alone.
      if (r.state === 'done') {
        const wasExtra = !!state.extra[id];
        await loadResults();
        if (wasExtra) { delete state.extra[id]; await fetchItem(id).catch(() => {}); }
      }
      toast(r.state === 'done' ? 'Research finished; diligence, fit and the paper are updated.' : 'Research failed. The previous record is kept.');
      emit('research');
    }
  }, 4000);
}

// A verified grant whose record names this same project (by title): money already received for this work, not a
// separate track record.
function sameProject(v, o) {
  const n = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const title = n(o.title);
  return title.length > 12 && v.kind !== 'origin' && n(v.text).includes(title);
}

// A theory-of-change reading points at a step of some threat model; say so when that model is not in the mandate.
function outsideMandate(m) {
  const tid = m.template;
  if (!tid) return false;
  const ft = state.session?.funder?.templates?.find((t) => t.id === tid);
  return !ft || ft.status === 'rejected';
}
