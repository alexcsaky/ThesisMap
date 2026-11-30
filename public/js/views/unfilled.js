// 06 Unfilled mandates: exposures the mandate wants and the market does not offer, with the evidence that it is
// a gap, a draft terms of reference (a starting point, not a recommendation to fund), people to consider
// (suggestions from public sources, never contact details) and the private talent slot.
import { $$, esc, link, money, api, toast, skeleton, privMark, plural, jumpTo } from '../util.js';
import { state, loadResults } from '../state.js';

let el = null;
let drafts = {}; // gap index -> drafted RFP (for the current session only)
let sid = null;

export function render(root) {
  el = root;
  if (sid !== state.session?.id) { sid = state.session?.id; drafts = {}; }
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 06 · Allocation</div><h1>Unfilled mandates</h1></div></div>${state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(8)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  paint();
}

// People are grouped by why they are suggested (library source authors first, then leads of related listings,
// then authors of papers the literature search found), and co-authors of the same work share one line.
const KIND = [['author', 'Authors of the threat-model library\'s sources'], ['listed project lead', 'Leads of related work listed on funding platforms'], ['*', 'Authors of recent papers the literature search found (check relevance)']];
function peopleHtml(people) {
  if (!people.length) return '<div class="muted">None found in public sources.</div>';
  const strip = (b) => String(b || '').replace(/\s*Found by searching[\s\S]*$/, '').trim();
  const groups = KIND.map(([kind, title]) => {
    const list = people.filter((p) => (kind === '*' ? !KIND.slice(0, 2).some(([k]) => k === p.kind) : p.kind === kind));
    const byWork = new Map();
    for (const p of list) { const key = `${strip(p.basis)}|${p.source_url || ''}`; if (!byWork.has(key)) byWork.set(key, { basis: strip(p.basis), url: p.source_url, names: [] }); byWork.get(key).names.push(p.name); }
    return { kind, title, rows: [...byWork.values()] };
  }).filter((g) => g.rows.length);
  const failedUrls = new Set((state.results?.gate_failed_close || []).map((x) => x.opportunity.source_url));
  let dropped = 0;
  for (const g of groups) { const n = g.rows.length; g.rows = g.rows.filter((r) => !failedUrls.has(r.url)); dropped += n - g.rows.length; }
  const note = dropped ? `<p class="plain" style="margin-top:6px">${dropped === 1 ? 'One lead is' : `${dropped} leads are`} left out because ${dropped === 1 ? 'its' : 'their'} own listing failed diligence.</p>` : '';
  return groups.filter((g) => g.rows.length).map((g) => {
    const rows = g.rows.map((r) => `<div><b>${r.names.map(esc).join(', ')}</b> · ${esc(r.basis)} ${link(r.url, 'source')}</div>`).join('');
    return g.kind === '*' ? `<details><summary>${esc(g.title)} · ${g.rows.reduce((a, r) => a + r.names.length, 0)}</summary>${rows}</details>` : `<div class="kicker" style="margin:10px 0 2px;font-size:10px">${esc(g.title)}</div>${rows}`;
  }).join('') + note;
}

const LEVEL = { 'likely gap': 'dissent', 'partly covered': 'neutral', 'active elsewhere': 'concur' };

function paint() {
  const gaps = state.results.gaps || [];
  el.className = 'view';
  el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 06 · Allocation</div><h1>Unfilled mandates</h1>
    <p class="lede">Steps the mandate weights where little or no open work passes diligence. Each comes with the evidence that it is a gap, and draft terms of reference written by the tool as a starting point, not a recommendation to fund. People named are suggestions from public sources for the funder to check; no contact details are held.</p>
    ${gaps.length && !gaps.some((g) => g.private_talent?.connected) ? `<p class="small" style="margin-top:8px">${privMark()} Your talent pool is not connected. <a href="#/custody">Add your talent list</a> to see who in it matches each unfilled mandate; it stays on this machine.</p>` : ''}</div></div>
  ${gaps.length ? summaryHtml(gaps) : ''}
  ${gaps.length ? gaps.map((g, i) => `
  <article class="tor" id="gap-a${i}" aria-labelledby="gap-${i}">
    <div>
      <div class="ref">Unfilled mandate ${i + 1} · ${esc(g.template_name)}</div>
      ${excluded(g) ? `<div class="banner" style="margin:6px 0 10px"><b>Excluded by the mandate's constraints.</b> The funder ruled out this kind of work${state.session.funder.constraints?.text ? ` (“${esc(state.session.funder.constraints.text)}”)` : ''}; it is listed because the step is still unfilled, not as something to commission.</div>` : ''}
      <h2 id="gap-${i}">${esc(gapTitle(g))}</h2>
      <p class="doc-body" style="font-size:15px">${esc(g.what)}</p>
      <p class="small"><b>Why it is unfilled.</b> ${esc(whyGap(g))}${(() => { const n = state.results.shortlist.filter((x) => x.fit.paths.some((p) => p.template === g.template && p.step === g.step)).length; return n ? ` The pipeline does hold ${n} ${n === 1 ? 'opportunity' : 'opportunities'} on this step through other kinds of work; what is missing is ${esc(g.intervention_name.toLowerCase())}.` : ''; })()}</p>
      <div class="kicker" style="margin:14px 0 4px">Draft terms of reference</div>
      <ol>${g.first_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <dl class="facts"><dt>Indicative cost</dt><dd>${esc(g.cost)}</dd><dt>Who could do it</dt><dd>${esc(g.profile)}</dd><dt>Search</dt><dd><a href="#/pipeline/beyond/${encodeURIComponent(g.intervention_name.toLowerCase().split(/[ (]/).slice(0, 2).join(' '))}">Search every open listing for ${esc(g.intervention_name.toLowerCase())}</a></dd><dt>Supply now</dt><dd class="num">${g.supply_passing} open ${g.supply_passing === 1 ? 'option passes' : 'options pass'} diligence; ${g.supply_any} in all, counting those that fail</dd></dl>
      <div style="margin-top:14px" class="no-print"><button class="btn sm" type="button" data-rfp="${i}" aria-describedby="gap-${i}">${drafts[i] ? 'Redraft the request for proposals' : 'Draft a request for proposals'}</button></div>
      ${drafts[i] ? `<pre class="rfp"><b>${esc(drafts[i].title)}</b>\n\n${esc(drafts[i].body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</pre><p class="plain" style="margin-top:4px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${esc(String(drafts[i].method || '').replace(/^./, (c) => c.toUpperCase()))}. A draft for the committee to edit.</span><button class="btn sm no-print" type="button" data-copy="${i}">Copy text</button></p>` : ''}
    </div>
    <div>
      <div class="kicker" style="margin-bottom:6px">In the open pipeline</div>
      <p><span class="verdict ${g.supply_passing ? 'neutral' : 'dissent'}">${g.supply_passing ? 'thin' : 'unfilled'}</span> <span class="small">${g.supply_passing ? `${g.supply_passing} open ${g.supply_passing === 1 ? 'option passes' : 'options pass'} diligence for this exact kind of work on this step` : 'no open option that passes diligence does this kind of work on this step'}.</span></p>
      <div class="kicker" style="margin:12px 0 6px">Elsewhere: is it really a gap?</div>
      <p><span class="verdict ${LEVEL[g.gap_level] || 'neutral'}">${esc(g.gap_level || 'not checked')}</span></p>
      <p class="small">${esc(g.evidence_note || '')}${g.gap_level === 'partly covered' ? ' Recent grants and papers of the same kind mean others are working near this; the open question is whether any of it addresses this step.' : ''}</p>
      ${g.literature ? `${(g.literature.top_papers || []).length ? `<details class="small"><summary>${g.literature.top_papers.length} ${g.literature.top_papers.length === 1 ? 'paper matches' : 'papers match'} the literature search (keyword match: check relevance)</summary>${g.literature.top_papers.map((p) => `<div style="padding:4px 0">${link(p.url, `${p.title} (${p.year})`)}</div>`).join('')}</details>` : ''}
        ${g.literature.recent_grants?.n ? (() => { const ex = [...new Map((g.literature.recent_grants.examples || []).filter((x) => (x.amount || 0) >= 1000 && !/^manifund user [0-9a-f]+$/i.test(String(x.funder || '').trim())).map((x) => [`${String(x.name || '').trim().toLowerCase()}|${x.funder}|${x.amount}`, x])).values()]; return `<p class="small" style="margin-top:8px">${g.literature.recent_grants.n} recent public grants matched the same search, ${money(g.literature.recent_grants.total_usd)} in total${ex.length ? `, for example: ${ex.slice(0, 3).map((x) => `${link(x.url, x.name)} (${esc(x.funder)}, ${money(x.amount)})`).join('; ')}` : ''}.${ex.length < (g.literature.recent_grants.examples || []).length ? ' <span class="muted">Grants under $1k and from anonymous accounts are not listed.</span>' : ''}</p>`; })() : ''}
        ${g.literature.search_url ? `<p class="plain">${link(g.literature.search_url, 'The literature search on OpenAlex')}</p>` : ''}` : ''}
      <div class="kicker" style="margin:16px 0 6px">People and groups to consider</div>
      <p class="plain">Suggestions from public, professional sources for you to check. No contact details.</p>
      <div class="people">${peopleHtml(g.people)}</div>
      ${g.private_talent?.connected ? `<div class="kicker" style="margin:16px 0 6px">Your talent pool ${privMark()}</div>
      <p class="small">${g.private_talent.matches.length ? g.private_talent.matches.map((m) => `<b>${esc(m.name)}</b>${m.role ? ` (${esc(m.role)})` : ''} <span class="muted">matched on ${esc(m.evidence.join(', '))}</span>`).join('; ') : 'No matches in your list.'}</p>` : ''}
    </div>
  </article>`).join('') : '<div class="empty"><h3>No unfilled mandates</h3><p>Every step the mandate weights has open work that passes diligence.</p></div>'}`;
  $$('[data-gap]', el).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(`gap-a${a.dataset.gap}`); }));
  $$('[data-copy]', el).forEach((b) => b.addEventListener('click', async () => {
    const d = drafts[Number(b.dataset.copy)];
    try { await navigator.clipboard.writeText(`${d.title}\n\n${d.body}`); toast('Request for proposals copied.'); }
    catch { toast('Copying is blocked in this browser; select the text instead.'); }
  }));
  $$('[data-rfp]', el).forEach((b) => b.addEventListener('click', async () => {
    const i = Number(b.dataset.rfp);
    b.disabled = true; b.textContent = 'Drafting…';
    const sid0 = state.session.id;
    try { const d = await api(`/api/sessions/${sid0}/rfp`, { method: 'POST', body: { index: i } }); if (state.session?.id !== sid0) return; drafts[i] = d; if (location.hash.startsWith('#/unfilled')) paint(); }
    catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Draft a request for proposals'; }
  }));
}

export function update(what) {
  if (what === 'results') { render(el); return true; }
  return false;
}

// The engine's gap titles are templated ("Oversight methods that still work at “…”"); the committee names the kind of
// work and the step plainly instead.
export const gapTitle = (g) => `${g.intervention_name} for the step “${g.step_label}”`;

// The gaps at a glance, in the engine's order (most demand and least open supply first), so the eye goes to the one
// to commission first: no open option that passes diligence, and the least activity elsewhere.
export function summaryHtml(gaps, { links = true } = {}) {
  const elsewhere = (g) => {
    const rg = g.literature?.recent_grants;
    const papers = g.literature?.papers_total;
    return [rg?.n ? `${plural(rg.n, 'recent public grant')}${rg.total_usd ? ` (${money(rg.total_usd)})` : ''}` : '', papers != null ? plural(papers, 'recent paper') : ''].filter(Boolean).join(', ') || 'not checked';
  };
  const first = gaps.findIndex((g) => !g.supply_passing && !excluded(g));
  return `<section class="sec" style="margin-top:8px"><div class="sec-head"><span class="no">1</span><h2>At a glance</h2><span class="aside">Ordered by how much the mandate wants the work and how little the open market offers</span></div>
    <div class="table-wrap"><table class="ledger stack"><thead><tr><th>#</th><th>Kind of work and step</th><th>In the open pipeline</th><th>Elsewhere</th><th></th></tr></thead><tbody>
    ${gaps.map((g, i) => `<tr><td class="num">${i + 1}</td><td data-l="Kind of work"><b>${esc(g.intervention_name)}</b>${excluded(g) ? ' <span class="waived-tag">excluded by your constraints</span>' : ''}<span class="sub">${esc(g.step_label)} · ${esc(g.template_name)}</span></td>
      <td data-l="Open pipeline"><span class="verdict ${g.supply_passing ? 'neutral' : 'dissent'}">${g.supply_passing ? 'thin' : 'unfilled'}</span><span class="sub">${g.supply_passing ? `${plural(g.supply_passing, 'option passes', 'options pass')} diligence` : 'nothing passes diligence'}</span></td>
      <td data-l="Elsewhere">${esc(g.gap_level || 'not checked')}<span class="sub">${esc(elsewhere(g))}</span></td>
      <td>${i === first ? '<b>Commission first</b>' : ''}${links ? `${i === first ? '<br>' : ''}<a class="nowrap" href="#/unfilled" data-gap="${i}">Terms of reference</a>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    ${first >= 0 ? `<p class="small" style="margin-top:8px"><b>Why gap ${first + 1} first.</b> ${gaps.filter((g) => !g.supply_passing && !excluded(g)).length === 1 ? 'It is the only one' : `It ranks first of the ${gaps.filter((g) => !g.supply_passing && !excluded(g)).length}`} with nothing in the open pipeline that passes diligence, on a step the mandate weights${gaps[first].step_state === 'agree' ? ' and the funder accepted' : ''}. Activity elsewhere (${esc(gaps[first].gap_level || 'not checked')}) is a reason to check what that work already covers before commissioning, not a reason to skip it.</p>` : ''}
    <p class="plain" style="margin-top:6px">“Unfilled” means no open application that passes diligence does this kind of work on this step; “elsewhere” is what public grants and papers show others doing nearby. Terms of reference are starting points, not recommendations to fund.</p></section>`;
}

// The engine's reason a gap is unfilled, in plain English (counts of zero and one read naturally).
export const whyGap = (g) => String(g.why_gap || '').replace(/\b1 open options? that pass\b/, '1 open option that passes').replace(/\(1 including those that fail it\)/, '(1 including any that fail it)').replace(/^0 open options that pass the quality gate address\b/, 'No open option that passes the quality gate addresses').replace(/\(0 including those that fail it\)/, '(none, even counting those that fail it)');

// A gap whose kind of work the funder's constraints exclude ("no policy work"): still shown, never put first.
function excluded(g) {
  return (state.session?.funder?.constraints?.exclude_interventions || []).includes(g.intervention);
}
