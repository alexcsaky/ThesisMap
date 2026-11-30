// 08 Track record: how well the tool has judged. Back-test of the quality gate on historical Manifund grants,
// where funders overrode the tool, a blind comparison with experienced grantmakers, and a plain chat model.
// Every number comes from GET /api/eval; nothing here is computed beyond simple ratios of those counts.
import { $, esc, link, dateTime, plural, api, skeleton , decisionName, money, gateLabel } from '../util.js';
import { state, portfolio } from '../state.js';

let el = null;
let token = 0;
let ratingsMsg = '';

const pc = (x) => (x == null || isNaN(x) ? '—' : `${Math.round(x * 100)}%`);
const ciText = (g) => (g?.ci && g.ci[0] != null ? `${Math.round(g.ci[0] * 100)}–${Math.round(g.ci[1] * 100)}%` : '—');

export function render(root) {
  el = root;
  const my = ++token;
  el.className = 'view';
  el.innerHTML = `${headHtml()}${skeleton(8)}`;
  api('/api/eval').then((e) => { if (my === token && location.hash.startsWith('#/record')) paint(e); })
    .catch((err) => { if (my === token && location.hash.startsWith('#/record')) el.innerHTML = `${headHtml()}<div class="banner fail"><b>The track record could not be loaded.</b> ${esc(err.message)}</div>`; });
}

function headHtml(meta = '') {
  return `<div class="page-head"><div>
    <div class="kicker">Section 08 · Record</div>
    <h1>Track record</h1>
    <p class="lede">How well the tool has judged so far: the quality gate tested on grants whose outcome is known, where funders overrode it, how it compares with experienced grantmakers rating blind, and what a plain chat model suggests instead.</p>
    ${meta}
  </div></div>`;
}

function paint(e) {
  const b = e.backtest;
  el.innerHTML = `${headHtml(b ? `<div class="meta"><span>Back-test run ${esc(dateTime(b.generated_at))}</span>${b.meta?.window ? `<span>Projects created ${esc(dateTime(b.meta.window.from).split(',')[0])} to ${esc(dateTime(b.meta.window.to).split(',')[0])}</span>` : ''}</div>` : '')}
  ${backtestHtml(b)}
  ${overridesHtml(e.overrides)}
  ${blindHtml(e.blind_ratings || [])}
  ${ablationHtml(e.ablation)}`;
  wire();
}

// ---------- 1. back-test ----------
function groups(b) {
  const out = [];
  const add = (section, label, g) => { if (g && g.n) out.push({ section, label, g }); };
  add('Quality gate', 'Gate passes', b.by_gate?.pass);
  add('Quality gate', 'Gate fails', b.by_gate?.fail);
  add('Verified prior signal', 'Any verified prior signal', b.by_prior_signal?.yes);
  add('Verified prior signal', 'No verified prior signal', b.by_prior_signal?.no);
  for (const [k, v] of Object.entries(b.by_ask || {})) add('Minimum ask', `Minimum ask ${k}`, v);
  return out;
}

function sigSentence(b) {
  const p = b.significance?.by_gate;
  const pp = b.significance?.by_prior_signal;
  if (typeof p !== 'number') return '';
  const gp = b.by_gate?.pass, gf = b.by_gate?.fail;
  const diff = gp && gf ? `(${pc(gp.rate)} against ${pc(gf.rate)})` : '';
  const verdict = p < 0.05
    ? `<b>The difference between gate passes and gate fails ${esc(diff)} is statistically significant at the 5% level</b> (two-sided Fisher exact test, p = ${p.toFixed(3)}).`
    : `<b>The difference between gate passes and gate fails ${esc(diff)} is not statistically significant</b> (two-sided Fisher exact test, p = ${p.toFixed(2)}; the usual threshold is 0.05).`;
  const prior = typeof pp === 'number' ? ` For any verified prior signal against none, p = ${pp.toFixed(2)}${pp < 0.05 ? ', significant at the 5% level' : ', also not significant'}.` : '';
  return `<div class="banner ${p < 0.05 ? 'info' : ''} rec-sig">${verdict}${esc(prior)} ${p >= 0.05 ? 'The direction is consistent with the gate doing its job, but the sample is small: read it as indicative, not as proof.' : ''}${b.significance._note ? `<span class="small muted rec-signote">${esc(b.significance._note)}</span>` : ''}</div>`;
}

