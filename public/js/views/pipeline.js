// 03 Pipeline: the funnel from every open opportunity to the shortlist, a dense sortable table, and the
// alignment map from the funder's own words to options. Diligence (the gate) and alignment (fit) stay separate.
import { $, $$, esc, link, money, dateOnly, dateTime, pips, plural, skeleton, checkSummary, api, gateLabel , decisionName , refOnlyCount , weakMatch } from '../util.js';
import { firstPaperId, state, decisionFor, loadResults } from '../state.js';

let el = null;
let tab = 'table';
let sort = { key: 'rank', dir: 1 };
let filter = null; // { id, optIds, label }
let stage = 'all'; // committee stage filter
let sid = null; // session the view state belongs to
let fullOnly = false;
export const picked = new Set(); // opportunities ticked for side-by-side comparison (at most 4) // hide passes that rest only on the small-ask waiver
const beyond = { q: '', researched: null, rows: null, timer: null, seq: 0 }; // search across every open opportunity
const STAGES = [['all', 'All'], ['open', 'Under diligence'], ['maybe', 'Held for discussion'], ['fund', 'Funded'], ['pass', 'Declined']];
const stageOf = (id) => decisionFor(id)?.decision || 'open';

export function render(root, params) {
  el = root;
  if (sid !== state.session?.id) { if (sid !== null) picked.clear(); sid = state.session?.id; filter = null; stage = 'all'; fullOnly = false; }
  if (params[0] === 'map') tab = 'map';
  const anchor = ['policy', 'beyond'].includes(params[0]) ? params[0] : null;
  if (params[0] === 'beyond' && params[1] != null && params[1] !== beyond.q) { beyond.q = params[1]; beyond.researched = null; setTimeout(searchBeyond, 0); }
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 03 · Diligence</div><h1>Pipeline</h1></div></div>${state.resultsError ? `<div class="banner fail"><b>The pipeline could not be built.</b> ${esc(state.resultsError)}</div>` : skeleton(8)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  paint();
  if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }), 60);
}
export function update(what) {
  if (!el || !document.body.contains(el)) return false;
  if (what === 'decision' || what === 'results') { if (state.results) paint(); else render(el, []); return true; }
  return false;
}

export function verifiedCount(o) {
  const s = o.signals || {};
  // An import record (kind 'origin': where the listing came from) is verified provenance, not a track-record item.
  return [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].filter((v) => v.status === 'verified' && v.kind !== 'origin').length;
}
export const statedCount = (o) => (o.claims || []).filter((c) => c.text).length;
// Everything the applicant asserts that the papers mark "claimed by applicant": the application's own fields plus the
// statements tool research quoted from it to check. One definition for the pipeline, the papers and the comparison.
export const claimedCount = (x) => statedCount(x.opportunity) + (x.research?.claims?.claims?.length || 0);
const gateScore = (g) => (g.passed ? 1000 : 0) + (gateLabel(g).cls === 'pass' ? 100 : 0) + g.checks.filter((c) => c.result === 'pass').length;

function rows(list) {
  const R = state.results;
  const keyed = list.map((x) => ({ x, rank: R.shortlist.indexOf(x) + 1 || 100 + R.gate_failed_close.indexOf(x) }));
  const val = {
    rank: (r) => r.rank, ask: (r) => r.x.opportunity.amount?.min ?? r.x.opportunity.amount?.ideal ?? -1,
    dili: (r) => -gateScore(r.x.gate), fit: (r) => -r.x.fit.score, reps: (r) => -verifiedCount(r.x.opportunity) * 100 - (r.x.research?.claims?.tally?.supported || 0),
    closes: (r) => (r.x.opportunity.closes_at ? Date.parse(r.x.opportunity.closes_at) : 9e15), title: (r) => r.x.opportunity.title.toLowerCase(),
  }[sort.key];
  return keyed.sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir);
}

