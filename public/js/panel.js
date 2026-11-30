// The right-hand panel: the ranked shortlist (synchronised with the canvas both ways) or a sheet for whatever is
// selected on the map. Gate always comes before fit; every claim carries a status and a source.
// Show, not tell: marks and numbers on the page, the long explanation one hover (title) or tap (<details>) away.
import { $, $$, esc, link, money, pct, when, clock, api, toast, tmColour, KIND_LABEL, STANCE_LABEL, DISPUTED, VERDICT } from './util.js';
import { optionSummary } from './layout.js';

let A = {};
export function initPanel(actions) { A = actions; }

const day = (iso) => (iso ? when(iso, { day: 'numeric', month: 'short' }) : '');
const LOCK = '<svg class="lock" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const START = (what) => `<span class="badge quiet start" title="${esc(`${what} written by the tool: a starting point for your judgement, not a recommendation to fund.`)}">Starting point</span>`;

const panel = () => $('#panel');
export function openPanel(html, { label, back = false } = {}) {
  const p = panel();
  p.dataset.open = 'true';
  p.setAttribute('aria-label', label || 'Details');
  p.innerHTML = `<div class="pn-bar">${back ? '<button type="button" class="ghost sm" id="pn-back">← Shortlist</button>' : '<span></span>'}<button type="button" class="icon-btn" id="pn-close" aria-label="Close panel" title="Close (Esc)"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8"/></svg></button></div><div class="pn-scroll" id="pn-scroll">${html}</div>`;
  $('#pn-close').addEventListener('click', () => A.closePanel());
  $('#pn-back')?.addEventListener('click', () => A.openShortlist());
  return p;
}
export function closePanelEl() { const p = panel(); p.dataset.open = 'false'; p.innerHTML = ''; }

// Evidence counts as three coloured cells: verified · supported by tool research · claimed by applicant.
function evMini(sm) {
  const t = `${sm.verified} verified · ${sm.supported} supported by tool research · ${sm.claimed} claimed by applicant`;
  return `<span class="ev-mini" title="${esc(t)}"><i class="v">${sm.verified}</i><i class="s">${sm.supported}</i><i class="c">${sm.claimed}</i><span class="sr">${esc(t)}</span></span>`;
}

// ------------------------------------------------------------------ shortlist
export function shortlistHtml(state) {
  const R = state.view;
  if (!R) return `<div class="sheet"><h2 class="sh-title">Shortlist</h2><p class="empty">${LOCK} Record your first read to open it.</p></div>`;
  let list = R.shortlist;
  const f = state.filter;
  if (f) list = list.filter((x) => f.ids.has(`o:${x.id}`));
  const row = (x, rank, failed = false) => {
    const o = x.opportunity;
    const sm = optionSummary(x);
    const d = state.decisions[x.id];
    return `<li><button type="button" class="sl-row${state.selected === `o:${x.id}` ? ' sel' : ''}${failed ? ' failed' : ''}" data-oid="${esc(x.id)}" aria-label="${esc(`${rank ? `${rank}. ` : ''}${o.title}. Gate ${x.gate.passed ? 'passed' : 'failed'}${gateBasis(x).includes('waived') ? ', track record waived for a small first ask' : gateBasis(x) ? ', track record from tool research only' : ''}${x.fallback ? '. Possibly low quality, but the only close match' : ''}. Fit ${pct(x.fit.score)}. ${sm.verified} verified, ${sm.supported} supported by tool research, ${sm.claimed} claimed by applicant.`)}">
      <span class="sl-rank">${rank || '·'}</span>
      <span class="sl-main"><span class="sl-title">${esc(o.title)}</span>
        <span class="sl-meta"><span class="gate-chip ${x.gate.passed ? 'pass' : 'fail'}" title="${x.gate.passed ? 'Passes the quality gate' : 'Fails the quality gate'}">gate</span>${gateBasis(x)}
        <span class="fit-mini" title="Fit ${pct(x.fit.score)}"><span class="fm-k">Fit</span><span class="fm-bar"><span style="width:${pct(Math.min(1, x.fit.score))}%;background:${tmColour(x.fit.paths[0]?.template)}"></span></span><span class="fm-n">${pct(x.fit.score)}</span></span>
        ${evMini(sm)}
        <span class="sl-ask" title="Ask">${esc(sm.ask)}</span>${o.private ? '<span class="badge priv">your data · local</span>' : ''}${x.fallback ? '<span class="badge fb" title="Possibly low quality, but the only close match">only close match</span>' : ''}${d ? `<span class="badge dec-${esc(d.decision)}">${esc(d.decision)}</span>` : ''}</span></span></button></li>`;
  };
  const c = R.counts;
  const step = (n, w, t) => `<span title="${esc(t)}"><b>${n}</b> ${w}</span>`;
  const failedList = f ? (R.gate_failed_close || []).filter((x) => f.ids.has(`o:${x.id}`)) : (R.gate_failed_close || []);
  return `<div class="sheet shortlist">
    <h2 class="sh-title">Shortlist${state.whatIf ? ' <span class="badge partly" title="Showing the what-if preview">what-if</span>' : ''}</h2>
    <p class="funnel" title="Ranked by the gate first, then by fit">${step(c.total, 'open', 'Open opportunities')}${step(c.close_matches, 'fit', 'Fit your threat models closely')}${step(c.passing_close, 'pass', 'Of those, pass the quality gate')}${step(R.shortlist.length, 'shown', 'The best fits among those that pass')}</p>
    ${R.fallback_used ? '<div class="banner warn" role="alert"><b>Possibly low quality, but the only close matches.</b> None passed the gate.</div>' : ''}
    ${f ? `<div class="filter-note">${f.plain ? '' : 'Linked to '}${esc(f.label)} <button type="button" class="linkish" id="sl-clear">Show all</button></div>` : ''}
    <ol class="sl">${list.map((x) => row(x, R.shortlist.indexOf(x) + 1)).join('') || '<li class="empty">None here: a gap on the map.</li>'}</ol>
    ${R.gate_failed_close?.length && !R.fallback_used ? `<details class="sl-failed"${f ? ' open' : ''}><summary><span class="gate-chip fail">gate</span> Failed (${R.gate_failed_close.length})</summary><ol class="sl">${failedList.map((x) => row(x, null, true)).join('')}</ol></details>` : ''}
  </div>`;
}
// A pass that rests on an exception or on tool research alone: a distinct mark and one word, the reason on hover.
function gateBasis(x) {
  if (!x.gate.passed) return '';
  const sig = x.gate.verified_signals || [];
  if (!sig.length && x.gate.little_public_record) return '<span class="badge partly basis w" title="Passes on an exception: track record waived for a small first ask (no verified record)">record waived</span>';
  if (sig.length && sig.every((v) => /tool research/i.test(v.kind || ''))) return '<span class="badge researched basis r" title="Track record from tool research only, not verified">tool research</span>';
  return '';
}
export function wireShortlist(state) {
  $$('.sl-row').forEach((b) => {
    b.addEventListener('click', () => A.openOption(b.dataset.oid, { fromList: true }));
    b.addEventListener('pointerenter', () => A.hover(`o:${b.dataset.oid}`));
    b.addEventListener('pointerleave', () => A.hover(null));
    b.addEventListener('focus', () => A.hover(`o:${b.dataset.oid}`));
    b.addEventListener('blur', () => A.hover(null));
  });
  $('#sl-clear')?.addEventListener('click', () => A.clearFilter());
}