function chartHtml(rows, base) {
  const ticks = [0, 25, 50, 75, 100];
  let lastSec = null;
  const body = rows.map(({ section, label, g }) => {
    const lo = g.ci?.[0], hi = g.ci?.[1];
    const head = section !== lastSec ? `<div class="rec-chart-sec" role="presentation">${esc(section)}</div>` : '';
    lastSec = section;
    const tip = `${label}: ${pc(g.rate)} delivered (${g.delivered} of ${g.n}); 95% CI ${ciText(g)}`;
    return `${head}<div class="rec-row" title="${esc(tip)}">
      <div class="rec-lab">${esc(label)} <span class="muted tnum">n ${g.n}</span></div>
      <div class="ci" aria-hidden="true"><span class="track"></span>
        ${lo != null ? `<span class="rng" style="left:${(lo * 100).toFixed(1)}%;width:${((hi - lo) * 100).toFixed(1)}%"></span>` : ''}
        ${base != null ? `<span class="base" style="left:${(base * 100).toFixed(1)}%"></span>` : ''}
        ${g.rate != null ? `<span class="pt" style="left:calc(${(g.rate * 100).toFixed(1)}% - 1px)"></span>` : ''}</div>
      <div class="rec-val tnum"><b>${pc(g.rate)}</b> <span class="muted">${ciText(g)}</span></div>
    </div>`;
  }).join('');
  return `<figure class="rec-chart" aria-label="Delivery rate with 95% confidence interval by group; the same figures are in the table below">
    <div class="rec-row rec-axis" aria-hidden="true"><div class="rec-lab kicker">Group</div>
      <div class="rec-ticks">${ticks.map((t) => `<span style="left:${t}%">${t}%</span>`).join('')}</div><div class="rec-val kicker">Rate · 95% CI</div></div>
    ${body}
    <figcaption class="small muted">Bar: 95% confidence interval. Tick: observed delivery rate. Dashed line: base rate${base != null ? ` (${pc(base)})` : ''} across all labelled grants.</figcaption>
  </figure>`;
}

function tableHtml(rows) {
  return `<div class="table-wrap"><table class="ledger stack rec-table">
    <caption class="sr">Delivery rate by group, with counts and 95% confidence intervals</caption>
    <thead><tr><th scope="col">Group</th><th scope="col" class="r">Labelled</th><th scope="col" class="r">Delivered</th><th scope="col" class="r">No report</th><th scope="col" class="r">Delivery rate</th><th scope="col" class="r">95% CI</th><th scope="col" class="r">In progress</th></tr></thead>
    <tbody>${rows.map(({ label, g }) => `<tr>
      <td data-l="Group">${esc(label)}</td><td data-l="Labelled" class="r">${g.n}</td><td data-l="Delivered" class="r">${g.delivered ?? 0}</td>
      <td data-l="No report" class="r">${g.no_report ?? 0}</td><td data-l="Rate" class="r"><b>${pc(g.rate)}</b></td><td data-l="95% CI" class="r">${ciText(g)}</td>
      <td data-l="In progress" class="r">${g.in_progress_or_unclear ?? 0}</td></tr>`).join('')}</tbody></table></div>`;
}

function withinAskHtml(b) {
  const rows = Object.entries(b.by_gate_within_ask || {}).filter(([, v]) => v?.pass?.n || v?.fail?.n);
  if (!rows.length) return '';
  return `<details class="rec-details"><summary>Gate result within each minimum-ask band</summary>
    <div class="table-wrap"><table class="ledger stack">
    <thead><tr><th scope="col">Minimum ask</th><th scope="col" class="r">Gate passes</th><th scope="col" class="r">Gate fails</th></tr></thead>
    <tbody>${rows.map(([k, v]) => `<tr><td data-l="Ask">${esc(k)}</td>
      <td data-l="Passes" class="r">${pc(v.pass?.rate)} <span class="muted">(${v.pass?.delivered ?? 0}/${v.pass?.n ?? 0}; CI ${ciText(v.pass)})</span></td>
      <td data-l="Fails" class="r">${pc(v.fail?.rate)} <span class="muted">(${v.fail?.delivered ?? 0}/${v.fail?.n ?? 0}; CI ${ciText(v.fail)})</span></td></tr>`).join('')}</tbody></table></div>
    <p class="small muted">Very small groups: an interval running most of the way from 0% to 100% says the data cannot tell.</p></details>`;
}