function th(key, label, cls = '') {
  // dili, fit and reps sort on negated values (best first), so dir 1 shows them descending.
  const up = ['dili', 'fit', 'reps'].includes(key) ? sort.dir === -1 : sort.dir === 1;
  const a = sort.key === key ? (up ? 'ascending' : 'descending') : 'none';
  return `<th class="${cls}" aria-sort="${a}"><button class="sort" type="button" data-sort="${key}">${label}</button></th>`;
}

function tableHtml(list, failed = false) {
  if (!list.length) return !failed && stage !== 'all' && !filter ? `<div class="empty"><h3>Nothing at this stage</h3><p>No opportunity in the pipeline is ${esc(({ open: 'under diligence', maybe: 'held for discussion', fund: 'funded', pass: 'declined' })[stage] || 'at this stage')} yet. Decisions are taken on each committee paper.</p></div>` : '<div class="empty"><h3>Nothing here</h3><p>No option in the pipeline connects to this part of the map. See the unfilled mandates for what the market does not offer.</p></div>';
  return `<div class="table-wrap"><table class="ledger stack pipe">
    <thead><tr><th class="pick-col"><span class="sr">Compare</span></th>${th('rank', '<span aria-hidden="true">#</span><span class="sr">Rank</span>')}${th('title', 'Opportunity')}${th('ask', 'Ask', 'r')}${th('dili', 'Diligence')}${th('fit', 'Mandate fit', 'r')}${th('reps', 'Represent&shy;ations')}${th('closes', 'Closes', 'col-closes')}<th>Decision</th></tr></thead>
    <tbody>${rows(list).map(({ x, rank }) => {
      const o = x.opportunity;
      const g = x.gate;
      const d = decisionFor(x.id);
      const t = x.research?.claims?.tally;
      const top = x.fit.paths[0];
      return `<tr${x.fallback ? ' class="fbrow"' : ''}>
        <td class="pick-col" data-l="Compare"><input type="checkbox" class="pick" data-pick="${esc(x.id)}" aria-label="Compare ${esc(o.title)}"${picked.has(x.id) ? ' checked' : ''}${!picked.has(x.id) && picked.size >= 4 ? ' disabled' : ''}></td>
        <td data-l="Rank"><span class="rank">${failed ? '—' : rank}</span></td>
        <td data-l="Opportunity"><a class="t-title" href="#/paper/${encodeURIComponent(x.id)}">${esc(o.title)}</a>
          <span class="sub">${esc(o.who?.org?.name || o.who?.name || 'Applicant not named')} · ${o.private ? '<span class="st priv">your data · local</span>' : esc(o.source_label)}${x.fallback ? ' · <b style="color:var(--fail)">possibly low quality, but the only close match</b>' : ''}</span><span class="sub closes-inline">${o.closes_at ? `Closes ${esc(dateOnly(o.closes_at))}` : 'No deadline'}</span></td>
        <td data-l="Ask" class="r num nowrap">${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? `<span class="sub">to ${money(o.amount.ideal)}</span>` : ''}</td>
        <td data-l="Diligence"><span class="dili">${pips(g.checks, g)} <span class="st ${gateLabel(g).cls}">${gateLabel(g).short}</span></span><span class="sub">${esc(checkSummary(g))}${g.little_public_record ? ' · little public record' : ''}</span></td>
        <td data-l="Mandate fit" class="r"><span class="score">${Math.round(x.fit.score * 100)}</span><span class="meter" aria-hidden="true"><i style="width:${Math.min(100, Math.round(x.fit.score * 100))}%"></i></span>${top ? `<span class="sub">Step: ${esc(top.step_label)}${weakMatch(top) ? ' · <span class="waived-tag" title="The match rests only on generic words such as benchmark or evals, or the applicant\'s own platform tags">weak match</span>' : ''}</span>` : ''}</td>
        <td data-l="Representations"><span class="num">${verifiedCount(o)} verified · ${claimedCount(x)} claimed</span><span class="sub">${!t ? 'not researched' : [t.supported ? `${t.supported} supported by research` : '', t['partly supported'] ? `${t['partly supported']} partly${refOnlyCount(x.research) ? ` (${refOnlyCount(x.research) === t['partly supported'] ? 'references only' : `${refOnlyCount(x.research)} references only`})` : ''}` : '', t.contradicted ? `<b style="color:var(--fail)">${t.contradicted} contradicted</b>` : ''].filter(Boolean).join(', ') || 'no claim confirmed by research'}</span></td>
        <td data-l="Closes" class="num nowrap col-closes">${o.closes_at ? esc(dateOnly(o.closes_at)) : '<span class="muted">no deadline</span>'}</td>
        <td data-l="Decision">${d ? `<span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span>${d.amount ? `<span class="sub num">${money(d.amount)}</span>` : ''}` : '<span class="muted">—</span>'}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function paint() {
  const R = state.results;
  const c = R.counts;
  const decided = (state.session.decisions || []).filter((d) => R.shortlist.some((x) => x.id === d.opportunity_id));
  const decidedIds = new Set(decided.map((d) => d.opportunity_id));
  const thr = state.config?.fit?.close_match_threshold;
  let list = R.shortlist;
  if (filter) list = list.filter((x) => filter.optIds.includes(x.id));
  const waivedN = list.filter((x) => gateLabel(x.gate).cls === 'unknown').length;
  if (fullOnly) list = list.filter((x) => gateLabel(x.gate).cls !== 'unknown');
  const stageCount = Object.fromEntries(STAGES.map(([k]) => [k, k === 'all' ? list.length : list.filter((x) => stageOf(x.id) === k).length]));
  if (stage !== 'all') list = list.filter((x) => stageOf(x.id) === stage);
  el.className = 'view wide';
  el.innerHTML = `
  <div class="page-head"><div><div class="kicker">Section 03 · Diligence</div><h1>Pipeline</h1>
    <p class="lede">Every open opportunity, screened against the mandate. Diligence, the quality gate, is a pass or fail on each check and comes first; fit to the mandate is scored separately. The two are never combined into one number.</p>
    <div class="meta"><span>Data as of ${esc(dateTime(R.data_as_of))}</span><span>Sources: Manifund and grantmaking.ai public APIs</span>${state.status?.private?.applications ? `<span>Plus ${state.status.private.applications} of your own applications (local)</span>` : ''}</div></div>
    <div class="actions"><button class="btn" type="button" id="pipe-csv">Export (CSV)</button><a class="btn" href="#/allocation">Allocation</a><a class="btn primary" href="#/paper/${encodeURIComponent(firstPaperId() || '')}">Read the best-evidenced paper</a></div></div>
  <div class="funnel six">
    <div><div class="k">Screened</div><div class="v">${c.total}</div><div class="l">open opportunities considered</div></div>
    <div><div class="k">Within constraints</div><div class="v">${c.total - c.excluded}</div><div class="l">${c.excluded ? `${c.excluded} excluded by your constraints` : (state.session.funder.constraints?.applied || []).length ? `<span title="${esc(state.session.funder.constraints.applied.join('; '))}">none excluded by your ${state.session.funder.constraints.applied.length === 1 ? 'constraint' : `${state.session.funder.constraints.applied.length} constraints`}</span>` : 'no constraints set'}</div></div>
    <div><div class="k">Close to mandate</div><div class="v">${c.close_matches}</div><div class="l">mandate fit ${thr != null ? `${Math.round(thr * 100)} or more` : 'above the threshold'}</div></div>
    <div><div class="k">Pass diligence</div><div class="v">${c.passing_close}</div><div class="l">of the close matches pass diligence${R.shortlist.some((x) => gateLabel(x.gate).cls === 'unknown') ? ', some by the small-ask waiver' : ''}</div></div>
    <div><div class="k">In pipeline</div><div class="v">${R.shortlist.length}</div><div class="l">${R.fallback_used ? 'closest fits, flagged' : `the ${R.shortlist.length} best fits of those passing${state.config?.shortlist?.max_options === R.shortlist.length ? ', the pipeline\'s limit' : ''}`}</div></div>
    <div><div class="k">Decided</div><div class="v">${decidedIds.size}</div><div class="l">${decidedIds.size ? 'recorded in the minutes' : 'decisions are taken on each paper'}</div></div>
  </div>
  ${R.fallback_used ? '<div class="banner fail"><b>No option that fits passed diligence.</b> These are the closest fits, flagged: possibly low quality, but the only close matches. Read each diligence checklist before relying on any of them.</div>' : ''}
  <div class="tabs" role="group" aria-label="Pipeline views">
    <button type="button" data-tab="table" aria-pressed="${tab === 'table'}">Pipeline table</button>
    <button type="button" data-tab="map" aria-pressed="${tab === 'map'}">Mandate map</button>
  </div>
  ${filter ? `<div class="banner info" style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><span>Showing opportunities connected to ${esc(filter.label)}.</span><button class="btn sm" type="button" id="fclear">Show the whole pipeline</button></div>` : ''}
  ${tab === 'map' ? `<p class="plain" style="margin-bottom:10px">From the funder's own words, through the threat models and their steps, to the opportunities. The top ${state.results.map.nodes.filter((n) => n.kind === 'option').length} of the pipeline are drawn. Each opportunity is drawn on its strongest path; point at a box to trace all its paths, select it to filter the pipeline. <b>Dashed steps</b> are where the mandate departs from the consensus view${R.map.nodes.some((n) => n.kind === 'option' && (n.fallback || !n.passed)) ? '; <b>dashed red options</b> failed diligence' : ''}.</p><div class="map-box" id="map" tabindex="0" role="region" aria-label="Mandate map; scrolls sideways on small screens"></div><div style="height:24px"></div>` : ''}
  <div class="stage-row"><div class="stages" role="group" aria-label="Committee stage">${STAGES.map(([k, t]) => `<button type="button" data-stage="${k}" aria-pressed="${stage === k}"><span>${esc(t)}</span><b class="num">${stageCount[k]}</b></button>`).join('')}</div>
    <span class="compare-bar">${picked.size ? `<button type="button" class="btn sm primary" id="compare-go"${picked.size < 2 ? ' disabled' : ''}>Compare ${picked.size}${picked.size < 2 ? ' (tick one more)' : ''}</button><button type="button" class="quiet" id="compare-clear">Clear</button>` : '<span class="plain">Tick up to four rows to compare them side by side.</span>'}</span>
    ${waivedN || fullOnly ? `<button type="button" class="btn sm" id="full-only" aria-pressed="${fullOnly}">Full diligence only${fullOnly ? '' : ` · hide ${waivedN} waived`}</button>` : ''}</div>
  <div class="sec-head" style="margin-top:${tab === 'map' ? 8 : 0}px"><span class="no">1</span><h2>In the pipeline</h2><span class="aside">${plural(list.length, 'opportunity', 'opportunities')}${filter ? ' (filtered)' : ''}${fullOnly ? ', full diligence only' : ''} · sorted by ${esc({ rank: 'rank', title: 'name', ask: 'ask', dili: 'diligence', fit: 'mandate fit', reps: 'representations', closes: 'closing date' }[sort.key])}</span></div>
  ${tableHtml(list)}
  <section class="sec"><div class="sec-head"><span class="no">2</span><h2>Failed diligence</h2><span class="aside">Close to the mandate, but at least one check failed</span></div>
    <p class="plain">Shown so the gate can be second-guessed. Open a paper to see which check failed and why.${(() => { const all = (c.close_matches || 0) - (c.passing_close || 0); return all > R.gate_failed_close.length ? ` These are the ${R.gate_failed_close.length} best fits of the ${all} close matches that failed; search section 4 for the rest.` : ''; })()}</p>
    ${R.gate_failed_close.length ? tableHtml(R.gate_failed_close, true) : '<p class="empty-line">None: every close match passed diligence.</p>'}</section>
  ${policyHtml()}
  <section class="sec" id="beyond"><div class="sec-head"><span class="no">4</span><h2>Beyond the pipeline</h2><span class="aside">Any open opportunity, ranked against this mandate</span></div>
    <p class="plain">Search all ${c.total} open opportunities and open a committee paper for any of them. Its diligence and fit are computed against this mandate, and a decision on it is minuted as outside the shortlist.</p>
    <div class="search-row"><label class="sr" for="opp-q">Search open opportunities</label><input type="search" id="opp-q" placeholder="Search titles, organisations, applicants…" value="${esc(beyond.q)}" autocomplete="off">
      <button type="button" class="btn sm" id="opp-claude" aria-pressed="${beyond.researched === 'claude'}">Researched with Claude</button></div>
    <div id="opp-results" aria-live="polite">${beyondHtml()}</div></section>`;
  $$('[data-sort]', el).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.sort; const inFailed = !!b.closest('.sec'); sort = { key: k, dir: sort.key === k ? -sort.dir : 1 }; paint(); $$(`[data-sort="${k}"]`, el)[inFailed ? 1 : 0]?.focus({ preventScroll: true }); }));
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; paint(); $(`[data-tab="${tab}"]`, el)?.focus({ preventScroll: true }); }));
  // Whole rows open the paper; the title link stays the keyboard and screen-reader route.
  $$('table.pipe tbody tr', el).forEach((tr) => tr.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, .pick-col') || window.getSelection()?.toString()) return;
    const a = tr.querySelector('a.t-title');
    if (a) location.hash = a.getAttribute('href');
  }));
  $('#opp-q', el)?.addEventListener('input', (e) => { beyond.q = e.target.value; clearTimeout(beyond.timer); beyond.timer = setTimeout(searchBeyond, 220); });
  $('#opp-claude', el)?.addEventListener('click', (e) => { beyond.researched = beyond.researched === 'claude' ? null : 'claude'; e.currentTarget.setAttribute('aria-pressed', String(beyond.researched === 'claude')); searchBeyond(); });
  $('#pipe-csv', el)?.addEventListener('click', exportCsv);
  $$('[data-pick]', el).forEach((cb) => cb.addEventListener('change', () => {
    if (cb.checked) picked.add(cb.dataset.pick); else picked.delete(cb.dataset.pick);
    const keep = cb.dataset.pick;
    paint();
    $(`[data-pick="${CSS.escape(keep)}"]`, el)?.focus({ preventScroll: true });
  }));
  $('#compare-go', el)?.addEventListener('click', () => { location.hash = `#/compare/${[...picked].map(encodeURIComponent).join(',')}`; });
  $('#compare-clear', el)?.addEventListener('click', () => { picked.clear(); paint(); });
  $('#full-only', el)?.addEventListener('click', () => { fullOnly = !fullOnly; paint(); $('#full-only', el)?.focus({ preventScroll: true }); });
  $$('[data-stage]', el).forEach((b) => b.addEventListener('click', () => { stage = b.dataset.stage; paint(); $(`[data-stage="${stage}"]`, el)?.focus({ preventScroll: true }); }));
  $('#fclear')?.addEventListener('click', () => { filter = null; paint(); $('[data-tab="table"]', el)?.focus({ preventScroll: true }); });
  if (tab === 'map') drawMap(R.map);
}

// ---------- export: the pipeline and the declined close fits as a spreadsheet ----------
function exportCsv() {
  const R = state.results;
  // Applicant text is untrusted: a leading = + - @ would run as a formula in a spreadsheet, so it is quoted.
  const cell = (v) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['list', 'rank', 'title', 'applicant', 'source', 'url', 'ask_min_usd', 'ask_ideal_usd', 'diligence', 'checks', 'mandate_fit', 'top_step', 'verified_records', 'applicant_claims', 'research_supported', 'research_partly', 'research_contradicted', 'closes', 'decision', 'decision_amount_usd', 'decision_reason'];
  const rows = [...R.shortlist.map((x, i) => ['pipeline', i + 1, x]), ...R.gate_failed_close.map((x) => ['failed diligence', '', x])].map(([list, rank, x]) => {
    const o = x.opportunity; const t = x.research?.claims?.tally || {}; const d = decisionFor(x.id);
    return [list, rank, o.title, o.who?.org?.name || o.who?.name || '', o.source_label, o.source_url, o.amount?.min ?? '', o.amount?.ideal ?? '', gateLabel(x.gate).short, checkSummary(x.gate), Math.round(x.fit.score * 100), x.fit.paths[0]?.step_label || '', verifiedCount(o), claimedCount(x), t.supported ?? '', t['partly supported'] ?? '', t.contradicted ?? '', o.closes_at ? o.closes_at.slice(0, 10) : '', d?.decision || '', d?.amount ?? '', d?.note || ''];
  });
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `thesismap-pipeline-${state.session.id}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- the diligence policy, read live from config/ranking.json ----------
function policyHtml() {
  const g = state.config?.gate;
  if (!g) return '';
  const on = g.track_record_signals || {};
  const signals = [
    on.verified_prior_grant && `a verified earlier grant of at least ${money(g.min_prior_grant_usd)}`,
    on.platform_donations && `at least ${money(g.min_platform_donations_usd)} already moved to the team on a funding platform`,
    on.public_endorsement && 'a public, named endorsement',
    on.reliability_score && `an external reliability score of ${g.reliability_min_score} or more`,
    on.research_supported_claim && 'a claim supported by tool research',
    on.delivered_past_project && 'an earlier funded project that reported back',
  ].filter(Boolean);
  const r = g.research || {};
  const rows = [
    ['Ask stated', g.require_ask_specified ? 'The listing must state what it asks for.' : 'Not required.'],
    ['Ask without a record', `A team with no verified funding record may ask for up to ${money(g.max_ask_without_verified_record_usd)}.`],
    ['Ask with a record', `A team with a record may ask for up to ${g.max_ask_to_largest_verified_funding_ratio} times its largest verified funding.`],
    ['Track record', `At least ${g.min_verified_track_record_signals} track-record ${g.min_verified_track_record_signals === 1 ? 'signal' : 'signals'}: ${signals.join('; ')}. A claim supported by tool research counts as a signal but is a research finding, not a verified record.`],
    ['Small-ask waiver', g.small_ask_without_record_usd ? `Minimum asks of ${money(g.small_ask_without_record_usd)} or less pass the track-record check without a record. Shown as “passed with waiver”: nothing about the team has been verified.` : 'Off.'],
    ['Undecided checks', `A check that cannot be decided counts as ${esc(g.unknown_is === 'fail' ? 'a fail' : g.unknown_is)}.`],
    ['Research checks', [r.delivery_check && `where earlier funded projects exist, at least ${Math.round((r.min_delivery_rate ?? 0) * 100)}% must have reported back`, r.contradicted_claims_fail && `a claim contradicted by research fails the option${r.contradicted_claims_fail === 'llm_only' ? ' (research run with Claude only)' : ''}`, r.review_in_gate && `the reviewer panel's median must be at least ${r.min_review_median} of 5${r.review_in_gate === 'llm_only' ? ' (Claude only)' : ''}`].filter(Boolean).join('; ').replace(/^./, (ch) => ch.toUpperCase()) + '.'],
  ];
  return `<section class="sec" id="policy"><div class="sec-head"><span class="no">3</span><h2>Diligence policy</h2><span class="aside">The rules every opportunity is held to</span></div>
    <p class="plain">Quality is a gate, not a weight: an opportunity passes only if no applicable check fails, and only then is its fit to the mandate considered. These are the settings in force now, read from <code>config/ranking.json</code>; section 08 tests how this policy would have done on past grants.</p>
    <div class="table-wrap"><table class="ledger stack"><tbody>${rows.map(([k, v], i) => `<tr><td data-l="Rule" class="policy-rule"><span class="rank" style="margin-right:8px">${i + 1}</span><b>${esc(k)}</b></td><td data-l="Setting">${v}</td></tr>`).join('')}</tbody></table></div></section>`;
}

