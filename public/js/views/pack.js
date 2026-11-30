// 10 Board pack: the mandate, the pre-commitment, the pipeline, the proposed allocation with its scenario test,
// a committee paper for every opportunity decided or allocated, the unfilled mandates and the minutes, as one document that prints on
// A4 with a page break between parts. Everything is drawn from the same session and results as the other screens.
import { $, esc, money, pct, dateTime, dateOnly, timeOnly, skeleton, checkSummary, jumpTo , decisionName , scenarioLabel , gateLabel, unverifiedShare, plural } from '../util.js';
import { gapTitle, summaryHtml, whyGap } from './unfilled.js';
import { state, portfolio, loadResults, decisionFor, rankOf, templateName, stepLabel, fetchItem } from '../state.js';
import { mandateDoc } from './mandate.js';
import { paperDoc } from './paper.js';

// Committee papers in the pack: one-page summaries (what a board reads) or the full footnoted papers.
let briefPapers = true;
const tried = new Set(); // opportunities already fetched once (a failed one is not retried in a loop)

export function render(el) {
  el.className = 'view wide';
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 10 · Record</div><h1>Board pack</h1></div></div>${state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(8)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  const R = state.results;
  const s = state.session;
  const pf = portfolio()?.status === 'ok' ? portfolio() : null;
  const decided = new Set((s.decisions || []).map((d) => d.opportunity_id));
  const allocated = new Set((pf?.items || []).map((i) => i.id));
  const all = [...R.shortlist, ...R.gate_failed_close];
  // Decisions taken on papers outside the shortlist: fetch those opportunities once, then draw the pack again.
  const missing = [...decided].filter((id) => !all.some((x) => x.id === id) && !state.extra[id] && !tried.has(`${s.id}:${id}`));
  if (missing.length) {
    missing.forEach((id) => tried.add(`${s.id}:${id}`));
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 10 · Record</div><h1>Board pack</h1></div></div>${skeleton(8)}`;
    Promise.allSettled(missing.map((id) => fetchItem(id))).then(() => { if (location.hash.startsWith('#/pack')) render(el); });
    return;
  }
  const unavailable = [...decided].filter((id) => !all.some((x) => x.id === id) && !state.extra[id]);
  all.push(...Object.values(state.extra).filter((x) => decided.has(x.id) && !all.some((y) => y.id === x.id)));
  const papers = all.filter((x) => decided.has(x.id) || allocated.has(x.id));
  const funder = s.persona ? 'the demo funder (fictional)' : 'the funder';
  const parts = [['pk-mandate', 'Mandate'], ['pk-pre', 'Pre-commitment record and attribution'], ['pk-pipe', 'Pipeline under diligence'], ['pk-alloc', 'Proposed allocation and scenario analysis'], ['pk-papers', `Committee papers (${papers.length})`], ['pk-gaps', `Unfilled mandates (${(R.gaps || []).length})`], ['pk-minutes', 'Minutes']];

  const cover = `<article class="sheet pack-sheet pack-cover">
    <div class="doc-kicker"><span>Board pack</span><span>Prepared ${esc(dateTime(new Date().toISOString()))}</span></div>
    <h2 class="doc-title pack-title">Board pack for ${esc(funder)}</h2>
    <div class="doc-meta"><span>Ref. ${esc(s.id)}</span><span>Mandate signed ${esc(dateTime(s.first_read.at))}</span><span>Listings as of ${esc(dateTime(R.data_as_of))}</span></div>
    ${(() => {
      const latest = new Map();
      for (const d of s.decisions || []) latest.set(d.opportunity_id, d);
      const fundedAmt = [...latest.values()].filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);
      const nDec = latest.size;
      let worst = null;
      if (pf) for (const sc of pf.scenarios) { const ex = pf.items.filter((i) => sc.drops.some((d) => d.id === i.id)).reduce((a, i) => a + i.amount, 0); if (!worst || ex > worst.ex) worst = { sc, ex }; }
      const cells = [
        ['Budget', pf ? money(pf.budget) : '—', pf ? pf.budget_source : 'no budget given'],
        ['Proposed', pf ? money(pf.allocated) : '—', pf ? `${pf.items.length} grants that passed diligence` : ''],
        ['Committed', money(fundedAmt), `${nDec} ${nDec === 1 ? 'opportunity' : 'opportunities'} decided${(s.decisions || []).length > nDec ? `; ${(s.decisions || []).length} minuted decisions in all` : ''}`],
        ['Weakens in the worst scenario', worst && worst.ex ? money(worst.ex) : '—', worst && worst.ex ? scenarioLabel(worst.sc.label).replace(/^If /, 'if ') : 'no belief moves the allocation'],
        ...(pf ? [(() => { const u = unverifiedShare(pf, R.shortlist); return ['No verified record', money(u.amount), `${plural(u.n, 'grant')} passed by the small-ask waiver or on research alone`]; })()] : []),
      ];
      return `<div class="kpis${cells.length === 5 ? " five" : ""}" style="margin-top:28px">${cells.map(([k, v, sub]) => `<div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(sub)}</div></div>`).join('')}</div>`;
    })()}
    <ol class="pack-toc">${parts.map(([id, t], i) => `<li><a href="#${id}" data-jump="${id}"><span class="no">${i + 1}</span>${esc(t)}</a></li>`).join('')}</ol>
    <p class="small" style="max-width:62ch">Every figure in this pack comes from public listings on Manifund and grantmaking.ai, the threat-model library, and the funder's own words, which are quoted verbatim. Diligence (the quality gate) and fit to the mandate are always reported separately. The allocation and the terms of reference are starting points for the committee, not recommendations to fund.</p>
    <div class="signoff"><div>Prepared by ThesisMap</div><div>Received by the committee</div></div>
  </article>`;

  const c = R.comparison;
  const pre = `<article class="sheet pack-sheet" id="pk-pre"><div class="doc-kicker"><span>Part 2</span><span>Pre-commitment</span></div>
    <h2 class="doc-title">Pre-commitment record and attribution</h2>
    <div class="seal" style="margin-top:16px"><blockquote class="words" style="border:0;padding:0;margin:0">${esc(s.first_read.text)}</blockquote>
      <div class="stamp">Sealed ${esc(dateOnly(s.first_read.at))} at ${esc(timeOnly(s.first_read.at))} · before any recommendation was shown · locked</div></div>
    ${c?.amount_note ? `<p class="small" style="margin-top:10px">${esc(c.amount_note)}</p>` : ''}
    <div class="table-wrap" style="margin-top:16px"><table class="ledger"><thead><tr><th>Kind of work</th><th>Attribution</th><th class="r">In the pipeline</th><th>Note</th></tr></thead><tbody>
      ${[...(c?.agree || []).map((x) => [x.name, 'In both', x.tool_options, '']), ...(c?.tool_only || []).map((x) => [x.name, 'Tool only', x.tool_options, x.why]), ...(c?.funder_only || []).map((x) => [x.name, 'First read only', 0, x.why])].map((r) => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td class="r num">${r[2] || '—'}</td><td class="small">${esc(r[3] || '')}</td></tr>`).join('')}
    </tbody></table></div></article>`;

  const cnt = R.counts;
  const pipe = `<article class="sheet pack-sheet" id="pk-pipe"><div class="doc-kicker"><span>Part 3</span><span>Diligence</span></div>
    <h2 class="doc-title">Pipeline under diligence</h2>
    <p class="small">${cnt.total} open opportunities screened; ${cnt.close_matches} close to the mandate; ${cnt.passing_close} of those pass diligence${R.shortlist.some((x) => gateLabel(x.gate).cls === 'unknown') ? ' (some only by the small-ask waiver)' : ''}; the ${R.shortlist.length} best fits form the pipeline.${R.fallback_used ? ' <b>No option that fits passed diligence: these are the closest fits, flagged as possibly low quality, but the only close matches.</b>' : ''}</p>
    <div class="table-wrap"><table class="ledger"><thead><tr><th>#</th><th>Opportunity</th><th class="r">Ask</th><th>Diligence</th><th class="r">Mandate fit</th><th>Decision</th></tr></thead><tbody>
      ${R.shortlist.map((x, i) => { const d = decisionFor(x.id); return `<tr><td class="num">${i + 1}</td><td>${esc(x.opportunity.title)}<span class="sub">${esc(x.opportunity.source_label)}</span></td><td class="r num nowrap">${money(x.opportunity.amount?.min)}</td><td>${x.gate.passed ? esc(gateLabel(x.gate).text) : '<b>Failed</b>'}<span class="sub">${esc(checkSummary(x.gate))}</span></td><td class="r num">${Math.round(x.fit.score * 100)}</td><td>${d ? `<span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span>${d.amount ? ` ${money(d.amount)}` : ''}` : '—'}</td></tr>`; }).join('')}
    </tbody></table></div></article>`;

  const alloc = pf ? `<article class="sheet pack-sheet" id="pk-alloc"><div class="doc-kicker"><span>Part 4</span><span>Allocation · a starting point, not a recommendation to fund</span></div>
    <h2 class="doc-title">Proposed allocation and scenario analysis</h2>
    <p class="small">Budget ${money(pf.budget)} (${esc(pf.budget_source)}); ${money(pf.allocated)} proposed across ${pf.items.length} grants that passed diligence; ${money(pf.remaining)} unallocated.${pf === R.portfolio_waiver_capped ? ` Grants marked <i>waived</i> passed diligence only by the small-ask waiver and are sized within its ${money(state.config?.gate?.small_ask_without_record_usd)} ceiling; nothing about those teams has been verified.` : ' Sized as the shared allocator proposes, without capping grants that passed only by the small-ask waiver.'}</p>
    <div class="table-wrap"><table class="ledger"><thead><tr><th>#</th><th>Grant</th><th>Threat model · step</th><th class="r">Amount</th><th class="r">Of budget</th><th class="r">Fit</th><th>Others likely to fund</th></tr></thead><tbody>
      ${pf.items.map((i, n) => { const [t, st] = i.step.split(':'); return `<tr><td class="num">${n + 1}</td><td>${esc(i.title)}${(() => { const it = R.shortlist.find((y) => y.id === i.id); return it && gateLabel(it.gate).cls === 'unknown' ? ' <span class="waived-tag">waived</span>' : ''; })()}</td><td class="small">${esc(templateName(t))} · ${esc(stepLabel(t, st))}</td><td class="r num">${money(i.amount)}</td><td class="r num">${pct(Math.round(i.amount / 1000) * 1000 / pf.budget)}</td><td class="r num">${Math.round(i.fit * 100)}</td><td>${esc(i.others_likely.level)}</td></tr>`; }).join('')}
    </tbody><tfoot><tr><td></td><td>Total proposed</td><td></td><td class="r num">${money(pf.allocated)}</td><td class="r num">${pct(pf.allocated / pf.budget)}</td><td colspan="2"></td></tr></tfoot></table></div>
    <h3 style="font-size:17px;margin:22px 0 8px">If a belief in the mandate is wrong</h3>
    <div class="table-wrap"><table class="ledger"><thead><tr><th>Scenario</th><th class="r">Grants that hold</th><th class="r">Allocation that weakens</th></tr></thead><tbody>
      ${pf.scenarios.map((sc) => { const ex = pf.items.filter((i) => sc.drops.some((d) => d.id === i.id)).reduce((a, i) => a + i.amount, 0); return `<tr><td>${esc(scenarioLabel(sc.label))}</td><td class="r num">${sc.holds} of ${sc.of}</td><td class="r num">${ex ? `${money(ex)} (${pct(ex / Math.max(1, pf.allocated))})` : '—'}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="plain" style="margin-top:8px">${esc(pf.method)}</p></article>` : '';

  const decs = s.decisions || [];
  const gaps = `<article class="sheet pack-sheet" id="pk-gaps"><div class="doc-kicker"><span>Part 6</span><span>Unfilled mandates · terms of reference are starting points, not recommendations to fund</span></div>
    <h2 class="doc-title">Unfilled mandates</h2>
    ${(R.gaps || []).length ? summaryHtml(R.gaps, { links: false }).replace('<span class="no">1</span><h2>At a glance</h2>', '<h2>At a glance</h2>') : ''}
    ${(R.gaps || []).length ? R.gaps.map((g, i) => `<section class="doc-sec"><h3><span class="no">6.${i + 1}</span>${esc(gapTitle(g))}<span class="plain">${esc(g.template_name)} · ${esc(g.step_label)}</span></h3>
      <p class="doc-body" style="font-size:14px">${esc(g.what)}</p>
      <p class="small"><b>Why it is unfilled.</b> ${esc(whyGap(g))}</p>
      <p class="small"><b>In the open pipeline:</b> ${g.supply_passing ? `thin; ${g.supply_passing} open ${g.supply_passing === 1 ? 'option passes' : 'options pass'} diligence for this kind of work on this step` : 'unfilled; no open option that passes diligence does this kind of work on this step'}. <b>Elsewhere:</b> ${esc(g.gap_level || 'not checked')}. ${esc(g.evidence_note || '')}</p>
      <p class="small" style="margin-bottom:2pt"><b>Draft terms of reference.</b></p><ol class="small" style="margin:0 0 4pt 18pt">${g.first_steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p class="small">Indicative cost: ${esc(g.cost)}. Who could do it: ${esc(g.profile)}</p></section>`).join('') : '<p class="empty-line">Every step the mandate weights has open work that passes diligence.</p>'}
    <p class="plain" style="margin-top:12px">People to consider are listed on the screen, as suggestions from public sources for the funder to check; they are left out of the printed pack.</p></article>`;
  const minutes = `<article class="sheet pack-sheet" id="pk-minutes"><div class="doc-kicker"><span>Part 7</span><span>Minutes</span></div>
    <h2 class="doc-title">Minutes</h2>
    ${decs.length ? `<div class="table-wrap"><table class="ledger"><thead><tr><th>Minute</th><th>Time</th><th>Opportunity</th><th>Decision</th><th class="r">Amount</th><th>Reason, verbatim</th><th>Evidence at the time</th></tr></thead><tbody>
      ${decs.map((d, i) => { const e = d.evidence; return `<tr><td class="num">${i + 1}</td><td class="num nowrap">${esc(dateTime(d.at))}</td><td>${esc(d.title)}</td><td><span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span></td><td class="r num">${d.amount ? money(d.amount) : '—'}</td><td>${d.note ? `<span class="quote">“${esc(d.note)}”</span>` : '<span class="muted">none given</span>'}</td><td class="small">${e ? `Diligence ${e.gate_passed ? ((e.waived_checks || []).length ? 'passed with waiver' : e.track_on_research ? 'passed on research' : 'passed') : 'failed'} · fit ${e.fit != null ? Math.round(e.fit * 100) : '—'} · ${e.verified_records} verified, ${(e.applicant_claims ?? 0) + (e.research_claims ?? 0)} claimed${e.research ? ' · researched' : ''}` : `Diligence ${d.gate_passed ? 'passed' : d.gate_passed === false ? 'failed' : '—'} · rank ${d.tool_rank ?? '—'}`}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<p class="empty-line">No decisions minuted yet.</p>'}
    <div class="signoff"><div>Committee chair</div><div>Date</div></div></article>`;

  el.innerHTML = `<div class="page-head no-print"><div><div class="kicker">Section 10 · Record</div><h1>Board pack</h1>
      <p class="lede">The whole record as one document for the committee: the signed mandate, the sealed first read, the pipeline, the proposed allocation with its scenario test, a committee paper for every opportunity decided or allocated, the unfilled mandates and the minutes. Prints on A4, one part per page; each committee paper as its one-page summary, or in full with every source.</p>
      <div class="meta"><span>${papers.length} committee papers: every opportunity with a minuted decision or in the proposed allocation</span></div></div>
    <div class="actions pack-actions"><button class="btn primary" type="button" id="print-pack">Print or save as PDF</button>
      <div class="seg" role="group" aria-label="Committee papers in the pack"><button type="button" data-brief="1" aria-pressed="${briefPapers}">One-page papers</button><button type="button" data-brief="0" aria-pressed="${!briefPapers}">Full papers</button></div></div></div>
  <div class="pack${briefPapers ? ' pack-brief' : ''}">
    ${cover}
    <article class="sheet pack-sheet" id="pk-mandate">${mandateDoc({ pack: true })}</article>
    ${pre}${pipe}${alloc}
    ${unavailable.length ? `<p class="small no-print" style="margin:0">${unavailable.length} decided ${unavailable.length === 1 ? 'opportunity is' : 'opportunities are'} no longer listed, so ${unavailable.length === 1 ? 'its paper' : 'their papers'} cannot be drawn; the decisions remain in the minutes.</p>` : ''}
    <div id="pk-papers">${papers.map((x, i) => `<article class="sheet pack-sheet paper">${paperDoc(x, { pack: true, prefix: `p${i}-` }).replace('<span>Committee paper', `<span>Part 5.${i + 1} · Committee paper`)}</article>`).join('') || '<article class="sheet pack-sheet"><p class="empty-line">No committee papers: nothing has been decided or allocated yet.</p></article>'}</div>
    ${gaps}
    ${minutes}
  </div>`;
  $('#print-pack').addEventListener('click', () => window.print());
  el.querySelectorAll('[data-brief]').forEach((b) => b.addEventListener('click', () => {
    briefPapers = b.dataset.brief === '1';
    el.querySelector('.pack').classList.toggle('pack-brief', briefPapers);
    el.querySelectorAll('[data-brief]').forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.brief === '1') === briefPapers)));
  }));
  el.querySelectorAll('[data-jump]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(a.dataset.jump); }));
  el.querySelectorAll('.pack .fn').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(a.getAttribute('href').slice(1)); }));
  void rankOf;
}