function backtestHtml(b) {
  const head = '<div class="sec-head"><span class="no">1</span><h2 id="rec-bt">Back-test of the quality gate</h2><span class="aside">Historical Manifund AI safety grants</span></div>';
  if (!b) return `<section class="sec" aria-labelledby="rec-bt">${head}<div class="empty"><p>Not run yet: <code>node scripts/backtest.js</code>.</p></div></section>`;
  const c = b.counts || {};
  const known = (c.delivered ?? 0) + (c.no_report ?? 0);
  const base = known ? c.delivered / known : null;
  const gp = b.by_gate?.pass, gf = b.by_gate?.fail;
  const rows = groups(b);
  return `<section class="sec" aria-labelledby="rec-bt">${head}
    <p class="rec-intro">The gate was rebuilt with only the signals that existed when each project was created, then compared with whether the team later reported back. If the gate is useful, projects it passes should deliver more often than the base rate.</p>
    <div class="kpis">
      <div><div class="k">Base rate</div><div class="v">${pc(base)}</div><div class="s">${c.delivered ?? '—'} of ${known} funded grants with a known outcome delivered a report</div></div>
      <div><div class="k">Gate passes</div><div class="v">${pc(gp?.rate)}</div><div class="s">${gp?.delivered ?? 0} of ${gp?.n ?? 0} delivered · 95% CI ${ciText(gp)}</div></div>
      <div><div class="k">Gate fails</div><div class="v">${pc(gf?.rate)}</div><div class="s">${gf?.delivered ?? 0} of ${gf?.n ?? 0} delivered · 95% CI ${ciText(gf)}</div></div>
      <div><div class="k">Labelled grants</div><div class="v">${known}</div><div class="s">of ${c.funded_ai_safety_grants ?? '—'} funded; ${c.in_progress ?? 0} still in progress</div></div>
    </div>
    ${sigSentence(b)}
    ${untestedHtml(b, base)}
    <div class="tabs" role="tablist" aria-label="Back-test view">
      <button type="button" role="tab" id="rec-tab-chart" aria-selected="true" aria-controls="rec-pane-chart">Chart</button>
      <button type="button" role="tab" id="rec-tab-table" aria-selected="false" aria-controls="rec-pane-table" tabindex="-1">Table</button>
    </div>
    <div id="rec-pane-chart" role="tabpanel" aria-labelledby="rec-tab-chart">${chartHtml(rows, base)}</div>
    <div id="rec-pane-table" role="tabpanel" aria-labelledby="rec-tab-table" hidden>${tableHtml(rows)}</div>
    ${withinAskHtml(b)}
    <p class="small muted rec-counts">${c.funded_ai_safety_grants ?? '—'} funded AI safety grants: ${c.delivered ?? 0} delivered, ${c.no_report ?? 0} no report, ${c.in_progress ?? 0} in progress${c.unclear ? `, ${c.unclear} unclear` : ''}. Excluded: ${c.not_funded_excluded ?? 0} not funded, ${c.funded_non_grant_excluded ?? 0} prizes and impact certificates. Run ${esc(dateTime(b.generated_at))}.</p>
    <details class="rec-rule"><summary class="small"><b>How the outcome is labelled</b> (technical)</summary><p class="small muted">${esc(b.label_rule)}</p></details>
    ${b.limitations?.length ? `<details class="rec-details"><summary>Limitations (${b.limitations.length})</summary><ul class="rec-lims">${b.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}
  </section>`;
}

// ---------- 2. overrides ----------
function overridesHtml(o) {
  const head = '<div class="sec-head"><span class="no">2</span><h2 id="rec-ov">Where funders overrode the tool</h2><span class="aside">Real sessions only</span></div>';
  if (!o) return `<section class="sec" aria-labelledby="rec-ov">${head}<div class="empty"><p>No override data yet.</p></div></section>`;
  const rows = [
    ['Real sessions (demo persona excluded)', o.sessions],
    ...(o.sessions_with_first_read != null ? [['Sessions with a sealed first read', o.sessions_with_first_read]] : []),
    ['Decisions', `${o.decisions} <span class="muted">· ${o.fund} fund, ${o.maybe} hold, ${o.pass} decline</span>`],
    ["Funded options in the tool's top 5", o.fund_in_top5],
    ['Funded despite failing the quality gate', o.fund_gate_failed],
    ['Funded from outside the shortlist', o.fund_outside_shortlist],
    ['Passed on a top-3 option', o.pass_in_top3],
    ['Mean tool rank of funded options', o.mean_rank_funded ?? '—'],
    ['Mean tool rank of passed options', o.mean_rank_passed ?? '—'],
  ];
  if (!o.decisions) return `<section class="sec" aria-labelledby="rec-ov">${head}
    <div class="empty"><h3>No real decisions yet</h3><p>${o.sessions_with_first_read ?? 0} ${o.sessions_with_first_read === 1 ? 'funder has' : 'funders have'} signed a mandate on this machine (the demo funder and unfinished drafts are not counted), and none has minuted a decision yet. Once funders decide, this section shows where they followed the tool and where they overrode it, with their reasons in their own words.</p></div></section>`;
  return `<section class="sec" aria-labelledby="rec-ov">${head}
    ${o.caveat ? `<div class="banner">${esc(o.caveat)}</div>` : ''}
    <div class="rec-ov">
      <div class="table-wrap"><table class="ledger rec-ov-table"><caption class="sr">Override counts</caption><tbody>
        ${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td class="r tnum">${v}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="rec-notes"><div class="kicker">Funders' reasons, verbatim</div>
        ${o.notes?.length ? o.notes.map((n) => `<blockquote class="words sm">${esc(n.note)}<cite><span class="decided-tag ${esc(n.decision)}">${esc(decisionName(n.decision))}</span> on “${esc(n.title)}” · tool rank ${n.rank ?? '—'}</cite></blockquote>`).join('') : '<p class="empty-line">No reasons recorded yet.</p>'}
      </div>
    </div>
  </section>`;
}

// ---------- 3. blind comparison ----------
function blindHtml(list) {
  return `<section class="sec" aria-labelledby="rec-bl">
    <div class="sec-head"><span class="no">3</span><h2 id="rec-bl">Blind comparison with experienced grantmakers</h2><span class="aside">The key stays on this machine</span></div>
    <p class="rec-intro">Download options without any tool score, have a grantmaker rate them (would fund; can use the money well), then upload the sheet to see how far they agree with the quality gate and the fit ranking.</p>
    <div class="rec-blind-actions">
      <a class="btn" href="/api/eval/blind-set?n=20" download="thesismap-blind-set.csv">Download a blind set of 20 (CSV)</a>
      <label class="btn rec-file" for="up-ratings">Upload ratings (CSV)<input type="file" id="up-ratings" accept=".csv,text/csv" class="sr"></label>
      <span id="ratings-msg" class="small" role="status">${esc(ratingsMsg)}</span>
    </div>
    ${list.length ? `<div class="table-wrap"><table class="ledger stack"><caption class="sr">Imported blind ratings</caption>
      <thead><tr><th scope="col">Rater</th><th scope="col">Imported</th><th scope="col" class="r">Items</th><th scope="col" class="r">Rank agreement with fit</th><th scope="col" class="r">Agreement with the gate</th></tr></thead>
      <tbody>${list.map((r) => `<tr><td data-l="Rater">${esc(r.rater)}</td><td data-l="Imported">${esc(dateTime(r.at))}</td><td data-l="Items" class="r">${r.n}</td>
        <td data-l="Rank (fit)" class="r">${r.spearman_fit_vs_would_fund ?? '—'}<span class="sub">Spearman</span></td><td data-l="Gate" class="r">${pc(r.gate_agreement)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty-line">No ratings yet.</p>'}
  </section>`;
}

// ---------- 4. plain chat model ----------
function ablationHtml(a) {
  const head = '<div class="sec-head"><span class="no">4</span><h2 id="rec-ab">Against a plain chat model</h2><span class="aside">Same funder words, no library, no gate</span></div>';
  if (!a) return `<section class="sec" aria-labelledby="rec-ab">${head}<div class="empty"><p>Not run: needs a Claude key (<code>THESISMAP_ANTHROPIC_API_KEY</code>), then <code>node scripts/ablation.js</code>.</p></div></section>`;
  const res = a.results || [];
  return `<section class="sec" aria-labelledby="rec-ab">${head}
    <p class="rec-intro">${esc(a.note)}</p>
    <p class="small muted">Run ${esc(dateTime(a.generated_at))}${a.model ? ` · model ${esc(a.model)}` : ''}.</p>
    ${res.length ? `<div class="table-wrap"><table class="ledger stack"><caption class="sr">Chat model suggestions against ThesisMap</caption>
      <thead><tr><th scope="col">Session</th><th scope="col" class="r">Chat suggestions</th><th scope="col" class="r">Match an open listing</th><th scope="col" class="r">Of those, pass the gate</th><th scope="col" class="r">Overlap with shortlist</th><th scope="col" class="r">With a source link</th><th scope="col" class="r">ThesisMap pipeline</th></tr></thead>
      <tbody>${res.map((r) => `<tr><td data-l="Session">${r.persona ? 'Demo persona' : `<code>${esc(r.session)}</code>`}</td>
        <td data-l="Suggestions" class="r">${r.suggestions}</td><td data-l="Open listing" class="r">${r.matched_open_listing}</td><td data-l="Pass gate" class="r">${r.matched_and_pass_gate}</td>
        <td data-l="Overlap" class="r">${r.overlap_with_shortlist}</td>
        <td data-l="Source link" class="r">${r.with_source_link ?? '—'}${r.source_link_resolves != null ? `<span class="sub">${r.source_link_resolves} resolve</span>` : ''}</td>
        <td data-l="ThesisMap" class="r">${r.thesismap_shortlist ?? '—'} open listings<span class="sub">each an open listing that passed the gate, by construction; the like-for-like figure for the chat model is “Match an open listing”</span></td></tr>`).join('')}</tbody></table></div>
      ${res.map((r) => (r.rows?.length ? `<details class="rec-details"><summary>What the chat model suggested · ${r.persona ? 'demo persona' : esc(r.session)} (${plural(r.rows.length, 'suggestion')})</summary>
        <div class="table-wrap"><table class="ledger stack"><thead><tr><th scope="col">Suggestion</th><th scope="col">Its source</th><th scope="col">Open listing</th><th scope="col">Gate</th><th scope="col">In ThesisMap shortlist</th></tr></thead>
        <tbody>${r.rows.map((x) => `<tr><td data-l="Suggestion">${esc(x.name)}${x.organisation ? `<span class="sub">${esc(x.organisation)}</span>` : ''}</td>
          <td data-l="Source">${x.source_url ? link(x.source_url, hostOf(x.source_url)) : '<span class="muted">none</span>'}</td>
          <td data-l="Listing">${x.matched_listing ? link(x.matched_listing.url, x.matched_listing.title || 'matched listing') : '<span class="muted">none open</span>'}</td>
          <td data-l="Gate">${x.gate_passed == null ? '<span class="muted">—</span>' : x.gate_passed ? '<span class="st pass">pass</span>' : '<span class="st fail">fail</span>'}</td>
          <td data-l="Shortlist">${x.in_thesismap_shortlist ? 'yes' : '<span class="muted">no</span>'}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">A source link that resolves shows the organisation or paper exists, not that it is seeking funding now. The chat model's own descriptions are not shown as fact; a suggestion with no open listing may be real but is not currently seeking funding on these platforms.</p></details>` : '')).join('')}`
      : '<p class="empty-line">No results in the last run.</p>'}
  </section>`;
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

// ---------- wiring ----------
function wire() {
  const tabs = [$('#rec-tab-chart'), $('#rec-tab-table')].filter(Boolean);
  const select = (t) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; $(`#${x.getAttribute('aria-controls')}`).hidden = !on; });
    t.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); select(tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]); }
    });
  });
  const input = $('#up-ratings');
  input?.addEventListener('change', async () => {
    const f = input.files[0];
    if (!f) return;
    const msg = $('#ratings-msg');
    msg.textContent = 'Importing…';
    try {
      const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater: f.name } });
      ratingsMsg = r.error || `Imported ${plural(r.n, 'rating')} from ${f.name}.`;
    } catch (err) { ratingsMsg = `Import failed: ${err.message}`; }
    msg.textContent = ratingsMsg;
    setTimeout(() => { if (location.hash.startsWith('#/record') && $('#ratings-msg')) render(el); }, 800);
  });
}

