// The right-hand panel: the ranked shortlist (synchronised with the canvas both ways) or a sheet for whatever is
// selected on the map. Gate always comes before fit; every claim carries a status and a source.
import { $, $$, esc, link, money, pct, when, clock, api, toast, tmColour, KIND_LABEL, STANCE_LABEL, STANCE_SHORT, DISPUTED, VERDICT, nOf } from './util.js';
import { optionSummary } from './layout.js';

let A = {};
export function initPanel(actions) { A = actions; }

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

// ------------------------------------------------------------------ shortlist
export function shortlistHtml(state) {
  const R = state.view;
  if (!R) return `<div class="sheet"><h2 class="sh-title">Shortlist</h2><p class="empty">The shortlist opens once your first read is sealed. Until then, nothing the tool suggests is shown.</p></div>`;
  let list = R.shortlist;
  const f = state.filter;
  if (f) list = list.filter((x) => f.ids.has(`o:${x.id}`));
  const row = (x, rank, failed = false) => {
    const o = x.opportunity;
    const sm = optionSummary(x);
    const d = state.decisions[x.id];
    return `<li><button type="button" class="sl-row${state.selected === `o:${x.id}` ? ' sel' : ''}${failed ? ' failed' : ''}" data-oid="${esc(x.id)}" aria-label="${esc(`${rank ? `${rank}. ` : ''}${o.title}. Gate ${x.gate.passed ? 'passed' : 'failed'}. Fit ${pct(x.fit.score)}.`)}">
      <span class="sl-rank">${rank || '·'}</span>
      <span class="sl-main"><span class="sl-title">${esc(o.title)}</span>
        <span class="sl-meta"><span class="gate-chip ${x.gate.passed ? 'pass' : 'fail'}">${x.gate.passed ? 'Passes gate' : 'Fails gate'}</span>${gateBasis(x)}
        <span class="fit-mini" title="Fit ${pct(x.fit.score)}"><span class="fm-k">Fit</span><span class="fm-bar"><span style="width:${pct(Math.min(1, x.fit.score))}%;background:${tmColour(x.fit.paths[0]?.template)}"></span></span><span class="fm-n">${pct(x.fit.score)}</span></span>
        <span class="sl-ev">${sm.verified} verified · ${sm.supported} supported · ${sm.claimed} claimed</span>
        <span class="sl-ask">${esc(sm.ask)}</span>${o.private ? '<span class="badge priv">your data · local</span>' : ''}${x.fallback ? '<span class="badge fb">only close match</span>' : ''}${d ? `<span class="badge dec-${esc(d.decision)}">${esc(d.decision)}</span>` : ''}</span></span></button></li>`;
  };
  return `<div class="sheet shortlist">
    <div class="sh-k">Ranked shortlist</div>
    <h2 class="sh-title">${R.shortlist.length} shortlisted for you</h2>
    <p class="sh-sub">From ${R.counts.total} open opportunities: ${R.counts.close_matches} fit your threat models closely, ${R.counts.passing_close} of those pass the quality gate, and these are the ${R.shortlist.length} that fit best. Ranked by the gate first, then by fit.${state.whatIf ? ' <b>Showing the what-if preview.</b>' : ''}</p>
    ${R.fallback_used ? '<div class="banner warn" role="alert"><b>No option that fits passed the quality gate.</b> These are the closest fits, flagged: possibly low quality, but the only close matches. Read each gate result before relying on any of them.</div>' : ''}
    ${f ? `<div class="filter-note">${f.plain ? `Showing ${esc(f.label)}.` : `Showing options connected to ${esc(f.label)}.`} <button type="button" class="linkish" id="sl-clear">Show all</button></div>` : ''}
    <ol class="sl">${list.map((x) => row(x, R.shortlist.indexOf(x) + 1)).join('') || '<li class="empty">No shortlisted option connects to this. Look for empty ground on the map: it marks a gap.</li>'}</ol>
    ${R.gate_failed_close?.length && !R.fallback_used ? `<details class="sl-failed"${f ? ' open' : ''}><summary>Close fits that failed the quality gate (${R.gate_failed_close.length})</summary><ol class="sl">${(f ? R.gate_failed_close.filter((x) => f.ids.has(`o:${x.id}`)) : R.gate_failed_close).map((x) => row(x, null, true)).join('')}</ol></details>` : ''}
  </div>`;
}
function gateBasis(x) {
  if (!x.gate.passed) return '';
  const sig = x.gate.verified_signals || [];
  if (!sig.length && x.gate.little_public_record) return '<span class="badge partly">track record waived: small first ask</span>';
  if (sig.length && sig.every((v) => /tool research/i.test(v.kind || ''))) return '<span class="badge researched">track record from tool research</span>';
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
  return `<article class="sheet opt-sheet" data-oid="${esc(x.id)}">
    <div class="sh-k">${rank ? `Option ${rank} of ${R.shortlist.length}` : 'Close fit outside the shortlist'} · ${o.private ? '<span class="badge priv">your data · local</span>' : esc(o.source_label)}</div>
    <h2 class="sh-title">${link(o.source_url, o.title)}</h2>
    <p class="sh-sub">${o.who?.org ? `Organisation: ${esc(o.who.org.name)}` : `Listed by ${esc(o.who?.name || 'unknown')}`} · asks ${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? ` to ${money(o.amount.ideal)}` : ''} <span class="badge quiet" title="${esc(o.amount?.status || '')}">ask from the platform listing</span>${o.closes_at ? ` · closes ${esc(when(o.closes_at, { dateStyle: 'medium' }))}` : ''}${(o.also_listed || []).map((a) => ` · also on ${link(a.url, a.source)}`).join('')}</p>
    ${x.fallback ? '<div class="banner warn" role="alert"><b>Possibly low quality, but the only close match.</b> This option failed the quality gate; it is shown because nothing that fits passed.</div>' : ''}
    ${named ? `<p class="fr-note">You named this in your first read (${esc(named.matched_on)}).</p>` : inFR ? '<p class="fr-note">This kind of work was in your first read.</p>' : ''}
    ${routeLine(state, x)}
    <p class="what"><span class="badge claimed">claimed by applicant</span> ${esc(o.what)}</p>

    <section class="sec gate-sec"><h3><span class="sec-n">1</span> Quality gate <span class="gate-chip lg ${g.passed ? 'pass' : 'fail'}">${g.passed ? 'Passed' : 'Failed'}</span>${g.passed && gateBasis(x) ? `<span class="gate-basis">${gateBasis(x).includes('waived') ? 'one check waived' : 'on tool research'}</span>` : ''}</h3>
      <p class="sec-note">A gate, not a weight: a team that cannot use the money well is not fundable, however good the idea.</p>
      <ul class="checks">${g.checks.map((c) => {
        // The engine passes the track-record check for small first asks with no verified record. Say so: it is waived, not verified.
        const sig = c.id === 'track' ? (g.verified_signals || []) : [];
        const researchOnly = sig.length && sig.every((v) => /tool research/i.test(v.kind || ''));
        const waived = c.id === 'track' && c.result === 'pass' && g.little_public_record && !sig.length;
        const cls = waived ? 'waived' : researchOnly && c.result === 'pass' ? 'researched' : c.result === 'n/a' ? 'na' : esc(c.result);
        const label = waived ? 'Track record: waived for a small first ask' : researchOnly ? 'Track record: supported by tool research, not verified' : c.label;
        // list what the check counted, each with its kind and source, so tool research is never read as verification
        const reason = sig.length ? `Counted: ${sig.map((v) => `${esc(/tool research/i.test(v.kind || '') ? 'claim supported by tool research' : `${v.kind} (verified platform record)`)} ${v.source_url ? link(v.source_url, 'source', 'src') : ''}`).join('; ')}.` : esc(c.reason);
        return `<li class="ck ${cls}"><span class="ck-i" aria-hidden="true">${waived ? '~' : researchOnly ? 'R' : CHECK_ICON[c.result] || '?'}</span><span><b>${esc(label)}</b> <span class="sr">${waived ? 'passed, waived' : esc(c.result)}</span><br>${reason}</span></li>`;
      }).join('')}</ul>
      ${g.little_public_record ? '<p class="sec-note">Little public record: the tool could not find much that is verified about this team.</p>' : ''}
    </section>

    <section class="sec fit-sec"><h3><span class="sec-n">2</span> Fit to your threat models <span class="fit-big">${pct(f.score)}</span></h3>
      <p class="sec-note">Its paths are lit on the map. Fit is computed by the tool from the listing's words and your positions.</p>
      ${f.paths.length ? `<ul class="paths">${f.paths.slice(0, 4).map((p) => `<li style="--tm:${tmColour(p.template)}"><span class="p-line" aria-hidden="true"></span><div>Addresses <b>${esc(p.step_label)}</b> in ${esc(p.template_name)} via ${esc(String(p.intervention_name).toLowerCase())} <span class="p-c">this route alone gives fit ${pct(p.contrib)}</span>${p.step_state && p.step_state !== 'unanswered' ? `<br><span class="muted">You ${esc(STANCE_LABEL[p.step_state] || p.step_state)} on this step.</span>` : ''}${p.evidence?.length ? `<br><span class="muted">Words in the listing: ${esc(p.evidence.join(', '))}</span>` : ''}${p.structure ? `<br><span class="muted">Structured reading ${pct(p.structure.mean)}%:</span> <q>${esc(p.structure.span || '')}</q>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">No step in your threat models matched.</p>'}
      <p class="sec-note">Size: ${esc(f.size_reason)}</p>
    </section>

    <section class="sec"><h3><span class="sec-n">3</span> Claims and records</h3>
      <h4>Verified records <span class="muted">(platform records only)</span></h4>
      ${records.length ? `<ul class="claims">${records.map((v) => `<li><span class="badge ${v.status === 'verified' ? 'verified' : 'claimed'}">${esc(v.status)}</span> ${esc(v.text)}${v.verified_by ? ` <span class="muted">(${esc(v.verified_by)})</span>` : ''} ${v.source_url ? link(v.source_url, 'source', 'src') : ''}</li>`).join('')}</ul>` : '<p class="empty">None found.</p>'}
      <h4>What the applicant says</h4>
      <ul class="claims">${claims.map((c) => `<li><span class="badge claimed">claimed by applicant</span> <b>${esc(c.label)}:</b> ${esc(c.text)} ${c.source_url ? link(c.source_url, 'source', 'src') : ''}</li>`).join('') || '<li class="empty">Nothing beyond the title.</li>'}</ul>
      <p class="sec-note">Fetched ${esc(when(o.fetched_at))} from ${o.source_url ? link(o.source_url, o.source_label) : esc(o.source_label)}.</p>
    </section>

    <section class="sec" id="research-sec">${researchHtml(x, state)}</section>

    <section class="sec"><h3><span class="sec-n">5</span> Reliability</h3>
      ${(x.reliability || []).length ? `<ul class="claims">${x.reliability.map((r) => `<li>${esc(r.name)} <span class="muted">(${esc(r.role)})</span>: ${r.status === 'complete' ? `${esc(r.label)} ${r.report_url ? link(r.report_url, 'report', 'src') : ''}` : esc(r.status === 'little_public_record' ? 'little public record' : r.label)}</li>`).join('')}</ul>` : '<p class="empty">Little public record: no organisation or cited bodies to check.</p>'}
      <p class="sec-note">Run on organisations and on bodies the application cites, in the background${state.status?.reliability?.configured ? '' : '. The Reliability API is not connected on this server'}.</p>
    </section>

    ${x.failedListOnly ? '' : `<section class="sec decide-sec"><h3><span class="sec-n">6</span> Your decision</h3>
      ${d ? `<p class="decided">Recorded: <b>${esc(d.decision)}</b>${d.amount ? ` ${money(d.amount)}` : ''}${d.note ? ` · <q>${esc(d.note)}</q>` : ''} <span class="muted">${esc(clock(d.at))}</span></p>` : ''}
      <div class="decide">
        <label class="fld"><span>Amount</span><input class="amt" type="text" inputmode="numeric" placeholder="${esc(money(Math.min(o.amount?.ideal || o.amount?.min || 0, state.session?.funder?.money?.typical_grant?.best || Infinity)) || 'e.g. 40k')}" value="${d?.amount ? esc(money(d.amount)) : ''}"></label>
        <label class="fld grow"><span>Why (optional)</span><input class="note" type="text" placeholder="Your reason, in your words"></label>
      </div>
      <div class="decide-btns" role="group" aria-label="Decide">${[['fund', 'Fund'], ['maybe', 'Park as maybe'], ['pass', 'Pass']].map(([v, l]) => `<button type="button" class="${v === 'fund' ? 'primary' : ''}" data-decide="${v}" aria-pressed="${d?.decision === v}">${l}</button>`).join('')}</div>
      <p class="sec-note">Decisions go into the decision log with what the tool showed at the time.</p>
    </section>`}
  </article>`;
}

// The chain from the funder's own phrases to this option, as one line (the map shows the same as routes).
function routeLine(state, x) {
  const p = x.fit.paths[0];
  if (!p) return '';
  const m = state.session.matches?.find((mm) => mm.template === p.template);
  const phrases = [...new Set((m?.evidence || []).flatMap((e) => e.phrases))].slice(0, 2);
  const ft = state.session.funder.templates.find((t) => t.id === p.template);
  const stance = ft?.steps?.[p.step];
  return `<p class="route-line" style="--tm:${tmColour(p.template)}"><span class="rl-k">Your route here</span>
    ${phrases.length ? `${phrases.map((ph) => `<q class="rl-words">${esc(ph)}</q>`).join(' ')} → ` : ''}<b>${esc(p.template_name)}</b> → ${esc(p.step_label)}${stance && STANCE_SHORT[stance] ? ` <span class="muted">(${esc(STANCE_SHORT[stance].toLowerCase())})</span>` : ''} → via ${esc(String(p.intervention_name || '').toLowerCase())}${p.evidence?.length ? ` <span class="muted">(the listing says: ${esc(p.evidence.slice(0, 3).join(', '))})</span>` : ''}</p>`;
}

const RS_STEPS = ['Claims: extract checkable claims and look for public evidence', 'Past delivery: earlier funded projects and their reports', 'Structured reading: map the theory of change to your steps', 'Review evidence: budget against comparable grants, prior work'];
export function researchHtml(x, state = {}) {
  const R = x.research;
  const running = R && ['queued', 'running'].includes(R.state);
  const head = `<h3><span class="sec-n">4</span> Tool research ${R?.ran_at ? `<span class="muted sm">ran ${esc(when(R.ran_at))}${R.llm ? ` with ${esc(R.llm)}` : ' without Claude'}</span>` : ''}</h3>`;
  if (running) {
    return `${head}<div class="research-wait" role="status" aria-live="polite"><div class="rw-route" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <p><b>Researching in the background.</b> With Claude on this takes about two minutes; you can keep working on the map.</p>
      <ol class="rw-steps">${RS_STEPS.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="sec-note" id="rw-elapsed"></p></div>`;
  }
  const btn = `<button type="button" class="ghost sm" id="run-research" data-id="${esc(x.id)}">${R?.ran_at ? 'Re-run research' : 'Run research'}</button>`;
  if (!R?.ran_at) return `${head}<p class="empty">Not researched yet${R?.state && R.state !== 'not run' ? ` (${esc(R.state)})` : ''}.</p>${btn}`;
  const t = R.claims?.tally || {};
  const claims = R.claims?.claims || [];
  const d = R.delivery, st = R.structure, rv = R.review;
  return `${head}
    <p class="sec-note">"Supported by tool research" means the tool found public evidence. It is weaker than a platform record, and never called verified: open the source.</p>
    <div class="tally">${['supported', 'partly supported', 'contradicted', 'not found', 'could not check'].map((k) => `<span class="badge ${VERDICT[k].cls}">${t[k] || 0} ${esc(VERDICT[k].label)}</span>`).join('')}</div>
    ${claims.length ? `<ul class="claims">${claims.map((c) => `<li><span class="badge ${VERDICT[c.verdict]?.cls || 'quiet'}">${esc(VERDICT[c.verdict]?.label || c.verdict)}</span> <span class="badge claimed">claimed by applicant</span> <q>${esc(String(c.span).replace(/^\s*[-•*]\s+/, ""))}</q><br><span class="muted">${esc(c.reason)} (${esc(c.method)})</span>${c.evidence?.length ? `<ul class="ev-list">${c.evidence.map((e) => `<li>${esc(e.tool)}: ${esc(e.detail)} ${link(e.url, 'source', 'src')}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>` : '<p class="empty">No checkable claims found.</p>'}
    ${d ? `<h4>Past delivery <span class="muted">(${esc(d.method || '')}${d.matched_by ? `; linked by ${esc(d.matched_by)}` : ''})</span></h4><p>${esc(d.summary)} ${d.profile_url ? link(d.profile_url, 'Manifund profile', 'src') : ''}</p>${(d.past || []).length ? `<ul class="claims">${d.past.map((p) => `<li>${link(p.url, p.title)} · ${esc(p.created)} · <b>${esc(p.label)}</b>${p.final_report ? `<br><span class="muted">Final report (${esc(p.final_report.date)}, self-reported): ${esc(p.final_report.excerpt)}</span>` : ''}${p.comparison ? `<br>Promises against report: <b>${esc(p.comparison.verdict)}</b>. ${esc(p.comparison.reason)}` : ''}</li>`).join('')}</ul>` : ''}` : ''}
    ${st?.steps?.length ? `<h4>Theory of change, read into steps <span class="muted">(${esc(st.method)})</span></h4><ol class="claims">${st.steps.map((s2) => `<li><q>${esc(String(s2.span).replace(/^\s*[-•*]\s+/, ""))}</q>${s2.maps_to.map((m) => `<br><span class="muted">→ ${esc(m.label)} (${esc(state.library?.templateById?.[m.template]?.name || m.template)}): ${pct(m.confidence)}% match to this step</span>`).join('')}</li>`).join('')}</ol>` : ''}
    ${rv ? `<h4>Review evidence <span class="muted">(${esc(/no Claude/i.test(rv.method || '') ? 'evidence only; no Claude reviewers in this run' : rv.method)})</span></h4><ul class="claims"><li>Budget: ${esc(rv.budget?.note || 'n/a')}</li><li>Prior work: ${esc(rv.prior_art?.note || 'n/a')}${(rv.prior_art?.similar_listings || []).map((l) => `<br><span class="muted">Similar listing:</span> ${link(l.url, l.title)}`).join('')}${(rv.prior_art?.similar_papers || []).map((pp) => `<br><span class="muted">Similar paper:</span> ${link(pp.url, `${pp.title} (${pp.year})`)}`).join('')}</li><li>How specific the plan is (counted by rule): ${esc(rv.specificity?.score)} out of 5; ${esc(rv.specificity?.milestones)} milestones, ${esc(rv.specificity?.numbers)} quantities, ${rv.specificity?.success_criteria ? 'states success criteria' : 'no success criteria'}</li>${rv.criteria ? Object.entries(rv.criteria).map(([k, v]) => `<li>${esc(k.replace(/_/g, ' '))}: median ${esc(v.median)}/5 (range ${esc(v.min)} to ${esc(v.max)})</li>`).join('') : ''}</ul>` : ''}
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
  return `<article class="sheet step-sheet" style="--tm:${tmColour(s.template)}">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(s.template)}" aria-hidden="true"></span>Step in ${esc(t?.name || s.template)}</div>
    ${s.template === 'own-chain' ? `<blockquote class="said big">${esc(s.description || s.text)}</blockquote><p class="sec-note">A step in your own chain, in your own words.</p>` : `<h2 class="sh-title">${esc(s.text)}</h2>
    <p class="sh-sub">${esc(step?.description || s.description || '')}</p>`}
    <section class="sec"><h3>Your position</h3>
      ${words.length ? words.map((w) => `<blockquote class="said"><span class="said-k">${esc(KIND_LABEL[w.kind] || w.kind)} · ${esc(clock(w.at))}</span>${esc(w.text)}</blockquote>`).join('') : '<p class="empty">You were not asked about this step.</p>'}
      ${inf.length ? `<div class="infer-k">Tool inference</div><ul class="sum-inf">${inf.map((i) => `<li>${esc(i.text)}${i.method ? ` <span class="muted">(${esc(i.method)})</span>` : ''}</li>`).join('')}</ul>` : ''}
    </section>
    ${canFlip ? `<section class="sec whatif-sec"><h3>What if you are wrong?</h3>
      <p>${flipped ? 'The map is showing a preview with this position flipped. Options have been re-ranked by the engine; your recorded answer is unchanged.' : `Preview the map as if you ${DISPUTED.has(s.state) ? 'agreed with the standard view' : 'differed from the standard view'} here. The engine re-ranks every option; nothing is saved.`}</p>
      ${scen ? `<p class="sec-note">Portfolio stress test: <b>${scen.holds} of ${scen.of}</b> proposed grants still hold if you are wrong about this step${scen.drops.length ? `; weaker: ${scen.drops.slice(0, 3).map((d) => esc(d.title)).join('; ')}${scen.drops.length > 3 ? '…' : ''}` : ''}.</p>` : ''}
      <button type="button" class="${flipped ? 'ghost' : 'primary'}" id="flip-btn" data-key="${esc(key)}">${flipped ? 'Return to your view' : 'Flip this crux and re-flow the map'}</button></section>` : ''}
    ${crux ? `<section class="sec"><h3>The crux</h3><p class="fc-ask">${esc(crux.question)}</p>
      <div class="fork-card mini"><div class="fc-route std"><div class="fc-k"><span class="fc-line" aria-hidden="true"></span>The standard route</div><p class="fc-text">${esc(crux.standard_view)}</p><p class="fc-src">Argued by ${src ? link(src.url, `${src.author ? `${src.author}, ` : ''}${src.title}`) : link(crux.standard_source, 'the cited source')}</p></div></div>
      ${(crux.common_departures || []).length ? `<h4>Known departures</h4><ul class="claims">${crux.common_departures.map((d) => `<li>${esc(d.view)}${d.source ? ` ${link(d.source, 'source', 'src')}` : ''}${d.implication ? `<br><span class="muted">${esc(d.implication)}</span>` : ''}</li>`).join('')}</ul>` : ''}</section>` : ''}
    ${step?.interventions?.length ? `<section class="sec"><h3>Kinds of work that address it</h3><p>${step.interventions.map((iv) => esc(lib.interventionById?.[iv]?.name || iv)).join(' · ')}</p></section>` : ''}
  </article>`;
}

// ------------------------------------------------------------------ threat-model sheet
export function templateHtml(state, n) {
  const t0 = n.data;
  const t = state.library.templateById[t0.template] || state.session.own_chain || {};
  const m = state.session.matches?.find((x) => x.template === t0.template);
  const words = (m?.evidence || []).map((e) => ({ st: state.session.statements.find((s) => s.id === e.statement_id), phrases: e.phrases })).filter((x) => x.st);
  return `<article class="sheet tm-sheet">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(t0.template)}" aria-hidden="true"></span>Threat model · ${esc({ candidate: 'tool inference, not yet marked', confirmed: 'you said it fits', partly: 'you said it partly fits', rejected: 'you said it does not fit', inferred_unconfirmed: 'tool inference, unmarked' }[t0.status] || t0.status)}</div>
    <h2 class="sh-title">${esc(t0.text)}</h2>
    <p class="sh-sub">${esc(t.one_line || t0.one_line || '')}</p>
    ${words.length ? `<section class="sec"><h3>The words of yours it rests on <span class="infer-k inline">Tool inference${m?.score != null ? ` · match ${pct(m.score)}%` : ''}</span></h3>${words.map((w) => `<blockquote class="said">${markPhrases(w.st.text, w.phrases)}</blockquote>`).join('')}</section>` : ''}
    ${t.summary ? `<section class="sec"><h3>The standard argument</h3><p>${esc(t.summary)}</p></section>` : ''}
    ${t.steps?.length ? `<section class="sec"><h3>Steps</h3><ol class="stations" style="--tm:${tmColour(t0.template)}">${t.steps.map((s) => `<li><b>${esc(s.label)}</b><br><span class="muted">${esc(s.description || '')}</span></li>`).join('')}</ol></section>` : ''}
    ${t.sources?.length ? `<section class="sec"><h3>Sources, including critiques</h3><ul class="claims">${t.sources.map((s) => `<li>${link(s.url, s.title)} <span class="muted">${esc([s.author, s.publisher, s.year].filter(Boolean).join(', '))}${s.role ? ` · ${esc(s.role)}` : ''}</span></li>`).join('')}</ul></section>` : ''}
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
    <blockquote class="said big">${esc(st.text)}</blockquote>
    <p class="sec-note">Stored verbatim and shown exactly as you wrote it.</p>
    <section class="sec"><h3>What the tool read from it <span class="infer-k inline">Tool inference</span></h3>
      ${inf.length ? `<ul class="sum-inf">${inf.map((i) => `<li>${esc(i.text)}${i.phrases?.length ? `<br><span class="muted">on: ${i.phrases.map((p) => `<q>${esc(p)}</q>`).join(' ')}</span>` : ''}</li>`).join('')}</ul>` : '<p class="empty">Nothing inferred from this answer alone.</p>'}
    </section>
  </article>`;
}

// ------------------------------------------------------------------ gap sheet
export function gapHtml(state, n) {
  const g = n.g;
  const talent = g.private_talent;
  return `<article class="sheet gap-sheet">
    <div class="sh-k"><span class="mk-sw" style="background:${tmColour(g.template)}" aria-hidden="true"></span>Empty ground · ${esc(g.template_name)} · ${esc(g.step_label)}</div>
    <h2 class="sh-title">${esc(g.title)}</h2>
    <p class="sh-sub">A starting point written by the tool, not a recommendation to fund.</p>
    <section class="sec"><h3>What should exist</h3><p>${esc(g.what)}</p><p class="muted">${esc(g.why_gap)}</p></section>
    <section class="sec"><h3>Is it really a gap?</h3>${g.literature ? `<p><span class="badge ${g.gap_level === 'likely gap' ? 'researched' : g.gap_level === 'active elsewhere' ? 'claimed' : 'quiet'}">${esc(g.gap_level)}</span> ${esc(g.evidence_note)}</p>${g.literature.top_papers.map((pp) => `<p class="sm"><span class="muted">Paper matching the search (check relevance):</span> ${link(pp.url, `${pp.title} (${pp.year})`)}</p>`).join('')}` : `<p class="muted">${esc(g.evidence_note || 'No literature check for this step.')}</p>`}</section>
    <section class="sec"><h3>First steps</h3><ol class="claims">${g.first_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p><b>Rough cost:</b> ${esc(g.cost)}</p><p><b>Who could do it:</b> ${esc(g.profile)}</p></section>
    <section class="sec"><h3>People and groups to consider</h3><p class="sec-note">Suggestions from public, professional sources for you to check. No contact details.</p>
      ${g.people.length ? `<ul class="claims">${g.people.map((p) => `<li><b>${esc(p.name)}</b> <span class="badge quiet">suggestion</span><br><span class="muted">${esc(p.basis)}</span> ${link(p.source_url, 'source', 'src')}</li>`).join('')}</ul>` : '<p class="empty">None found in public sources.</p>'}
      <div class="privslot"><b>Your talent pool</b> <span class="badge priv">your data · local</span><br>${talent?.connected ? (talent.matches.length ? talent.matches.map((m) => `${esc(m.name)}${m.role ? ` (${esc(m.role)})` : ''} <span class="muted">matched on ${esc(m.evidence.join(', '))}</span>`).join('; ') : 'No matches in your list.') : 'Not connected. <button type="button" class="linkish" id="go-data">Add your talent list</button> to see matches here.'}</div></section>
    <section class="sec"><h3>Request for proposals</h3><button type="button" class="ghost" id="rfp-btn" data-template="${esc(g.template)}" data-step="${esc(g.step)}">Draft a request for proposals</button><div id="rfp-out"></div></section>
  </article>`;
}
export function wireGap(state) {
  $('#go-data')?.addEventListener('click', () => A.openRail('data'));
  $('#rfp-btn')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'Drafting…';
    try {
      const r = await api(`/api/sessions/${state.session.id}/rfp`, { method: 'POST', body: { template: b.dataset.template, step: b.dataset.step } });
      $('#rfp-out').innerHTML = `<div class="rfp"><h4>${esc(r.title)}</h4><pre>${esc(r.body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</pre><p class="sec-note">${esc(/no Claude/i.test(r.method || '') ? 'Drafted from the gap plan by rule; Claude was not used.' : r.method)}</p></div>`;
    } catch (err) { toast(err.message, 'error'); }
    b.disabled = false; b.textContent = 'Draft again';
  });
}

// ------------------------------------------------------------------ first read sheet
export function firstReadHtml(state) {
  const c = state.view.comparison;
  const li = (arr, why) => (arr.length ? `<ul class="claims">${arr.map((x) => `<li><b>${esc(x.name)}</b>${x.tool_options ? ` · ${x.tool_options} shortlisted` : ''}${why && x.why ? `<br><span class="muted">${esc(x.why)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="empty">None.</p>');
  return `<article class="sheet fr-sheet">
    <div class="sh-k"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg> Your first read · sealed ${esc(when(c.first_read.at))}</div>
    <blockquote class="said big">${esc(c.first_read.text)}</blockquote>
    <p class="sec-note">Recorded before you saw any recommendation. It cannot be edited.</p>
    ${c.amount_note ? `<p>${esc(c.amount_note)}</p>` : ''}
    <section class="sec"><h3>Where you and the tool agree</h3><p class="sec-note">Kinds of work in both your first read and the shortlist. This comparison also sits at the head of the options on the map, so it stays in view against the tool's choices.</p>${li(c.agree)}</section>
    <section class="sec"><h3>The tool suggests, you did not mention</h3><p class="sec-note">Each addresses a step in your threat models.</p>${li(c.tool_only, false)}</section>
    <section class="sec"><h3>You mentioned, the tool does not shortlist</h3>${li(c.funder_only, true)}</section>
    <section class="sec"><h3>Specific projects you named</h3>${c.named.length ? `<ul class="claims">${c.named.map((x) => `<li><b>${esc(x.title)}</b> <span class="muted">(matched on ${esc(x.matched_on)})</span><br>${esc(x.why)}</li>`).join('')}</ul>` : '<p class="empty">No specific open listing matched the projects or organisations you named.</p>'}</section>
  </article>`;
}

// ------------------------------------------------------------------ portfolio sheet (money lens)
export function portfolioHtml(state) {
  const pf = state.view.portfolio;
  if (!pf || pf.status !== 'ok') return `<article class="sheet"><div class="sh-k">Portfolio</div><p class="empty">${esc(pf?.note || 'No portfolio.')}</p></article>`;
  const decided = Object.values(state.decisions).filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);
  return `<article class="sheet pf-sheet">
    <div class="sh-k">Money lens · one way to spend your budget</div>
    <h2 class="sh-title">${money(pf.allocated)} across ${pf.items.length} grants, ${money(pf.remaining)} left</h2>
    <p class="sh-sub">Budget ${money(pf.budget)} (${esc(pf.budget_source)}). A starting point for your judgement, built only from options that passed the gate; not a recommendation to fund.</p>
    <div class="meter" role="img" aria-label="${esc(`Allocated ${money(pf.allocated)} of ${money(pf.budget)}; you have recorded ${money(decided)} as fund`)}"><span class="m-a" style="width:${pct(pf.allocated / pf.budget)}%"></span><span class="m-d" style="width:${pct(Math.min(1, decided / pf.budget))}%"></span></div>
    <p class="sec-note"><span class="key a"></span> proposed allocation <span class="key d"></span> you have recorded as fund (${money(decided)})</p>
    <section class="sec"><h3>Proposed grants</h3><p class="sec-note">Options that pass the gate but are not listed were left out by the allocation rule (spread across your steps, the chance others fund them, the budget), not by the gate. They are faded on the map in this lens.</p><ol class="pf-items">${pf.items.map((it) => `<li><button type="button" class="linkish" data-oid="${esc(it.id)}">${esc(it.title)}</button><span class="pf-amt">${money(it.amount)}</span>${it.co_funding_needed ? '<span class="badge claimed">co-funding needed</span>' : ''}${(() => { const x = state.view.shortlist.find((y) => y.id === it.id); return x && x.gate.little_public_record && !(x.gate.verified_signals || []).length ? '<span class="badge partly">track record waived</span>' : ''; })()}<br><span class="muted">fit ${pct(it.fit)} · others likely to fund: ${esc(it.others_likely.level)}${it.others_likely.reasons.length ? ` (${esc(it.others_likely.reasons.join('; '))})` : ''}</span></li>`).join('')}</ol></section>
    <section class="sec"><h3>If you are wrong…</h3><p class="sec-note">Each line re-scores these grants with one of your positions flipped. Preview any of them on the map.</p>
      <ul class="scen">${pf.scenarios.slice(0, 10).map((sc) => { const key = scenarioKey(state, sc.label); return `<li><span>${esc(sc.label)}: <b>${sc.holds} of ${sc.of}</b> still hold</span>${key ? `<button type="button" class="ghost sm" data-flip="${esc(key)}">${state.flips.includes(key) ? 'Previewing' : 'Preview'}</button>` : ''}</li>`; }).join('') || '<li class="empty">You took no positions on cruxes, so there is nothing to stress-test.</li>'}</ul></section>
    <section class="sec"><h3>Spread across steps</h3><ul class="claims">${Object.entries(pf.spread).map(([k, v]) => `<li>${esc(k)}: ${money(v)}</li>`).join('')}</ul><p class="sec-note">${esc(pf.method)}</p></section>
  </article>`;
}
export function evidenceHtml(state) {
  const V = state.view;
  const rows = V.shortlist.map((x, i) => ({ x, i, sm: optionSummary(x) }));
  const tot = rows.reduce((a, r) => ({ v: a.v + r.sm.verified, s: a.s + r.sm.supported, c: a.c + r.sm.claimed }), { v: 0, s: 0, c: 0 });
  const claimsOnly = rows.filter((r) => !r.sm.verified && !r.sm.supported).length;
  return `<article class="sheet ev-sheet">
    <div class="sh-k">Evidence lens · what is verified, what is only claimed</div>
    <h2 class="sh-title">${nOf(tot.v, 'verified record')}, ${nOf(tot.s, 'claim')} supported by tool research, ${tot.c} only claimed</h2>
    <p class="sh-sub">Across the ${V.shortlist.length} shortlisted options. ${claimsOnly ? `${claimsOnly} rest${claimsOnly === 1 ? 's' : ''} on the applicant's claims alone.` : ''} Listings are self-reported: only platform records count as verified, and tool research is never called verified.</p>
    <p class="sec-note"><span class="lg-ev" aria-hidden="true"><i class="v"></i><i class="s"></i><i class="c"></i></span> verified · supported by tool research · only claimed</p>
    <p class="ev-head"><span>Option</span><span>verified · supported · only claimed</span></p>
    <ol class="sl">${rows.map(({ x, i, sm }) => { const t = Math.max(1, sm.verified + sm.supported + sm.claimed); return `<li class="ev-row"><button type="button" class="linkish" data-oid="${esc(x.id)}">${i + 1}. ${esc(x.opportunity.title)}</button><span class="ev-n">${sm.verified} · ${sm.supported} · ${sm.claimed}${sm.contradicted ? ` · ${sm.contradicted} contradicted` : ''}</span><span class="ev-bar" role="img" aria-label="${esc(`${sm.verified} verified, ${sm.supported} supported, ${sm.claimed} only claimed`)}"><i class="v" style="width:${(100 * sm.verified) / t}%"></i><i class="s" style="width:${(100 * sm.supported) / t}%"></i><i class="c" style="width:${(100 * sm.claimed) / t}%"></i></span></li>`; }).join('')}</ol>
  </article>`;
}
export function gapsHtml(state) {
  const gaps = state.view.gaps || [];
  return `<article class="sheet gaps-sheet">
    <div class="sh-k">Gaps lens · empty ground in your argument</div>
    <h2 class="sh-title">${gaps.length ? `${gaps.length} step${gaps.length === 1 ? '' : 's'} where little or nothing open passes the gate` : 'No clear gaps'}</h2>
    <p class="sh-sub">${gaps.length ? 'Each is marked “gap here” on its station and as hatched ground among the options. Plans are starting points written by the tool; people are suggestions from public sources for you to check.' : 'Every step you weighted has open work that passes the gate.'}</p>
    <ol class="pf-items">${gaps.map((g, gi) => `<li style="--tm:${tmColour(g.template)}"><button type="button" class="linkish" data-gap="g:${esc(g.template)}:${esc(g.step)}:${gi}">${esc(g.title)}</button><br><span class="muted">${esc(g.template_name)} · ${esc(g.step_label)} · ${esc(g.gap_level || '')}${g.supply_passing ? ` · ${g.supply_passing} open option${g.supply_passing === 1 ? '' : 's'} of this kind pass${g.supply_passing === 1 ? 'es' : ''}` : ' · nothing of this kind passes'}</span></li>`).join('')}</ol>
  </article>`;
}
export function decisionsHtml(state) {
  const ds = Object.values(state.decisions);
  const pf = state.view.portfolio;
  const budget = pf?.budget || state.session.funder.money.total_budget || null;
  const sum = (k) => ds.filter((d) => d.decision === k).reduce((a, d) => a + (d.amount || 0), 0);
  const funded = sum('fund');
  const group = (k, title, note) => {
    const list = ds.filter((d) => d.decision === k);
    return `<section class="sec"><h3>${esc(title)} <span class="muted sm">${list.length}</span></h3>${note ? `<p class="sec-note">${esc(note)}</p>` : ''}
      ${list.length ? `<ol class="pf-items">${list.map((d) => `<li><button type="button" class="linkish" data-oid="${esc(d.opportunity_id)}">${esc(d.title)}</button>${d.amount ? `<span class="pf-amt">${money(d.amount)}</span>` : ''}<br><span class="muted">${d.tool_rank ? `tool rank ${esc(d.tool_rank)}` : 'outside the shortlist'} · gate ${d.gate_passed ? 'passed' : 'failed'} · ${esc(clock(d.at))}${d.note ? ` · <q>${esc(d.note)}</q>` : ''}</span></li>`).join('')}</ol>` : '<p class="empty">None yet.</p>'}</section>`;
  };
  return `<article class="sheet dec-sheet">
    <div class="sh-k">Decisions lens · what you have chosen</div>
    <h2 class="sh-title">${ds.length ? `${ds.length} decision${ds.length === 1 ? '' : 's'}, ${money(funded)} to fund` : 'No decisions yet'}</h2>
    <p class="sh-sub">${ds.length ? 'Each is in your decision log with what the tool showed when you chose.' : 'Open any option on the map and choose fund, park as maybe, or pass. Your choices appear here and on the map.'}</p>
    ${budget ? `<div class="meter" role="img" aria-label="${esc(`Recorded as fund ${money(funded)} of a budget of ${money(budget)}`)}"><span class="m-d" style="width:${pct(Math.min(1, funded / budget))}%"></span></div><p class="sec-note"><span class="key d"></span> recorded as fund: ${money(funded)} of ${money(budget)}</p>` : ''}
    ${group('fund', 'Fund', '')}${group('maybe', 'Parked as maybe', '')}${group('pass', 'Passed', 'Passing is a decision too: it is logged with your reason.')}
    <p class="rp-actions"><a class="btn ghost" href="/api/sessions/${esc(state.session.id)}/export" download="thesismap-${esc(state.session.id)}.json">Export this session's log (JSON)</a></p>
  </article>`;
}
function scenarioKey(state, label) {
  const m = label.match(/^If you are wrong about "(.+)" \((.+)\)$/);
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
