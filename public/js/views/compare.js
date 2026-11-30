// 04 Comparison: two to four opportunities side by side, as a tear sheet. Diligence and fit stay in separate
// groups; representations keep their statuses; nothing is combined into a single score.
import { $, esc, link, money, pct, dateOnly, skeleton, checkState, gateLabel, CHECK_MARK, VERDICT_LABEL, decisionName , reasonText, refOnlyCount } from '../util.js';
import { state, portfolio, findItem, fetchItem, loadResults, rankOf, decisionFor } from '../state.js';
import { verifiedCount, claimedCount } from './pipeline.js';

const tried = new Set(); // fetched once per session, never in a loop

export function render(el, params) {
  el.className = 'view wide';
  const ids = String(params[0] || '').split(',').map((x) => decodeURIComponent(x)).filter(Boolean).slice(0, 4);
  const head = `<div class="page-head"><div><div class="kicker">Section 04 · Committee papers</div><h1>Side-by-side comparison</h1>
    <p class="lede">The opportunities ticked in the pipeline, on one sheet. Diligence and fit to the mandate are kept in separate groups, and every representation keeps its status.</p></div>
    <div class="actions"><button class="btn" type="button" id="print-cmp">Print</button><a class="btn" href="#/pipeline">Back to the pipeline</a></div></div>`;
  if (!state.results) {
    el.innerHTML = head + (state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(8));
    if (!state.resultsError) loadResults();
    return;
  }
  if (ids.length < 2) {
    el.innerHTML = `${head}<div class="empty"><h3>Choose at least two</h3><p>Tick two to four rows in the pipeline table, then press Compare.</p><a class="btn" href="#/pipeline">Open the pipeline</a></div>`;
    return;
  }
  const key = (id) => `${state.session.id}:${id}`;
  const missing = ids.filter((id) => !findItem(id) && !tried.has(key(id)));
  if (missing.length) {
    missing.forEach((id) => tried.add(key(id)));
    el.innerHTML = head + skeleton(8);
    const asked = location.hash;
    Promise.allSettled(missing.map((id) => fetchItem(id))).then(() => { if (location.hash === asked) render(el, params); });
    return;
  }
  const items = ids.map(findItem).filter(Boolean);
  if (items.length < 2) { el.innerHTML = `${head}<div class="empty"><h3>Not enough to compare</h3><p>Some of these opportunities are no longer listed.</p><a class="btn" href="#/pipeline">Open the pipeline</a></div>`; return; }
  const sens = state.results.sensitivity;
  const pf = portfolio();
  const row = (label, cells, cls = '') => `<tr class="${cls}"><th scope="row">${esc(label)}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const grp = (label) => `<tr class="grp"><th colspan="${items.length + 1}" scope="rowgroup">${esc(label)}</th></tr>`;
  const bestIdx = (vals, hi = true) => { const v = vals.map((x) => (x == null ? null : x)); const m = hi ? Math.max(...v.filter((x) => x != null)) : Math.min(...v.filter((x) => x != null)); return v.map((x) => x != null && x === m && v.filter((y) => y === m).length < v.length); };

  const checkIds = [...new Map(items.flatMap((x) => x.gate.checks.map((c) => [c.id, c.id === 'track' ? 'Track record' : c.id === 'absorb' ? 'Ask against funding handled before' : c.label]))).entries()];
  const fits = items.map((x) => Math.round(x.fit.score * 100));
  const fitBest = bestIdx(fits);
  const ver = items.map((x) => verifiedCount(x.opportunity));
  const verBest = bestIdx(ver);
  const holds = items.map((x) => { const ch = sens?.items?.[x.id] || x.sensitivity?.changes; return ch ? ch.filter((c) => !c.weakens).length : null; });
  const holdsBest = bestIdx(holds);

  const table = `<div class="table-wrap" tabindex="0" role="region" aria-label="Comparison table; scrolls sideways on small screens"><table class="cmp" style="min-width:${150 + 210 * items.length}px">
    <thead><tr><th scope="col"><span class="sr">Item</span></th>${items.map((x) => `<th scope="col"><a href="#/paper/${encodeURIComponent(x.id)}">${esc(x.opportunity.title)}</a><span class="sub" style="font:400 12px/1.4 var(--sans)">${esc(x.opportunity.who?.org?.name || x.opportunity.who?.name || 'Applicant not named')} · ${esc(x.opportunity.source_label)}${rankOf(x.id) ? ` · pipeline ${rankOf(x.id)}` : ''}</span></th>`).join('')}</tr></thead>
    <tbody>
      ${row('Ask', items.map((x) => `<span class="num">${money(x.opportunity.amount?.min)}${x.opportunity.amount?.ideal && x.opportunity.amount.ideal !== x.opportunity.amount.min ? ` to ${money(x.opportunity.amount.ideal)}` : ''}</span>${x.opportunity.closes_at ? `<span class="sub">closes ${esc(dateOnly(x.opportunity.closes_at))}</span>` : ''}`))}
      ${grp('Due diligence')}
      ${row('Result', items.map((x) => { const g = gateLabel(x.gate); return `<span class="st ${g.cls}">${esc(g.short)}</span>`; }))}
      ${checkIds.map(([id, label]) => row(label, items.map((x) => { const c = x.gate.checks.find((k) => k.id === id); if (!c) return '<span class="muted">—</span>'; const st = checkState(c, x.gate); return `<span style="display:inline-flex;gap:6px;align-items:flex-start">${CHECK_MARK[st] || ''}<span class="small">${esc(reasonText(c))}</span></span>`; }))).join('')}
      ${grp('Fit to the mandate')}
      ${row('Mandate fit', items.map((x, i) => `<span class="score${fitBest[i] ? ' best' : ''}">${fits[i]}</span> <span class="muted">/ 100</span>`))}
      ${row('Strongest path', items.map((x) => { const p = x.fit.paths[0]; return p ? `${esc(p.step_label)}<span class="sub">${esc(p.template_name)} · ${esc(p.intervention_name)}</span>` : '<span class="muted">none</span>'; }))}
      ${row('Ask against your ticket', items.map((x) => { const a = x.opportunity.amount || {}; const r = a.min && a.ideal && a.ideal !== a.min ? `${money(a.min)} to ${money(a.ideal)}` : a.min || a.ideal ? money(a.min || a.ideal) : 'not stated'; const lo = state.session.funder?.money?.typical_grant?.low; const max = Math.max(a.ideal || 0, a.min || 0); return `<span class="num">${r}</span><span class="sub">${esc(x.fit.size_reason)}${lo && max && max < lo ? ` The whole ask is below your smallest grant (${money(lo)}).` : ''}</span>`; }))}
      ${row('If a belief is wrong', items.map((x, i) => { const ch = sens?.items?.[x.id] || x.sensitivity?.changes; if (!ch) return '<span class="muted">—</span>'; const worst = Math.min(...ch.map((c) => Math.round(c.to * 100) - Math.round(c.from * 100))); return `<span class="${holdsBest[i] ? 'best' : ''}">holds in ${holds[i]} of ${ch.length}</span><span class="sub">largest fall ${worst < 0 ? `${-worst} points` : 'none'}</span>`; }))}
      ${grp('Representations')}
      ${row('Verified records', items.map((x, i) => `<span class="num${verBest[i] ? ' best' : ''}">${ver[i]}</span><span class="sub">platform records</span>`))}
      ${row('Claimed by applicant', items.map((x) => `<span class="num">${claimedCount(x)}</span>${x.research?.claims?.claims?.length ? `<span class="sub">${x.research.claims.claims.length} checked by tool research</span>` : ''}`))}
      ${row('Tool research', items.map((x) => { const R = x.research; if (!R?.ran_at) return '<span class="muted">not run</span>'; const t = R.claims?.tally || {}; return `${Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${v} ${esc(VERDICT_LABEL[k] || k)}${k === 'partly supported' && refOnlyCount(R) ? ` <span class="muted">(${refOnlyCount(R) === v ? 'references only' : `${refOnlyCount(R)} references only`})</span>` : ''}`).join('<br>') || '<span class="muted">no checkable claims</span>'}<span class="sub">${R.llm ? `with ${esc(R.llm)}` : 'rules and public APIs'}, ${esc(dateOnly(R.ran_at))}</span>`; }))}
      ${row('Past delivery', items.map((x) => `<span class="small">${esc(x.research?.delivery?.summary || 'not researched')}</span>`))}
      ${grp('Allocation and decision')}
      ${row('Proposed amount', items.map((x) => { const it = pf?.items?.find((i) => i.id === x.id); const w = gateLabel(x.gate).cls === 'unknown'; return it ? `<span class="num">${money(it.amount)}</span>${w ? ' <span class="waived-tag">waived</span>' : ''}<span class="sub">${w ? (pf === state.results.portfolio_waiver_capped ? 'sized within the small-ask ceiling; ' : (it.amount > (state.config?.gate?.small_ask_without_record_usd ?? Infinity) ? '<b>sized above the small-ask ceiling</b>; ' : '')) : ''}others likely to fund: ${esc(it.others_likely.level)}</span>` : '<span class="muted">not in the proposal</span>'; }))}
      ${row('Decision', items.map((x) => { const d = decisionFor(x.id); return d ? `<span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span>${d.amount ? ` <span class="num">${money(d.amount)}</span>` : ''}` : '<span class="muted">open</span>'; }))}
    </tbody></table></div>
    <p class="plain" style="margin-top:8px">An underline marks the strongest value in a row where they differ. It is a reading aid, not a recommendation; open each paper for the sources.</p>`;
  el.innerHTML = head + '<p class="plain swipe-hint" hidden style="margin:0 0 8px">The table is wider than the screen: scroll it sideways to see every opportunity.</p>' + table;
  // Shown only when the comparison does not fit (phones, and laptops with four opportunities).
  const wrap = el.querySelector('.table-wrap');
  if (wrap && wrap.scrollWidth > wrap.clientWidth + 2) el.querySelector('.swipe-hint').hidden = false;
  $('#print-cmp').addEventListener('click', () => window.print());
  void pct; void link;
}
