// 06 Unfilled mandates: exposures the mandate wants and the market does not offer, with the evidence that it is
// a gap, a draft terms of reference (a starting point, not a recommendation to fund), people to consider
// (suggestions from public sources, never contact details) and the private talent slot.
import { $$, esc, link, money, api, toast, skeleton, privMark } from '../util.js';
import { state, loadResults } from '../state.js';

let el = null;
const drafts = {}; // gap index -> drafted RFP

export function render(root) {
  el = root;
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 06 · Allocation</div><h1>Unfilled mandates</h1></div></div>${state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(8)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  paint();
}

const LEVEL = { 'likely gap': 'dissent', 'partly covered': 'skip', 'active elsewhere': 'concur' };

function paint() {
  const gaps = state.results.gaps || [];
  el.className = 'view';
  const talent = state.status?.private?.talent || 0;
  el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 06 · Allocation</div><h1>Unfilled mandates</h1>
    <p class="lede">Steps the mandate weights where little or no open work passes diligence. Each comes with the evidence that it is a gap, and draft terms of reference written by the tool as a starting point, not a recommendation to fund. People named are suggestions from public sources for the funder to check; no contact details are held.</p></div></div>
  ${gaps.length ? gaps.map((g, i) => `
  <article class="tor" aria-labelledby="gap-${i}">
    <div>
      <div class="ref">Unfilled mandate ${i + 1} · ${esc(g.template_name)} · ${esc(g.step_label)}</div>
      <h3 id="gap-${i}">${esc(g.title)}</h3>
      <p class="doc-body" style="font-size:15px">${esc(g.what)}</p>
      <p class="small"><b>Why it is unfilled.</b> ${esc(g.why_gap)}</p>
      <div class="kicker" style="margin:14px 0 4px">Draft terms of reference</div>
      <ol>${g.first_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <dl class="facts"><dt>Indicative cost</dt><dd>${esc(g.cost)}</dd><dt>Who could do it</dt><dd>${esc(g.profile)}</dd><dt>Supply now</dt><dd class="num">${g.supply_passing} open options pass diligence (${g.supply_any} including those that fail)</dd></dl>
      <div style="margin-top:14px" class="no-print"><button class="btn sm" type="button" data-rfp="${i}">${drafts[i] ? 'Redraft the request for proposals' : 'Draft a request for proposals'}</button></div>
      ${drafts[i] ? `<pre class="rfp"><b>${esc(drafts[i].title)}</b>\n\n${esc(drafts[i].body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</pre><p class="plain" style="margin-top:4px">${esc(drafts[i].method)}. A draft for the committee to edit.</p>` : ''}
    </div>
    <div>
      <div class="kicker" style="margin-bottom:6px">Is it really a gap?</div>
      <p><span class="verdict ${LEVEL[g.gap_level] || 'skip'}">${esc(g.gap_level || 'not checked')}</span></p>
      <p class="small">${esc(g.evidence_note || '')}</p>
      ${g.literature ? `${(g.literature.top_papers || []).map((p) => `<div class="small" style="padding:4px 0">${link(p.url, `${p.title} (${p.year})`)} <span class="muted">· paper matching the search, check relevance</span></div>`).join('')}
        ${g.literature.recent_grants?.n ? `<p class="small" style="margin-top:8px">${g.literature.recent_grants.n} recent public grants of this kind, ${money(g.literature.recent_grants.total_usd)} in total, for example: ${g.literature.recent_grants.examples.slice(0, 3).map((x) => `${link(x.url, x.name)} (${esc(x.funder)}, ${money(x.amount)})`).join('; ')}.</p>` : ''}
        ${g.literature.search_url ? `<p class="plain">${link(g.literature.search_url, 'The literature search on OpenAlex')}</p>` : ''}` : ''}
      <div class="kicker" style="margin:16px 0 6px">People and groups to consider</div>
      <p class="plain">Suggestions from public, professional sources for you to check. No contact details.</p>
      <div class="people">${g.people.length ? (() => { const one = (p) => `<div><b>${esc(p.name)}</b> · ${esc(p.basis)} ${link(p.source_url, 'source')}</div>`; return g.people.slice(0, 4).map(one).join('') + (g.people.length > 4 ? `<details><summary>${g.people.length - 4} more suggestions</summary>${g.people.slice(4).map(one).join('')}</details>` : ''); })() : '<div class="muted">None found in public sources.</div>'}</div>
      <div class="kicker" style="margin:16px 0 6px">Your talent pool ${privMark()}</div>
      <p class="small">${g.private_talent?.connected ? (g.private_talent.matches.length ? g.private_talent.matches.map((m) => `<b>${esc(m.name)}</b>${m.role ? ` (${esc(m.role)})` : ''} <span class="muted">matched on ${esc(m.evidence.join(', '))}</span>`).join('; ') : 'No matches in your list.') : `Not connected${talent ? '' : ''}. <a href="#/custody">Add your talent list</a> to see matches from it here; it stays on this machine.`}</p>
    </div>
  </article>`).join('') : '<div class="empty"><h3>No unfilled mandates</h3><p>Every step the mandate weights has open work that passes diligence.</p></div>'}`;
  $$('[data-rfp]', el).forEach((b) => b.addEventListener('click', async () => {
    const i = Number(b.dataset.rfp);
    b.disabled = true; b.textContent = 'Drafting…';
    try { drafts[i] = await api(`/api/sessions/${state.session.id}/rfp`, { method: 'POST', body: { index: i } }); paint(); }
    catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Draft a request for proposals'; }
  }));
}
