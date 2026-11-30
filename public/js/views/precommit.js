// 02 Pre-commitment: the first read, sealed and time-stamped before any recommendation, set against the tool's
// pipeline as an attribution table. The record is locked: there is deliberately no way to edit it here.
import { esc, dateOnly, timeOnly, skeleton, money, plural, weakMatch } from '../util.js';
import { state, loadResults, portfolio } from '../state.js';

export function render(el) {
  const s = state.session;
  const fr = s.first_read;
  const c = state.results?.comparison;
  el.className = 'view';
  if (!state.results && !state.resultsError) loadResults();
  const attribution = !c ? (state.resultsError ? `<div class="banner fail"><b>The comparison could not be loaded.</b> ${esc(state.resultsError)}</div>` : skeleton(6)) : (() => {
    const rows = [
      ...c.agree.map((x) => ({ id: x.id, name: x.name, fr: 'Named', tool: x.tool_options, attr: ['concur', 'In both'], why: 'Kinds of work in the first read that the pipeline also holds.' })),
      ...c.tool_only.map((x) => ({ id: x.id, name: x.name, fr: '—', tool: x.tool_options, attr: ['dissent', 'Tool only'], why: x.why })),
      ...c.funder_only.map((x) => ({ name: x.name, fr: 'Named', tool: 0, attr: ['neutral', 'First read only'], why: x.why })),
    ];
    if (!rows.length) return '<p class="empty-line">The first read named no kind of work the tool could match.</p>';
    return `<div class="table-wrap"><table class="ledger stack"><thead><tr><th>Kind of work</th><th>First read</th><th class="r">In the pipeline</th><th>Attribution</th><th>Note</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td data-l="Kind of work"><b>${esc(r.name)}</b></td><td data-l="First read">${esc(r.fr)}</td><td data-l="In the pipeline" class="r num">${r.tool ? `${r.tool} shortlisted` : '<span class="muted">none</span>'}</td><td data-l="Attribution"><span class="verdict ${r.attr[0]}">${esc(r.attr[1])}</span></td><td data-l="Note" class="small">${esc(r.why || '')}${behind(r.id)}</td></tr>`).join('')}</tbody></table></div>`;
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
    ${c ? topicsHtml(fr.text) : ''}
    <p class="plain" style="margin-top:8px">“Tool only” rows are kinds of work the pipeline holds for a step in the mandate's threat models that the first read did not mention; “first read only” rows are kinds of work the funder named that rank lower against the steps they stressed.</p></section>
  ${c ? `<section class="sec"><div class="sec-head"><span class="no">2</span><h2>Specific projects named</h2></div>
    ${c.named.length ? `<ul class="risk-list">${c.named.map((n) => `<li><b>${esc(n.title)}</b> (matched on ${esc(n.matched_on)}): ${esc(n.why)}</li>`).join('')}</ul>` : '<p class="empty-line">No specific open listing matched the projects or organisations named in the first read.</p>'}</section>` : ''}`;
}

// The pipeline listings behind a kind of work (by each listing's strongest path), with the proposed amount and a
// flag where the match rests only on generic words: the attribution is by kind of work, so the names show what it means.
function behind(id) {
  if (!id || !state.results) return '';
  const pf = portfolio();
  const xs = state.results.shortlist.filter((x) => x.fit.paths[0]?.intervention === id);
  if (!xs.length) return '';
  const weak = xs.filter((x) => weakMatch(x.fit.paths[0])).length;
  return `<details class="small" style="margin-top:4px"><summary>${plural(xs.length, 'listing')} behind it${weak ? `, ${weak} a weak match` : ''}</summary>${xs.map((x) => {
    const a = pf?.items?.find((i) => i.id === x.id)?.amount;
    return `<div style="padding:3px 0"><a href="#/paper/${encodeURIComponent(x.id)}">${esc(x.opportunity.title)}</a>${a ? ` <span class="num muted">· ${money(a)} proposed</span>` : ''}${weakMatch(x.fit.paths[0]) ? ' <span class="waived-tag">weak match</span>' : ''}</div>`;
  }).join('')}</details>`;
}

// The specific topics the first read names ("work on detecting deception", "a project on sandbagging") checked against
// the pipeline's own text: the kind-of-work table cannot show whether the listings address them.
function topicsHtml(text) {
  const topics = [...String(text).matchAll(/\b(?:work|project|projects|research)\s+on\s+([a-z][a-z -]{2,40}?)(?=[,.;]|\s+(?:maybe|and|or|for|with)\b|$)/gi)].map((m) => m[1].trim());
  if (!topics.length || !state.results) return '';
  const rows = topics.map((t) => {
    const key = t.split(/\s+/).pop().toLowerCase().slice(0, 6);
    const hits = state.results.shortlist.filter((x) => `${x.opportunity.title} ${x.opportunity.what || ''}`.toLowerCase().includes(key));
    return `<li><b>“${esc(t)}”</b>: ${hits.length ? `${plural(hits.length, 'pipeline listing')} mention${hits.length === 1 ? 's' : ''} it (${hits.map((x) => `<a href="#/paper/${encodeURIComponent(x.id)}">${esc(x.opportunity.title)}</a>`).join('; ')})` : 'no pipeline listing mentions it; the match above is by kind of work only'}.</li>`;
  }).join('');
  return `<div style="margin-top:14px"><div class="kicker" style="margin-bottom:6px">Topics named in the first read</div><ul class="risk-list">${rows}</ul><p class="plain">Checked by searching each listing's title and summary for the topic word; a tool check, not a judgement.</p></div>`;
}