// What the back-test does not test: the gate in use also passes small asks without a verified record (the small-ask
// waiver) and track records resting only on tool research. Say so, with the back-test's own figure for small asks
// that had no record, and how much of this session's allocation rests on those routes.
function untestedHtml(b, base) {
  const small = b.by_gate_within_ask?.['<10k']?.fail;
  const pf = state.results ? portfolio() : null;
  const routes = pf?.items?.filter((i) => { const it = state.results.shortlist.find((y) => y.id === i.id); const g = it && gateLabel(it.gate); return g && (g.cls === 'unknown' || g.basis === 'research'); }) || [];
  const amt = routes.reduce((a, i) => a + i.amount, 0);
  return `<div class="banner" style="margin-top:12px"><b>What this back-test does not cover.</b> It rebuilds the gate from verified records only. The gate in use also passes small asks (up to ${money(state.config?.gate?.small_ask_without_record_usd)}) with no verified record, and track records that rest only on tool research.${small?.n ? ` In the same history, small asks that failed the record-based gate delivered ${small.delivered} of ${small.n} (${pc(small.rate)}), against a base rate of ${pc(base)}: no better than average, so those passes rest on the small stake, not on evidence.` : ''}${pf && routes.length ? ` In this session's proposed allocation, ${money(amt)} of ${money(pf.allocated)} (${pc(amt / Math.max(1, pf.allocated))}) goes to ${plural(routes.length, 'grant')} that passed by those routes.` : ''}</div>`;
}