// ---------- beyond the pipeline: search every open opportunity ----------
async function searchBeyond() {
  const my = ++beyond.seq;
  if (!beyond.q.trim() && !beyond.researched) { beyond.rows = null; } else {
    try {
      const qs = new URLSearchParams({ q: beyond.q.trim(), limit: '20', ...(beyond.researched ? { researched: beyond.researched } : {}) });
      const rows = (await api(`/api/opportunities?${qs}`)).results;
      if (my !== beyond.seq) return;
      beyond.rows = rows;
    } catch { if (my !== beyond.seq) return; beyond.rows = []; }
  }
  const box = $('#opp-results');
  if (box) box.innerHTML = beyondHtml();
}
function beyondHtml() {
  if (beyond.rows == null) return '<p class="empty-line">Type to search, or show the applications researched with Claude: their representations were checked against the web, with sources.</p>';
  if (!beyond.rows.length) return '<p class="empty-line">No open opportunity matches.</p>';
  const R = state.results;
  return `<div class="table-wrap"><table class="ledger stack"><thead><tr><th>Opportunity</th><th class="r">Ask</th><th>Research</th><th>Place</th></tr></thead><tbody>${beyond.rows.map((o) => {
    const i = R.shortlist.findIndex((x) => x.id === o.id);
    const failed = R.gate_failed_close.some((x) => x.id === o.id);
    return `<tr><td data-l="Opportunity"><a class="t-title" href="#/paper/${encodeURIComponent(o.id)}">${esc(o.title)}</a><span class="sub">${esc(o.org || 'Applicant not named')} · ${esc(o.source_label)}</span></td>
      <td data-l="Ask" class="r num nowrap">${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? `<span class="sub">to ${money(o.amount.ideal)}</span>` : ''}</td>
      <td data-l="Research">${o.researched === 'claude' ? '<span class="st researched">with Claude</span>' : o.researched === 'rules' ? '<span class="muted">rules only</span>' : '<span class="muted">not run</span>'}</td>
      <td data-l="Place">${i >= 0 ? `in the pipeline, ${i + 1} of ${R.shortlist.length}` : failed ? 'failed diligence' : '<span class="muted">outside the pipeline</span>'}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

// ---------- alignment map: four columns, stacked boxes, cubic edges ----------
function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  return lines;
}
function drawMap(map) {
  const box = $('#map');
  if (!map.nodes.length) { box.innerHTML = '<p class="empty-line" style="padding:16px">No map yet.</p>'; return; }
  const COLS = [{ x: 8, w: 236, title: "The funder's words" }, { x: 290, w: 170, title: 'Threat models' }, { x: 506, w: 196, title: 'Steps' }, { x: 748, w: 252, title: 'Opportunities' }];
  const maxLines = [Infinity, 3, 3, 3], chars = [38, 25, 29, 38];
  const ys = [36, 36, 36, 36], pos = {};
  // Words with no path to a threat model (for example a bare "It doesn't differ.") add nothing to the map.
  const linked = new Set(map.edges.flatMap((e) => [e.from, e.to]));
  for (const n of [...map.nodes].filter((x) => x.kind !== 'belief' || (linked.has(x.id) && !(x.statement_kind === 'crux' && /^it doesn.t differ\.?$/i.test(x.text.trim())))).sort((a, b) => a.col - b.col)) {
    const c = n.col;
    const label = n.kind === 'belief' ? `“${n.text}”` : n.kind === 'option' ? `${n.rank}. ${n.text}` : n.text;
    let lines = wrap(label, chars[c]);
    if (lines.length > maxLines[c]) { lines = lines.slice(0, maxLines[c]); lines[lines.length - 1] += ' …'; }
    const h = 14 + lines.length * 15;
    pos[n.id] = { x: COLS[c].x, y: ys[c], w: COLS[c].w, h, lines, n };
    ys[c] += h + (n.kind === 'step' ? 6 : 12);
  }
  const H = Math.max(...ys) + 10, W = 1008;
  let svg = `<svg width="100%" style="min-width:${W}px" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map from the funder's words to opportunities">`;
  COLS.forEach((c) => { svg += `<text class="colhead" x="${c.x}" y="18">${esc(c.title.toUpperCase())}</text>`; });
  // Each opportunity's strongest path is drawn; its other paths appear when a box is traced or selected.
  const best = {};
  map.edges.forEach((e, i) => { if (e.to.startsWith('o:') && (best[e.to] == null || (e.weight || 0) > (map.edges[best[e.to]].weight || 0))) best[e.to] = i; });
  map.edges.forEach((e, i) => {
    const a = pos[e.from], b = pos[e.to];
    if (!a || !b) return;
    const secondary = e.to.startsWith('o:') && best[e.to] !== i;
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
    svg += `<path class="edge${secondary ? ' minor' : ''}" data-i="${i}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"><title>${esc(e.intervention ? `via ${e.intervention}` : e.phrases ? `matched on: ${e.phrases.join(', ')}` : e.kind)}</title></path>`;
  });
  for (const p of Object.values(pos)) {
    const n = p.n;
    const cls = ['node', n.kind, n.state || '', n.fallback || (n.kind === 'option' && !n.passed) ? 'fb' : ''].join(' ');
    const tip = n.kind === 'step' ? `${n.description || n.text}\nThe funder's position: ${n.state}${n.reasoning ? ` (${n.reasoning})` : ''}` : n.kind === 'template' ? `${n.one_line}\nStatus: ${n.status}` : n.text;
    svg += `<g class="${esc(cls)}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(`${n.kind}: ${n.text}`.slice(0, 160))}"><title>${esc(tip)}</title><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2"/>`;
    p.lines.forEach((l, k) => { svg += `<text x="${p.x + 9}" y="${p.y + 19 + k * 15}">${esc(l)}</text>`; });
    svg += '</g>';
  }
  box.innerHTML = svg + '</svg>';
  if (filter) highlight(filter.id);
  const clearHl = () => { box.classList.remove('filtering'); $$('.hl,.sel', box).forEach((n) => n.classList.remove('hl', 'sel')); };
  $$('.node', box).forEach((g) => {
    // Hover (or keyboard focus) traces a box's paths without filtering; click filters the pipeline.
    g.addEventListener('mouseenter', () => highlight(g.dataset.id));
    g.addEventListener('focus', () => highlight(g.dataset.id));
    const back = () => { if (filter) highlight(filter.id); else clearHl(); };
    g.addEventListener('mouseleave', back);
    g.addEventListener('blur', back);
    const act = () => select(g.dataset.id);
    g.addEventListener('click', act);
    g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(); } });
  });
}
function connected(id) {
  const { edges } = state.results.map;
  const nodes = new Set([id]), es = new Set();
  for (const dir of ['down', 'up']) {
    const frontier = [id], seenN = new Set([id]);
    while (frontier.length) {
      const cur = frontier.pop();
      edges.forEach((e, i) => {
        const [from, to] = dir === 'down' ? [e.from, e.to] : [e.to, e.from];
        if (from === cur && !seenN.has(to)) { seenN.add(to); nodes.add(to); es.add(i); frontier.push(to); } else if (from === cur) es.add(i);
      });
    }
  }
  return { nodes, edges: es };
}
function highlight(id) {
  const box = $('#map');
  const c = connected(id);
  box.classList.add('filtering');
  $$('.node', box).forEach((g) => { g.classList.toggle('hl', c.nodes.has(g.dataset.id)); g.classList.toggle('sel', g.dataset.id === id); });
  $$('path.edge', box).forEach((p) => p.classList.toggle('hl', c.edges.has(Number(p.dataset.i))));
  return c;
}
function select(id) {
  if (filter?.id === id) { filter = null; paint(); $(`#map .node[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); return; }
  const c = connected(id);
  const node = state.results.map.nodes.find((n) => n.id === id);
  filter = { id, optIds: [...c.nodes].filter((n) => n.startsWith('o:')).map((n) => n.slice(2)), label: node.kind === 'belief' ? `the funder's words “${node.text.slice(0, 70)}${node.text.length > 70 ? '…' : ''}”` : `the ${node.kind} “${node.text}”` };
  paint();
  $(`#map .node[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
