// 02 Pre-commitment: the first read, sealed and time-stamped before any recommendation, set against the tool's
// pipeline as an attribution table. The record is locked: there is deliberately no way to edit it here.
import { esc, dateOnly, timeOnly, skeleton } from '../util.js';
import { state, loadResults } from '../state.js';

export function render(el) {
  const s = state.session;
  const fr = s.first_read;
  const c = state.results?.comparison;
  el.className = 'view';
  if (!state.results && !state.resultsError) loadResults();
  const attribution = !c ? (state.resultsError ? `<div class="banner fail"><b>The comparison could not be loaded.</b> ${esc(state.resultsError)}</div>` : skeleton(6)) : (() => {
    const rows = [
      ...c.agree.map((x) => ({ name: x.name, fr: 'Named', tool: x.tool_options, attr: ['concur', 'In both'], why: 'Kinds of work in the first read that the pipeline also holds.' })),
      ...c.tool_only.map((x) => ({ name: x.name, fr: '—', tool: x.tool_options, attr: ['dissent', 'Tool only'], why: x.why })),
      ...c.funder_only.map((x) => ({ name: x.name, fr: 'Named', tool: 0, attr: ['neutral', 'First read only'], why: x.why })),
    ];
    if (!rows.length) return '<p class="empty-line">The first read named no kind of work the tool could match.</p>';
    return `<div class="table-wrap"><table class="ledger stack"><thead><tr><th>Kind of work</th><th>First read</th><th class="r">In the pipeline</th><th>Attribution</th><th>Note</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td data-l="Kind of work"><b>${esc(r.name)}</b></td><td data-l="First read">${esc(r.fr)}</td><td data-l="In the pipeline" class="r num">${r.tool ? `${r.tool} shortlisted` : '<span class="muted">none</span>'}</td><td data-l="Attribution"><span class="verdict ${r.attr[0]}">${esc(r.attr[1])}</span></td><td data-l="Note" class="small">${esc(r.why || '')}</td></tr>`).join('')}</tbody></table></div>`;
  })();
  el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 02 · Mandate</div><h1>Pre-commitment record</h1>
    <p class="lede">What the funder would fund today, recorded before the tool showed any recommendation. Sealing it first means the pipeline can be judged against the funder's own instinct instead of quietly replacing it.</p></div>
    <div class="actions"><a class="btn primary" href="#/pipeline">Open the pipeline</a></div></div>
  <div class="seal seal-lg">
    <div class="kicker" style="margin-bottom:12px">First read · ${s.persona ? 'demo funder (fictional)' : 'the funder'}</div>
    <blockquote class="words" style="border:0;padding:0;font-size:21px;line-height:1.5;max-width:56ch">${esc(fr.text)}</blockquote>
    <div class="stamp">Sealed ${esc(dateOnly(fr.at))} at ${esc(timeOnly(fr.at))} · before any recommendation was shown · locked, cannot be edited · ref. ${esc(s.id)}</div>
  </div>
  ${c?.amount_note ? `<p class="small" style="margin-top:12px"><b>Amounts compared.</b> ${esc(c.amount_note)} <span class="muted">The first read stands as written; the pipeline sizes grants from the typical ticket in the mandate.</span></p>` : ''}
  <section class="sec"><div class="sec-head"><span class="no">1</span><h2>Attribution against the pipeline</h2><span class="aside">Where the tool agrees with the first read, and where it differs</span></div>
    ${attribution}
    <p class="plain" style="margin-top:8px">“Tool only” rows are kinds of work the pipeline holds for a step in the mandate's threat models that the first read did not mention; “first read only” rows are kinds of work the funder named that rank lower against the steps they stressed.</p></section>
  ${c ? `<section class="sec"><div class="sec-head"><span class="no">2</span><h2>Specific projects named</h2></div>
    ${c.named.length ? `<ul class="risk-list">${c.named.map((n) => `<li><b>${esc(n.title)}</b> (matched on ${esc(n.matched_on)}): ${esc(n.why)}</li>`).join('')}</ul>` : '<p class="empty-line">No specific open listing matched the projects or organisations named in the first read.</p>'}</section>` : ''}`;
}