// ------------------------------------------------------------------ option sheet
const CHECK_ICON = { pass: '✓', fail: '✗', unknown: '?', 'n/a': '–' };
const CHECK_SHORT = { ask: 'Ask', absorb: 'Ask size', track: 'Track record', reliability: 'Reliability', delivery: 'Past delivery', claims: 'No contradictions', review: 'Reviewers' };
export function optionHtml(state, x) {
  const o = x.opportunity;
  const g = x.gate, f = x.fit;
  const R = state.view;
  const rank = R.shortlist.indexOf(x) + 1;
  const d = state.decisions[x.id];
  const s = o.signals || {};
  const records = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])];
  const claims = (o.claims || []).filter((c) => c.text);
  const named = R.comparison?.named?.find((n) => n.id === x.id);
  const inFR = R.comparison?.agree?.some((a) => a.id === f.paths[0]?.intervention);
  const ask = `${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? `–${money(o.amount.ideal)}` : ''}`;
  const who = o.who?.org ? o.who.org.name : o.who?.name || 'unknown';

  // each gate check: a mark and one or two words; the full reason (and what was counted) on hover and under "Reasons"
  const checks = g.checks.map((c) => {
    // The engine passes the track-record check for small first asks with no verified record. Say so: it is waived, not verified.
    const sig = c.id === 'track' ? (g.verified_signals || []) : [];
    const researchOnly = sig.length && sig.every((v) => /tool research/i.test(v.kind || ''));
    const waived = c.id === 'track' && c.result === 'pass' && g.little_public_record && !sig.length;
    const cls = waived ? 'waived' : researchOnly && c.result === 'pass' ? 'researched' : c.result === 'n/a' ? 'na' : esc(c.result);
    const label = waived ? 'Track record: waived for a small first ask' : researchOnly ? 'Track record: supported by tool research, not verified' : c.label;
    const counted = sig.length ? `Counted: ${sig.map((v) => `${esc(/tool research/i.test(v.kind || '') ? 'claim supported by tool research' : `${v.kind} (verified platform record)`)} ${v.source_url ? link(v.source_url, 'source', 'src') : ''}`).join('; ')}.` : '';
    const reasonText = sig.length ? `Counted: ${sig.map((v) => (/tool research/i.test(v.kind || '') ? 'claim supported by tool research' : `${v.kind} (verified platform record)`)).join('; ')}.` : c.reason;
    const result = waived ? 'passed, waived' : c.result;
    return {
      chip: `<li class="ck ${cls}" title="${esc(`${label} (${result}). ${reasonText || ''}`)}"><span class="ck-i" aria-hidden="true">${waived ? '~' : researchOnly ? 'R' : CHECK_ICON[c.result] || '?'}</span><b>${esc(CHECK_SHORT[c.id] || c.label)}</b>${waived ? ' <span class="ck-w">waived</span>' : researchOnly && c.result === 'pass' ? ' <span class="ck-w">tool research</span>' : ''}<span class="sr"> ${esc(result)}</span></li>`,
      why: `<li><b>${esc(label)}</b> <span class="muted">(${esc(result)})</span><br>${counted || esc(c.reason)}${!sig.length && c.source_url ? ` ${link(c.source_url, 'source', 'src')}` : ''}</li>`,
    };
  });

  // fit paths: the step and the kind of work, coloured by threat model; the prose is under "Details"
  const ft = state.session.funder.templates;
  const m0 = state.session.matches?.find((mm) => mm.template === f.paths[0]?.template);
  const phrases = [...new Set((m0?.evidence || []).flatMap((e) => e.phrases))].slice(0, 2);
  const paths = f.paths.slice(0, 4);
  const pathDetail = (p) => {
    const stance = ft.find((t) => t.id === p.template)?.steps?.[p.step] || p.step_state;
    return `<li style="--tm:${tmColour(p.template)}"><b>${esc(p.step_label)}</b> in ${esc(p.template_name)} via ${esc(String(p.intervention_name).toLowerCase())}: fit ${pct(p.contrib)} on its own${stance && stance !== 'unanswered' ? `. You ${esc(STANCE_LABEL[stance] || stance)}` : ''}.${p.evidence?.length ? `<br><span class="muted">Words in the listing: ${esc(p.evidence.join(', '))}</span>` : ''}${p.structure ? `<br><span class="muted">Structured reading ${pct(p.structure.mean)}%:</span> <q>${esc(p.structure.span || '')}</q>` : ''}</li>`;
  };

  return `<article class="sheet opt-sheet" data-oid="${esc(x.id)}">
    <div class="sh-k">${rank ? `<span title="Rank on your shortlist">#${rank} of ${R.shortlist.length}</span>` : '<span>Outside shortlist</span>'} · ${o.private ? '<span class="badge priv">your data · local</span>' : esc(o.source_label)}</div>
    <h2 class="sh-title">${link(o.source_url, o.title)}</h2>
    <p class="sh-meta"><span data-content title="${o.who?.org ? 'Organisation' : 'Listed by'}">${esc(who)}</span> · <b class="ask-n">${ask}</b> <span class="badge quiet" title="${esc(`Ask from the platform listing (${o.amount?.status || 'status unknown'})`)}">platform ask</span>${o.closes_at ? ` · <span title="Closes">closes ${esc(day(o.closes_at))}</span>` : ''}${(o.also_listed || []).map((a) => ` · ${link(a.url, a.source)}`).join('')}</p>
    ${x.fallback ? '<div class="banner warn" role="alert"><b>Possibly low quality, but the only close match.</b> Failed the gate.</div>' : ''}
    ${named ? `<p class="fr-note" title="${esc(`You named this in your first read (matched on ${named.matched_on})`)}">${LOCK} named in your first read</p>` : inFR ? `<p class="fr-note" title="This kind of work was in your first read">${LOCK} in your first read</p>` : ''}
    <p class="what"><span class="badge claimed">claimed by applicant</span> ${esc(o.what)}</p>

    <section class="sec gate-sec"><h3 title="A gate, not a weight: a team that cannot use the money well is not fundable, however good the idea."><span class="sec-n">1</span> Quality gate <span class="gate-chip lg ${g.passed ? 'pass' : 'fail'}">${g.passed ? 'Passed' : 'Failed'}</span></h3>
      <ul class="checks ck-row">${checks.map((c) => c.chip).join('')}${g.little_public_record ? '<li class="ck-lpr"><span class="badge quiet" title="Little public record: the tool could not find much that is verified about this team">little public record</span></li>' : ''}</ul>
      <details class="more"><summary>Reasons</summary><ul class="ck-why">${checks.map((c) => c.why).join('')}</ul></details>
    </section>

    <section class="sec fit-sec"><h3 title="Computed by the tool from the listing's words and your positions. Its paths are lit on the map."><span class="sec-n">2</span> Fit <span class="fit-big">${pct(f.score)}</span></h3>
      ${paths.length ? `<ul class="paths">${paths.map((p) => `<li style="--tm:${tmColour(p.template)}" title="${esc(`${p.template_name}: ${p.step_label}, via ${p.intervention_name}`)}"><span class="p-line" aria-hidden="true"></span><div class="p-row"><span class="p-step">${esc(p.step_label)}</span><span class="p-via">→ ${esc(String(p.intervention_name).toLowerCase())}</span><span class="p-c" title="Fit from this path alone">${pct(p.contrib)}</span><span class="sr"> in ${esc(p.template_name)}</span></div></li>`).join('')}</ul>` : '<p class="empty">No step matched.</p>'}
      <details class="more"><summary>Details</summary>
        ${phrases.length ? `<p class="sm">Your words: ${phrases.map((ph) => `<q class="rl-words">${esc(ph)}</q>`).join(' ')}</p>` : ''}
        <ul class="ck-why">${paths.map(pathDetail).join('')}</ul>
        <p class="sm">Size: ${esc(f.size_reason)}</p>
      </details>
    </section>

    <section class="sec"><h3><span class="sec-n">3</span> Claims</h3>
      <h4 title="Platform records only">Verified records</h4>
      ${records.length ? `<ul class="claims">${records.map((v) => `<li><span class="badge ${v.status === 'verified' ? 'verified' : 'claimed'}">${esc(v.status)}</span> ${esc(v.text)}${v.verified_by ? ` <span class="muted">(${esc(v.verified_by)})</span>` : ''} ${v.source_url ? link(v.source_url, 'source', 'src') : ''}</li>`).join('')}</ul>` : '<p class="empty">None.</p>'}
      <h4>The applicant says</h4>
      <ul class="claims">${claims.map((c) => `<li><span class="badge claimed">claimed by applicant</span> <b>${esc(c.label)}:</b> ${esc(c.text)} ${c.source_url ? link(c.source_url, 'source', 'src') : ''}</li>`).join('') || '<li class="empty">Nothing beyond the title.</li>'}</ul>
      <p class="sec-note">${o.source_url ? link(o.source_url, o.source_label, 'src') : esc(o.source_label)} <span title="${esc(`Fetched ${when(o.fetched_at)}`)}">· ${esc(day(o.fetched_at))}</span></p>
    </section>

    <section class="sec" id="research-sec">${researchHtml(x, state)}</section>

    <section class="sec"><h3 title="${esc(`Run in the background on organisations and on bodies the application cites.${state.status?.reliability?.configured ? '' : ' The Reliability API is not connected on this server.'}`)}"><span class="sec-n">5</span> Reliability ${state.status?.reliability?.configured ? '' : '<span class="dot off" title="Reliability API not connected"></span>'}</h3>
      ${(x.reliability || []).length ? `<ul class="claims">${x.reliability.map((r) => `<li>${esc(r.name)} <span class="muted">(${esc(r.role)})</span> ${r.status === 'complete' ? `${esc(r.label)} ${r.report_url ? link(r.report_url, 'report', 'src') : ''}` : `<span class="badge quiet" title="${esc(r.label || '')}">${esc(String(r.status || 'not checked').replace(/_/g, ' '))}</span>`}</li>`).join('')}</ul>` : '<p><span class="badge quiet" title="No organisation or cited bodies to check">little public record</span></p>'}
    </section>

    ${x.failedListOnly ? '' : `<section class="sec decide-sec"><h3 title="Each decision goes into the decision log with what the tool showed at the time"><span class="sec-n">6</span> Decide</h3>
      ${d ? `<p class="decided">✓ <b>${esc(d.decision)}</b>${d.amount ? ` ${money(d.amount)}` : ''}${d.note ? ` · <q>${esc(d.note)}</q>` : ''} <span class="muted">${esc(clock(d.at))}</span></p>` : ''}
      <div class="decide">
        <label class="fld"><span>Amount</span><input class="amt" type="text" inputmode="numeric" placeholder="${esc(money(Math.min(o.amount?.ideal || o.amount?.min || 0, state.session?.funder?.money?.typical_grant?.best || Infinity)) || 'e.g. 40k')}" value="${d?.amount ? esc(money(d.amount)) : ''}"></label>
        <label class="fld grow"><span>Why</span><input class="note" type="text" placeholder="Optional, in your words"></label>
      </div>
      <div class="decide-btns" role="group" aria-label="Decide">${[['fund', 'Fund', 'Fund this option'], ['maybe', 'Maybe', 'Park as maybe'], ['pass', 'Pass', 'Pass on this option']].map(([v, l, t]) => `<button type="button" class="${v === 'fund' ? 'primary' : ''}" data-decide="${v}" aria-pressed="${d?.decision === v}" title="${t}">${l}</button>`).join('')}</div>
    </section>`}
  </article>`;
}

const RS_STEPS = ['Claims: look for public evidence', 'Past delivery: earlier projects and reports', 'Structured reading: theory of change to your steps', 'Review: budget and prior work'];
export function researchHtml(x, state = {}) {
  const R = x.research;
  const running = R && ['queued', 'running'].includes(R.state);
  const head = `<h3 title="&quot;Supported by tool research&quot; means the tool found public evidence. It is weaker than a platform record and never called verified: open the source."><span class="sec-n">4</span> Tool research ${R?.ran_at ? `<span class="muted sm" title="${esc(`Ran ${when(R.ran_at)} ${R.llm ? `with ${R.llm}` : 'without Claude'}`)}">${esc(day(R.ran_at))}</span>` : ''}</h3>`;
  if (running) {
    return `${head}<div class="research-wait" role="status" aria-live="polite"><div class="rw-route" aria-hidden="true">${RS_STEPS.map((t) => `<span title="${esc(t)}"></span>`).join('')}</div>
      <p class="rw-line"><b>Researching</b> <span class="muted">· a few minutes · keep working</span> <span class="muted" id="rw-elapsed"></span></p></div>`;
  }
  const btn = `<button type="button" class="ghost sm" id="run-research" data-id="${esc(x.id)}">${R?.ran_at ? 'Re-run' : 'Run research'}</button>`;
  if (!R?.ran_at) return `${head}<p>${btn}${R?.state && R.state !== 'not run' ? ` <span class="badge quiet">${esc(R.state)}</span>` : ''}</p>`;
  const t = R.claims?.tally || {};
  const claims = R.claims?.claims || [];
  const d = R.delivery, st = R.structure, rv = R.review;
  const shown = ['supported', 'partly supported', 'contradicted', 'not found', 'could not check'].filter((k) => t[k]);
  return `${head}
    ${shown.length ? `<div class="tally">${shown.map((k) => `<span class="badge ${VERDICT[k].cls}">${t[k]} ${esc(VERDICT[k].label)}</span>`).join('')}</div>` : ''}
    ${claims.length ? `<ul class="claims">${claims.map((c) => { const src = (c.evidence || []).find((e) => e.url); return `<li><span class="badge ${VERDICT[c.verdict]?.cls || 'quiet'}">${esc(VERDICT[c.verdict]?.label || c.verdict)}</span> <span class="badge claimed">claimed by applicant</span> <q>${esc(String(c.span).replace(/^\s*[-•*]\s+/, ''))}</q> ${src ? link(src.url, 'source', 'src') : ''}<details class="more in"><summary>Why</summary><span class="muted">${esc(c.reason)} (${esc(c.method)})</span>${c.evidence?.length ? `<ul class="ev-list">${c.evidence.map((e) => `<li>${esc(e.tool)}: ${esc(e.detail)} ${link(e.url, 'source', 'src')}</li>`).join('')}</ul>` : ''}</details></li>`; }).join('')}</ul>` : '<p class="empty">No checkable claims.</p>'}
    ${d ? `<h4 title="${esc(`${d.method || ''}${d.matched_by ? `; linked by ${d.matched_by}` : ''}`)}">Past delivery</h4><p><span class="badge quiet" title="${esc(d.summary)}">${esc(d.status || 'checked')}</span> ${d.profile_url ? link(d.profile_url, 'Manifund', 'src') : ''}</p>${(d.past || []).length ? `<details class="more"><summary>${d.past.length} earlier project${d.past.length === 1 ? '' : 's'}</summary><p class="sm muted">${esc(d.summary)}</p><ul class="claims">${d.past.map((p) => `<li>${link(p.url, p.title)} · ${esc(p.created)} · <b>${esc(p.label)}</b>${p.final_report ? `<br><span class="muted">Final report (${esc(p.final_report.date)}, self-reported): ${esc(p.final_report.excerpt)}</span>` : ''}${p.comparison ? `<br>Promises against report: <b>${esc(p.comparison.verdict)}</b>. ${esc(p.comparison.reason)}` : ''}</li>`).join('')}</ul></details>` : ''}` : ''}
    ${st?.steps?.length ? `<details class="more"><summary title="${esc(st.method)}">Theory of change (${st.steps.length})</summary><ol class="claims">${st.steps.map((s2) => `<li><q>${esc(String(s2.span).replace(/^\s*[-•*]\s+/, ''))}</q>${s2.maps_to.map((m) => `<br><span class="muted">→ ${esc(m.label)} (${esc(state.library?.templateById?.[m.template]?.name || m.template)}): ${pct(m.confidence)}%</span>`).join('')}</li>`).join('')}</ol></details>` : ''}
    ${rv ? `<h4 title="${esc(/no Claude/i.test(rv.method || '') ? 'Evidence only; no Claude reviewers in this run' : rv.method)}">Review</h4><ul class="claims"><li>Budget: ${esc(rv.budget?.note || 'n/a')}</li><li>Prior work: ${esc(rv.prior_art?.note || 'n/a')}${(rv.prior_art?.similar_listings || []).map((l) => `<br><span class="muted">Similar listing:</span> ${link(l.url, l.title)}`).join('')}${(rv.prior_art?.similar_papers || []).map((pp) => `<br><span class="muted">Similar paper:</span> ${link(pp.url, `${pp.title} (${pp.year})`)}`).join('')}</li><li>Plan specificity (by rule): ${esc(rv.specificity?.score)}/5; ${esc(rv.specificity?.milestones)} milestones, ${esc(rv.specificity?.numbers)} quantities, ${rv.specificity?.success_criteria ? 'success criteria' : 'no success criteria'}</li>${rv.criteria ? Object.entries(rv.criteria).map(([k, v]) => `<li>${esc(k.replace(/_/g, ' '))}: median ${esc(v.median)}/5 (${esc(v.min)}–${esc(v.max)})</li>`).join('') : ''}</ul>` : ''}
    ${btn}`;
}

export function wireOption(state, x) {
  $$('[data-decide]').forEach((b) => b.addEventListener('click', async () => {
    const sheet = b.closest('.opt-sheet');
    const raw = $('.amt', sheet)?.value || '';
    const m = raw.match(/([\d.,]+)\s*(k|m)?/i);
    const amount = m ? parseFloat(m[1].replace(/,/g, '')) * (m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : 1) : null;
    await A.decide(x.id, b.dataset.decide, amount, $('.note', sheet)?.value || '');
  }));
  $('#run-research')?.addEventListener('click', () => A.runResearch(x.id));
}

// ------------------------------------------------------------------ step sheet
export function stepHtml(state, n) {
  const s = n.data;
  const lib = state.library;
  const t = lib.templateById[s.template] || state.view?.templates?.find((tt) => tt.id === s.template) || state.session.own_chain;
  const step = t?.steps?.find((x) => x.id === s.step);
  const crux = t?.cruxes?.find((c) => c.step === s.step);
  const src = crux && t.sources?.find((x) => x.url === crux.standard_source);
  const words = state.session.statements.filter((x) => x.ref?.template === s.template && x.ref?.step === s.step);
  const inf = state.session.inferences.filter((i) => i.template === s.template && i.step === s.step);
  const key = `${s.template}:${s.step}`;
  const flipped = state.flips.includes(key);
  const scen = state.results?.portfolio?.scenarios?.find((sc) => sc.label.includes(`"${s.text}"`));
  const canFlip = !!state.results && s.state && s.state !== 'unanswered';
  const desc = step?.description || s.description || '';
  return `<article class="sheet step-sheet" style="--tm:${tmColour(s.template)}">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(s.template)}" aria-hidden="true"></span>${esc(t?.name || s.template)}</div>
    ${s.template === 'own-chain' ? `<blockquote class="said big" title="A step in your own chain, in your own words">${esc(s.description || s.text)}</blockquote>` : `<h2 class="sh-title">${esc(s.text)}</h2>
    ${desc ? `<details class="more"><summary>About this step</summary><p class="sh-sub">${esc(desc)}</p></details>` : ''}`}
    <section class="sec"><h3>You</h3>
      ${words.length ? words.map((w) => `<blockquote class="said"><span class="said-k">${esc(KIND_LABEL[w.kind] || w.kind)} · ${esc(clock(w.at))}</span>${esc(w.text)}</blockquote>`).join('') : '<p class="empty">Not asked.</p>'}
      ${inf.length ? `<div class="infer-k">Tool inference</div><ul class="sum-inf">${inf.map((i) => `<li${i.method ? ` title="${esc(`Method: ${i.method}`)}"` : ''}>${esc(i.text)}</li>`).join('')}</ul>` : ''}
    </section>
    ${canFlip ? `<section class="sec whatif-sec"><h3>If you are wrong${flipped ? ' <span class="badge partly">previewing</span>' : ''}</h3>
      ${scen ? `<p class="hold" title="${esc(`Portfolio stress test: proposed grants that still hold if you are wrong about this step${scen.drops.length ? `. Weaker: ${scen.drops.slice(0, 3).map((d) => d.title).join('; ')}` : ''}`)}"><b>${scen.holds}/${scen.of}</b> grants hold <span class="hold-bar" aria-hidden="true"><i style="width:${pct(scen.holds / Math.max(1, scen.of))}%"></i></span></p>` : ''}
      <button type="button" class="${flipped ? 'ghost' : 'primary'}" id="flip-btn" data-key="${esc(key)}" title="${esc(flipped ? 'Your recorded answer is unchanged' : `Preview the map as if you ${DISPUTED.has(s.state) ? 'agreed with' : 'differed from'} the standard view here. Nothing is saved.`)}">${flipped ? 'Back to your view' : 'Flip and preview'}</button></section>` : ''}
    ${crux ? `<section class="sec"><h3>Crux</h3><p class="fc-ask">${esc(crux.question)}</p>
      <div class="fork-card mini"><div class="fc-route std"><details class="more fc-d"><summary class="fc-k"><span class="fc-line" aria-hidden="true"></span>Standard view</summary><p class="fc-text">${esc(crux.standard_view)}</p></details><p class="fc-src">Argued by ${src ? link(src.url, `${src.author ? `${src.author}, ` : ''}${src.title}`) : link(crux.standard_source, 'the cited source')}</p></div></div>
      ${(crux.common_departures || []).length ? `<details class="more"><summary>Other views (${crux.common_departures.length})</summary><ul class="claims">${crux.common_departures.map((d) => `<li>${esc(d.view)}${d.source ? ` ${link(d.source, 'source', 'src')}` : ''}${d.implication ? `<br><span class="muted">${esc(d.implication)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}</section>` : ''}
    ${step?.interventions?.length ? `<section class="sec"><h3 title="Kinds of work that address this step">Work on it</h3><p class="chips">${step.interventions.map((iv) => `<span class="chip">${esc(lib.interventionById?.[iv]?.name || iv)}</span>`).join('')}</p></section>` : ''}
  </article>`;
}

// ------------------------------------------------------------------ threat-model sheet
export function templateHtml(state, n) {
  const t0 = n.data;
  const t = state.library.templateById[t0.template] || state.session.own_chain || {};
  const m = state.session.matches?.find((x) => x.template === t0.template);
  const words = (m?.evidence || []).map((e) => ({ st: state.session.statements.find((s) => s.id === e.statement_id), phrases: e.phrases })).filter((x) => x.st);
  const status = { candidate: 'tool inference', confirmed: 'you: fits', partly: 'you: partly fits', rejected: 'you: does not fit', inferred_unconfirmed: 'tool inference' }[t0.status] || t0.status;
  return `<article class="sheet tm-sheet">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(t0.template)}" aria-hidden="true"></span>Threat model · ${esc(status)}</div>
    <h2 class="sh-title">${esc(t0.text)}</h2>
    <p class="sh-sub">${esc(t.one_line || t0.one_line || '')}</p>
    ${words.length ? `<section class="sec"><h3>Your words <span class="infer-k inline" title="The tool matched these words to this threat model">Tool inference${m?.score != null ? ` · ${pct(m.score)}%` : ''}</span></h3>${words.map((w) => `<blockquote class="said">${markPhrases(w.st.text, w.phrases)}</blockquote>`).join('')}</section>` : ''}
    ${t.summary ? `<details class="more sec-d"><summary>Standard argument</summary><p>${esc(t.summary)}</p></details>` : ''}
    ${t.steps?.length ? `<section class="sec"><h3>Steps</h3><ol class="stations" style="--tm:${tmColour(t0.template)}">${t.steps.map((s) => `<li${s.description ? ` title="${esc(s.description)}"` : ''}><b>${esc(s.label)}</b></li>`).join('')}</ol></section>` : ''}
    ${t.sources?.length ? `<section class="sec"><h3 title="Including critiques">Sources</h3><ul class="claims">${t.sources.map((s) => `<li>${link(s.url, s.title)} <span class="muted">${esc([s.author, s.publisher, s.year].filter(Boolean).join(', '))}${s.role ? ` · ${esc(s.role)}` : ''}</span></li>`).join('')}</ul></section>` : ''}
  </article>`;
}
function markPhrases(text, phrases) {
  // find ranges in the raw text, then escape each piece, so marks never split an entity or a tag
  const raw = String(text ?? '');
  const low = raw.toLowerCase();
  const ranges = [];
  for (const p of [...(phrases || [])].sort((a, b) => b.length - a.length)) {
    const n = String(p || '').toLowerCase();
    if (!n) continue;
    const i = low.indexOf(n);
    if (i >= 0 && !ranges.some(([a, b]) => i < b && i + n.length > a)) ranges.push([i, i + n.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [a, b] of ranges) { out += `${esc(raw.slice(at, a))}<mark>${esc(raw.slice(a, b))}</mark>`; at = b; }
  return out + esc(raw.slice(at));
}

// ------------------------------------------------------------------ word sheet
export function wordHtml(state, n) {
  const st = n.st;
  const inf = state.session.inferences.filter((i) => (i.basis || []).includes(st.id));
  return `<article class="sheet word-sheet">
    <div class="sh-k">Your words · ${esc(KIND_LABEL[st.kind] || st.kind)} · ${esc(when(st.at))}</div>
    <blockquote class="said big" title="Stored verbatim, exactly as you wrote it">${esc(st.text)}</blockquote>
    <section class="sec"><h3>Read as <span class="infer-k inline">Tool inference</span></h3>
      ${inf.length ? `<ul class="sum-inf">${inf.map((i) => `<li>${esc(i.text)}${i.phrases?.length ? `<br><span class="muted">on ${i.phrases.map((p) => `<q>${esc(p)}</q>`).join(' ')}</span>` : ''}</li>`).join('')}</ul>` : '<p class="empty">Nothing inferred.</p>'}
    </section>
  </article>`;
}

// ------------------------------------------------------------------ gap sheet
export function gapHtml(state, n) {
  const g = n.g;
  const talent = g.private_talent;
  return `<article class="sheet gap-sheet">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(g.template)}" aria-hidden="true"></span><span title="${esc(`${g.template_name} · ${g.step_label}`)}">Gap</span> ${START('A plan')}</div>
    <h2 class="sh-title">${esc(g.title)}</h2>
    <p class="what">${esc(g.what)}</p>
    ${g.why_gap ? `<details class="more"><summary>Why a gap</summary><p class="muted">${esc(g.why_gap)}</p></details>` : ''}
    <section class="sec"><h3>Evidence ${g.literature ? `<span class="badge ${g.gap_level === 'likely gap' ? 'researched' : g.gap_level === 'active elsewhere' ? 'claimed' : 'quiet'}" title="${esc(g.evidence_note || '')}">${esc(g.gap_level)}</span>` : ''}</h3>${g.literature ? `${g.literature.top_papers.map((pp) => `<p class="sm" title="Paper matching the search: check relevance"><span class="badge quiet">paper</span> ${link(pp.url, `${pp.title} (${pp.year})`)}</p>`).join('')}` : `<p class="muted sm">${esc(g.evidence_note || 'No literature check.')}</p>`}</section>
    <section class="sec"><h3>First steps</h3><ol class="claims">${g.first_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="kv"><span>Cost</span> ${esc(g.cost)}</p><p class="kv"><span>Who</span> ${esc(g.profile)}</p></section>
    <section class="sec"><h3 title="From public, professional sources, for you to check. No contact details.">People to consider</h3>
      ${g.people.length ? `<ul class="claims">${g.people.map((p) => `<li><b>${esc(p.name)}</b> <span class="badge quiet" title="A suggestion for you to check, from public professional sources">suggestion</span> ${link(p.source_url, 'source', 'src')}${p.basis ? `<details class="more in"><summary>Why</summary><span class="muted">${esc(p.basis)}</span></details>` : ''}</li>`).join('')}</ul>` : '<p class="empty">None in public sources.</p>'}
      <div class="privslot"><b>Your talent pool</b> <span class="badge priv">your data · local</span><br>${talent?.connected ? (talent.matches.length ? talent.matches.map((m) => `${esc(m.name)}${m.role ? ` (${esc(m.role)})` : ''} <span class="muted">matched on ${esc(m.evidence.join(', '))}</span>`).join('; ') : 'No matches.') : '<button type="button" class="linkish" id="go-data">Add your talent list</button>'}</div></section>
    <section class="sec"><h3>Request for proposals</h3><button type="button" class="ghost" id="rfp-btn" data-template="${esc(g.template)}" data-step="${esc(g.step)}">Draft</button><div id="rfp-out"></div></section>
  </article>`;
}
export function wireGap(state) {
  $('#go-data')?.addEventListener('click', () => A.openRail('data'));
  $('#rfp-btn')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'Drafting…';
    try {
      const r = await api(`/api/sessions/${state.session.id}/rfp`, { method: 'POST', body: { template: b.dataset.template, step: b.dataset.step } });
      $('#rfp-out').innerHTML = `<div class="rfp"><h4>${esc(r.title)} ${START('A draft')}</h4><pre>${esc(r.body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</pre><p class="sec-note">${esc(/no Claude/i.test(r.method || '') ? 'By rule; no Claude.' : r.method)}</p></div>`;
    } catch (err) { toast(err.message, 'error'); }
    b.disabled = false; b.textContent = 'Draft again';
  });
}

// ------------------------------------------------------------------ first read sheet
export function firstReadHtml(state) {
  const c = state.view.comparison;
  const li = (arr, why) => (arr.length ? `<ul class="claims">${arr.map((x) => `<li${why && x.why ? ` title="${esc(x.why)}"` : ''}><b>${esc(x.name)}</b>${x.tool_options ? ` <span class="muted" title="Shortlisted options">· ${x.tool_options}</span>` : ''}</li>`).join('')}</ul>` : '<p class="empty">None.</p>');
  return `<article class="sheet fr-sheet">
    <div class="sh-k" title="Recorded before you saw any recommendation. It cannot be edited.">${LOCK} First read · ${esc(when(c.first_read.at))}</div>
    <blockquote class="said big">${esc(c.first_read.text)}</blockquote>
    ${c.amount_note ? `<p class="sm">${esc(c.amount_note)}</p>` : ''}
    <section class="sec"><h3 title="Kinds of work in both your first read and the shortlist">Both</h3>${li(c.agree)}</section>
    <section class="sec"><h3 title="The tool shortlists these; you did not mention them. Each addresses a step in your threat models.">Tool adds</h3>${li(c.tool_only, false)}</section>
    <section class="sec"><h3 title="You mentioned these; the tool does not shortlist them">Only you</h3>${li(c.funder_only, true)}</section>
    <section class="sec"><h3>Named projects</h3>${c.named.length ? `<ul class="claims">${c.named.map((x) => `<li><b>${esc(x.title)}</b> <span class="muted">(matched on ${esc(x.matched_on)})</span><br>${esc(x.why)}</li>`).join('')}</ul>` : '<p class="empty">No open listing matched.</p>'}</section>
  </article>`;
}

// ------------------------------------------------------------------ portfolio sheet (money lens)
export function portfolioHtml(state) {
  const pf = state.view.portfolio;
  if (!pf || pf.status !== 'ok') return `<article class="sheet"><div class="sh-k">Money</div><p class="empty">${esc(pf?.note || 'No portfolio.')}</p></article>`;
  const decided = Object.values(state.decisions).filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);
  return `<article class="sheet pf-sheet">
    <div class="sh-k">Money ${START('Built only from options that pass the gate; a portfolio')}</div>
    <h2 class="sh-title">${money(pf.allocated)} <span class="muted">across</span> ${pf.items.length} <span class="muted">grants ·</span> ${money(pf.remaining)} <span class="muted">left</span></h2>
    <div class="meter" role="img" aria-label="${esc(`Allocated ${money(pf.allocated)} of ${money(pf.budget)}; you have recorded ${money(decided)} as fund`)}"><span class="m-a" style="width:${pct(pf.allocated / pf.budget)}%"></span><span class="m-d" style="width:${pct(Math.min(1, decided / pf.budget))}%"></span></div>
    <p class="sec-note"><span class="key a"></span>proposed <span class="key d"></span>funded ${money(decided)} <span class="pf-budget" title="${esc(`Budget (${pf.budget_source})`)}">of ${money(pf.budget)}</span></p>
    <section class="sec"><h3 title="Options that pass the gate but are not listed were left out by the allocation rule (spread across your steps, the chance others fund them, the budget), not by the gate. They are faded on the map in this lens.">Grants</h3><ol class="pf-items">${pf.items.map((it) => `<li><button type="button" class="linkish" data-oid="${esc(it.id)}" data-content>${esc(it.title)}</button><span class="pf-amt">${money(it.amount)}</span><br><span class="muted sm"><span title="Fit">fit ${pct(it.fit)}</span> · <span title="${esc(`Chance others fund it: ${it.others_likely.level}${it.others_likely.reasons.length ? ` (${it.others_likely.reasons.join('; ')})` : ''}`)}">others ${esc(it.others_likely.level)}</span></span>${it.co_funding_needed ? ' <span class="badge claimed">co-funding needed</span>' : ''}${(() => { const x = state.view.shortlist.find((y) => y.id === it.id); return x && x.gate.little_public_record && !(x.gate.verified_signals || []).length ? ' <span class="badge partly basis w" title="Passes on an exception: track record waived for a small first ask">waived</span>' : ''; })()}</li>`).join('')}</ol></section>
    <section class="sec"><h3 title="Each line re-scores these grants with one of your positions flipped. Preview any of them on the map.">If you are wrong <span class="muted sm">grants that hold</span></h3>
      <ul class="scen">${pf.scenarios.slice(0, 10).map((sc) => { const key = scenarioKey(state, sc.label); const lab = scenarioLabel(sc.label); return `<li title="${esc(sc.label)}"><span class="sc-l">${esc(lab)}</span><span class="sc-n"><b>${sc.holds}/${sc.of}</b><span class="hold-bar" aria-hidden="true"><i style="width:${pct(sc.holds / Math.max(1, sc.of))}%"></i></span></span>${key ? `<button type="button" class="ghost sm" data-flip="${esc(key)}">${state.flips.includes(key) ? 'Previewing' : 'Preview'}</button>` : '<span class="sc-b"></span>'}</li>`; }).join('') || '<li class="empty">No crux positions to test.</li>'}</ul></section>
    <section class="sec"><h3>Spread</h3><ul class="claims">${Object.entries(pf.spread).map(([k, v]) => `<li>${esc(k)}: ${money(v)}</li>`).join('')}</ul><details class="more"><summary>Method</summary><p class="sec-note">${esc(pf.method)}</p></details></section>
  </article>`;
}
// "If you are wrong about "X" (T)" -> "X"; "If T is not a real risk" -> "T: not a real risk"
function scenarioLabel(label) {
  const m = String(label).match(/^If you are wrong about "(.+)" \((.+)\):?$/);
  if (m) return m[1];
  const r = String(label).match(/^If (.+) is not a real risk:?$/);
  return r ? `${r[1]}: not real` : String(label).replace(/:$/, '');
}
export function evidenceHtml(state) {
  const V = state.view;
  const rows = V.shortlist.map((x, i) => ({ x, i, sm: optionSummary(x) }));
  const tot = rows.reduce((a, r) => ({ v: a.v + r.sm.verified, s: a.s + r.sm.supported, c: a.c + r.sm.claimed }), { v: 0, s: 0, c: 0 });
  const claimsOnly = rows.filter((r) => !r.sm.verified && !r.sm.supported).length;
  return `<article class="sheet ev-sheet">
    <div class="sh-k" title="Listings are self-reported: only platform records count as verified, and tool research is never called verified.">Evidence · ${V.shortlist.length} shortlisted</div>
    <p class="ev-tot"><span class="badge verified"><i class="sw v" aria-hidden="true"></i>${tot.v} verified</span><span class="badge researched"><i class="sw s" aria-hidden="true"></i>${tot.s} supported by tool research</span><span class="badge claimed"><i class="sw c" aria-hidden="true"></i>${tot.c} claimed by applicant</span></p>
    ${claimsOnly ? `<p class="sec-note" title="Options with no verified record and no claim supported by tool research">${claimsOnly} rest on claims alone</p>` : ''}
    <ol class="sl">${rows.map(({ x, i, sm }) => { const t = Math.max(1, sm.verified + sm.supported + sm.claimed); return `<li class="ev-row"><button type="button" class="linkish" data-oid="${esc(x.id)}" data-content>${i + 1}. ${esc(x.opportunity.title)}</button><span class="ev-n">${sm.verified} · ${sm.supported} · ${sm.claimed}${sm.contradicted ? ` · <span class="badge contra">${sm.contradicted} contradicted</span>` : ''}</span><span class="ev-bar" role="img" aria-label="${esc(`${sm.verified} verified, ${sm.supported} supported by tool research, ${sm.claimed} claimed by applicant`)}"><i class="v" style="width:${(100 * sm.verified) / t}%"></i><i class="s" style="width:${(100 * sm.supported) / t}%"></i><i class="c" style="width:${(100 * sm.claimed) / t}%"></i></span></li>`; }).join('')}</ol>
  </article>`;
}
export function gapsHtml(state) {
  const gaps = state.view.gaps || [];
  return `<article class="sheet gaps-sheet">
    <div class="sh-k" title="Steps where little or nothing open passes the gate. Each is marked on its station and as hatched ground among the options. People in each plan are suggestions from public sources for you to check.">Gaps ${gaps.length ? START('Each plan is') : ''}</div>
    <h2 class="sh-title">${gaps.length ? `${gaps.length} gap${gaps.length === 1 ? '' : 's'}` : 'No clear gaps'}</h2>
    <ol class="pf-items">${gaps.map((g, gi) => `<li style="--tm:${tmColour(g.template)}" title="${esc(`${g.template_name} · ${g.step_label}`)}"><button type="button" class="linkish" data-gap="g:${esc(g.template)}:${esc(g.step)}:${gi}">${esc(g.title)}</button><br><span class="muted sm"><span class="mk-sw" style="background:${tmColour(g.template)}" aria-hidden="true"></span>${g.gap_level ? `${esc(g.gap_level)} · ` : ''}<span title="Open options of this kind that pass the gate">${g.supply_passing || 0} pass</span></span></li>`).join('')}</ol>
  </article>`;
}
export function decisionsHtml(state) {
  const ds = Object.values(state.decisions);
  const pf = state.view.portfolio;
  const budget = pf?.budget || state.session.funder.money.total_budget || null;
  const sum = (k) => ds.filter((d) => d.decision === k).reduce((a, d) => a + (d.amount || 0), 0);
  const funded = sum('fund');
  const group = (k, title) => {
    const list = ds.filter((d) => d.decision === k);
    return `<section class="sec"><h3><span class="badge dec-${k}">${esc(title)}</span> <span class="muted sm">${list.length}</span></h3>
      ${list.length ? `<ol class="pf-items">${list.map((d) => `<li><button type="button" class="linkish" data-oid="${esc(d.opportunity_id)}" data-content>${esc(d.title)}</button>${d.amount ? `<span class="pf-amt">${money(d.amount)}</span>` : ''}<br><span class="muted sm">${d.tool_rank ? `<span title="Tool rank">#${esc(d.tool_rank)}</span>` : '<span title="Outside the shortlist">outside</span>'} · <span class="gate-chip ${d.gate_passed ? 'pass' : 'fail'}">gate</span> · ${esc(clock(d.at))}${d.note ? ` · <q>${esc(d.note)}</q>` : ''}</span></li>`).join('')}</ol>` : ''}</section>`;
  };
  return `<article class="sheet dec-sheet">
    <div class="sh-k" title="Each decision is in your decision log with what the tool showed when you chose">Decisions</div>
    <h2 class="sh-title">${ds.length ? `${ds.length} · ${money(funded)} <span class="muted">to fund</span>` : 'None yet'}</h2>
    ${ds.length ? '' : '<p class="sh-sub">Open an option and choose Fund, Maybe or Pass.</p>'}
    ${budget ? `<div class="meter" role="img" aria-label="${esc(`Recorded as fund ${money(funded)} of a budget of ${money(budget)}`)}"><span class="m-d" style="width:${pct(Math.min(1, funded / budget))}%"></span></div><p class="sec-note"><span class="key d"></span>${money(funded)} / ${money(budget)}</p>` : ''}
    ${group('fund', 'Fund')}${group('maybe', 'Maybe')}${group('pass', 'Pass')}
    <p class="rp-actions"><a class="btn ghost sm" href="/api/sessions/${esc(state.session.id)}/export" download="thesismap-${esc(state.session.id)}.json" title="This session's decision log as JSON">Export JSON</a></p>
  </article>`;
}
function scenarioKey(state, label) {
  const m = label.match(/^If you are wrong about "(.+)" \((.+)\):?$/);
  if (!m) return null;
  const t = (state.view.templates || []).find((x) => x.name === m[2]);
  const s = t?.steps?.find((x) => x.label === m[1]);
  return t && s ? `${t.id}:${s.id}` : null;
}
export function wirePortfolio() {
  $$('#panel [data-gap]').forEach((b) => b.addEventListener('click', () => A.node(b.dataset.gap)));
  $$('#panel .ev-row [data-oid]').forEach((b) => b.addEventListener('click', () => A.openOption(b.dataset.oid)));
  $$('.pf-items [data-oid]').forEach((b) => b.addEventListener('click', () => A.openOption(b.dataset.oid)));
  $$('[data-flip]').forEach((b) => b.addEventListener('click', () => A.toggleFlip(b.dataset.flip)));
}
