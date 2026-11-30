// 05 Allocation: one way to spend the budget, built only from opportunities that passed diligence, with the limits
// applied, exposure by threat model and step, others likely to fund, and scenario analysis for each belief.
// Worded as a starting point for the committee, never as a recommendation to fund.
import { $, $$, esc, money, pct, skeleton, plural, gateLabel , decisionName , scenarioLabel, unverifiedShare, belowTicket } from '../util.js';
import { state, portfolio, loadResults, templateName, stepLabel, decisionFor } from '../state.js';

let el = null;
let pick = null; // index of the selected scenario
let sid = null; // session the view state belongs to

export function render(root, params = []) {
  el = root;
  if (sid !== state.session?.id) { sid = state.session?.id; pick = null; state.capWaived = true; }
  const m = /^s(\d+)$/i.exec(params[0] || '');
  if (m) pick = Number(m[1]) - 1;
  if (!state.results) {
    el.innerHTML = `<div class="page-head"><div><div class="kicker">Section 05 · Allocation</div><h1>Proposed allocation</h1></div></div>${state.resultsError ? `<div class="banner fail">${esc(state.resultsError)}</div>` : skeleton(8)}`;
    if (!state.resultsError) loadResults();
    return;
  }
  paint();
}
export function update(what) {
  if (!el || !document.body.contains(el)) return false;
  if (what === 'results' || what === 'decision') { if (state.results) paint(); else render(el, []); return true; }
  return false;
}

const kmoney = money;
const stepKeyLabel = (key) => { const [t, s] = key.split(':'); return { template: templateName(t), step: stepLabel(t, s) }; };

function paint() {
  const pf = portfolio();
  const capWaived = pf !== state.results.portfolio;
  el.className = 'view wide';
  const head = `<div class="page-head"><div><div class="kicker">Section 05 · Allocation</div><h1>Proposed allocation</h1>
    <p class="lede">One way to spend the budget, built only from opportunities that passed diligence. It spreads money across the steps the mandate cares about, discounts what others are likely to fund anyway, and is stress-tested against each belief. A starting point for the committee's judgement, not a recommendation to fund.</p></div>
    <div class="actions"><button class="btn" type="button" id="print-alloc">Print</button></div></div>`;
  if (!pf || pf.status !== 'ok') {
    el.innerHTML = `${head}<div class="empty"><h3>No allocation yet</h3><p>${esc(pf?.note || 'The allocation needs a ticket size or a budget in the mandate.')}</p><a class="btn" href="#/mandate">Back to the mandate</a></div>`;
    return;
  }
  if (pick != null && !pf.scenarios[pick]) pick = null;
  const items = pf.items;
  if (!items.length) {
    el.innerHTML = `${head}<div class="empty"><h3>Nothing to allocate</h3><p>The allocation is built only from opportunities that pass diligence, and none of the close matches did. The closest fits are in the pipeline, flagged as possibly low quality but the only close matches; the committee can still decide on each from its paper.</p><a class="btn" href="#/pipeline">Open the pipeline</a> <a class="btn" href="#/unfilled">Unfilled mandates</a></div>`;
    $('#print-alloc')?.addEventListener('click', () => window.print());
    return;
  }
  const sc = pick != null ? pf.scenarios[pick] : null;
  const weak = new Map((sc?.drops || []).map((d) => [d.id, d]));
  const chg = (scn, id) => scn?.changes?.find((c) => c.id === id) || null;
  const delta = (c) => (c ? Math.round(c.to * 100) - Math.round(c.from * 100) : null);
  const exposed = items.filter((i) => weak.has(i.id)).reduce((a, i) => a + i.amount, 0);
  const largest = items.reduce((m, i) => (i.amount > (m?.amount || 0) ? i : m), null);
  const byStep = {}, byTemplate = {};
  for (const i of items) {
    byStep[i.step] = (byStep[i.step] || 0) + i.amount;
    const t = i.step.split(':')[0];
    byTemplate[t] = (byTemplate[t] || 0) + i.amount;
  }
  const topStep = Object.entries(byStep).sort((a, b) => b[1] - a[1])[0];
  const cfg = state.config?.portfolio || {};
  const fund = state.session.funder;
  const maxPerStep = Math.max(...Object.values(items.reduce((a, i) => { a[i.step] = (a[i.step] || 0) + 1; return a; }, {})));

  const bar = `<div class="budget-bar" role="img" aria-label="Allocation of ${money(pf.budget)}: ${money(pf.allocated)} proposed across ${items.length} grants, ${money(pf.remaining)} unallocated">${items.map((i) => `<span style="width:${(100 * i.amount) / pf.budget}%" class="${sc ? (weak.has(i.id) ? 'weak' : '') : ''}" title="${esc(i.title)}: ${money(i.amount)}${weak.has(i.id) ? ' · weakens in this scenario' : ''}"></span>`).join('')}</div>
    <div class="legend"><span><i style="background:var(--accent)"></i>Proposed grants (${money(pf.allocated)}), alternately shaded, one segment each</span>${sc ? `<span><i style="background:var(--fail)"></i>Weakens if this belief is wrong (${money(exposed)})</span>` : ''}<span><i style="background:repeating-linear-gradient(-45deg,transparent 0 3px,var(--rule-2) 3px 4px);border:1px solid var(--rule-2)"></i>Outside the proposal (${money(pf.remaining)})</span></div>`;

  const rows = items.map((i, n) => {
    const d = weak.get(i.id);
    const k = stepKeyLabel(i.step);
    const dec = decisionFor(i.id);
    return `<tr class="${d ? 'weak' : ''}">
      <td data-l="#"><span class="rank">${n + 1}</span></td>
      <td data-l="Grant"><a class="t-title" href="#/paper/${encodeURIComponent(i.id)}">${esc(i.title)}</a><span class="sub">${esc(k.template)} · ${esc(k.step)}</span></td>
      <td data-l="Amount" class="r num nowrap">${money(i.amount)}${belowTicket(i.amount, state.session.funder) ? `<span class="sub" title="Below the smallest grant in the mandate">below your ${money(state.session.funder.money.typical_grant.low)} minimum</span>` : ''}${i.co_funding_needed ? '<span class="sub">co-funding needed</span>' : ''}${(() => { const it = state.results.shortlist.find((y) => y.id === i.id); const min = it?.opportunity.amount?.min; const lim = state.config?.gate?.small_ask_without_record_usd; if (it && gateLabel(it.gate).basis === 'research') return '<span class="sub">passed on research</span>'; if (!it || gateLabel(it.gate).cls !== 'unknown') return ''; return lim && i.amount > lim ? `<span class="sub" style="color:var(--caution)">waiver at ${money(min)}; above the ${money(lim)} ceiling</span>` : '<span class="sub">passed by waiver</span>'; })()}</td>
      <td data-l="Of budget" class="r num nowrap">${pct(Math.round(i.amount / 1000) * 1000 / pf.budget)}<span class="meter" aria-hidden="true"><i style="width:${Math.round((100 * i.amount) / Math.max(...items.map((y) => y.amount)))}%"></i></span></td>
      <td data-l="Mandate fit" class="r num">${Math.round(i.fit * 100)}</td>
      <td data-l="Others likely to fund">${esc(i.others_likely.level)}${i.others_likely.reasons.length ? `<span class="sub">${esc(i.others_likely.reasons.join('; '))}</span>` : ''}</td>
      ${sc ? (() => { const c = chg(sc, i.id); const ft = c ? `<span class="nowrap">fit ${Math.round(c.from * 100)} → ${Math.round(c.to * 100)}</span>` : ''; return `<td data-l="In this scenario">${d ? `<span class="chg down">weakens · ${ft}</span>` : `<span class="chg hold">holds</span>${ft ? ` <span class="muted num">· ${ft}</span>` : ''}`}</td>`; })() : ''}
      <td data-l="Decision">${dec ? `<span class="decided-tag ${esc(dec.decision)}">${esc(decisionName(dec.decision))}</span>${dec.amount ? `<span class="sub num">minuted ${money(dec.amount)}${dec.amount !== i.amount ? `, against ${money(i.amount)} proposed` : ''}</span>` : ''}` : '<span class="muted">—</span>'}</td>
    </tr>`;
  }).join('');

  const exposure = Object.entries(byTemplate).sort((a, b) => b[1] - a[1]).map(([t, amt]) => `
    <div class="exp-row"><div class="lab"><b>${esc(templateName(t))}</b><span class="num">${kmoney(amt)} · ${pct(amt / pf.allocated)}</span></div><div class="bar" aria-hidden="true"><i style="width:${(100 * amt) / pf.allocated}%"></i></div>
    ${Object.entries(byStep).filter(([k]) => k.startsWith(`${t}:`)).sort((a, b) => b[1] - a[1]).map(([k, a]) => `<div class="lab" style="margin:6px 0 0 12px;color:var(--ink-2)"><span>${esc(stepKeyLabel(k).step)}</span><span class="num">${kmoney(a)}</span></div>`).join('')}</div>`).join('');

  const limits = [
    ['Number of grants', `at most ${cfg.max_items ?? '—'}`, `${items.length}`],
    ['Concentration on one step', cfg.diversity_decay != null ? `each further grant on the same step is worth ×${cfg.diversity_decay}` : '—', `largest: ${topStep ? `${money(topStep[1])} (${pct(topStep[1] / pf.allocated)}) on “${esc(stepKeyLabel(topStep[0]).step)}”` : '—'}; at most ${maxPerStep} grants on one step`],
    ['Single position', `ticket near the typical grant (${money(fund.money?.typical_grant?.best)})`, largest ? `largest ${money(largest.amount)}, ${pct(largest.amount / pf.budget)} of the budget` : '—'],
    ...(pf === state.results.portfolio_waiver_capped ? [['Small-ask waiver', `a grant that passed only by the waiver is sized at most ${money(state.config?.gate?.small_ask_without_record_usd)}`, (() => { const w = pf.items.filter((i) => { const it = state.results.shortlist.find((y) => y.id === i.id); return it && gateLabel(it.gate).cls === 'unknown'; }); return w.length ? `${plural(w.length, 'grant')}, largest ${money(Math.max(...w.map((i) => i.amount)))}` : 'none in the proposal'; })()]] : []),
    ['Maximum ask', fund.constraints?.max_ask_usd ? money(fund.constraints.max_ask_usd) : 'none set', 'applied before diligence'],
    ['Others likely to fund', cfg.others_fund_discount != null ? `value discounted by up to ${pct(cfg.others_fund_discount)}` : '—', `${items.filter((i) => i.others_likely.level !== 'low').length} of ${items.length} grants are medium or high`],
    ['Scenario test', cfg.robustness_drop != null ? `a grant "holds" if its fit falls by less than ${pct(cfg.robustness_drop)}` : '—', plural(pf.scenarios.length, 'scenario')],
  ];

  const matrix = `<div class="table-wrap" tabindex="0" role="region" aria-label="Stress-test grid"><table class="ledger matrix"><thead><tr><th>Grant</th>${pf.scenarios.map((s, k) => `<th class="c" title="${esc(scenarioLabel(s.label))}">S${k + 1}</th>`).join('')}</tr></thead>
    <tbody>${items.map((i) => `<tr><td title="${esc(i.title)}"><span class="sub" style="margin:0;color:var(--ink)">${esc(i.title)}</span></td>${pf.scenarios.map((s, k) => { const d = s.drops.find((x) => x.id === i.id); const c = chg(s, i.id); const dl = delta(c); const txt = dl == null ? (d ? '↓' : '✓') : dl === 0 ? '0' : `${dl > 0 ? '+' : '−'}${Math.abs(dl)}`; return `<td class="c num${pick === k ? ' on' : ''}" title="${esc(scenarioLabel(s.label))}: ${d ? 'weakens' : 'holds'}${c ? `, fit ${Math.round(c.from * 100)} → ${Math.round(c.to * 100)}` : ''}"><span class="chg ${d ? 'down' : dl > 0 ? 'hold' : dl < 0 ? 'neg' : 'zero'}">${txt}</span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;

  el.innerHTML = `${head}
  <div class="kpis five">
    <div><div class="k">Budget</div><div class="v">${money(pf.budget)}</div><div class="s">${esc(pf.budget_source)}</div></div>
    <div><div class="k">Proposed</div><div class="v">${money(pf.allocated)}</div><div class="s">${pct(pf.allocated / pf.budget)} of budget, ${plural(items.length, 'grant')}</div></div>
    ${(() => { const u = unverifiedShare(pf, state.results.shortlist); return `<div><div class="k">No verified record</div><div class="v">${money(u.amount)}</div><div class="s">${pct(u.amount / Math.max(1, pf.allocated))} of the proposal, ${plural(u.n, 'grant')} passed by the small-ask waiver or on research alone</div></div>`; })()}
    <div><div class="k">Outside the proposal</div><div class="v">${money(pf.remaining)}</div><div class="s">left for the committee to place</div></div>
    <div><div class="k">${sc ? 'Exposed in this scenario' : 'Largest step exposure'}</div><div class="v">${sc ? money(exposed) : topStep ? pct(topStep[1] / pf.allocated) : '—'}</div><div class="s">${sc ? `${pct(exposed / Math.max(1, pf.allocated))} of the proposed allocation weakens` : topStep ? esc(stepKeyLabel(topStep[0]).step) : ''}</div></div>
  </div>
  ${bar}
  ${(() => {
    const limit = state.config?.gate?.small_ask_without_record_usd;
    const waived = items.filter((i) => { const it = state.results.shortlist.find((y) => y.id === i.id); return it && gateLabel(it.gate).cls === 'unknown'; });
    const over = waived.filter((i) => limit && i.amount > limit);
    const sumW = waived.reduce((a, i) => a + i.amount, 0), sumO = over.reduce((a, i) => a + i.amount, 0);
    const alt = state.results.portfolio_waiver_capped?.status === 'ok';
    const toggle = alt ? `<div class="seg" role="group" aria-label="Sizing of waived passes" style="margin-top:10px"><button type="button" data-cap="1" aria-pressed="${capWaived}">Waived passes within the ${money(limit)} ceiling</button><button type="button" data-cap="0" aria-pressed="${!capWaived}">Uncapped, as the shared allocator sizes them</button></div>` : '';
    if (capWaived && !waived.length) return '';
    if (capWaived) {
      const base = state.results.portfolio;
      const isW = (id) => { const it = state.results.shortlist.find((y) => y.id === id); return it && gateLabel(it.gate).cls === 'unknown'; };
      const baseOver = base.items.filter((i) => isW(i.id) && limit && i.amount > limit);
      const d = base.allocated - pf.allocated;
      const lo = state.session.funder?.money?.typical_grant?.low;
      const small = pf.items.filter((i) => belowTicket(i.amount, state.session.funder));
      return `<div class="banner info" style="margin-top:14px"><b>${plural(waived.length, 'grant')} passed diligence only by the small-ask waiver, so each is sized within its ${money(limit)} ceiling.</b>${small.length ? ` That puts ${plural(small.length, 'grant')} (${money(small.reduce((s, i) => s + i.amount, 0))}) below the smallest grant in the mandate (${money(lo)}); the committee may prefer fewer, larger grants.` : ''} Nothing about these teams has been verified, and above the ceiling the waiver would not apply. ${baseOver.length ? `The shared allocator, uncapped, would size ${baseOver.length} of them above the ceiling (${money(baseOver.reduce((a, i) => a + i.amount, 0))})${d > 0 ? ` and propose ${money(d)} more in all` : ''}.` : ''}${d > 0 && pf.items.length >= (state.config?.portfolio?.max_items ?? Infinity) ? ` The allocator holds at most ${state.config.portfolio.max_items} grants, so the difference stays outside the proposal.` : ''}<br>${toggle}</div>`;
    }
    return waived.length ? `<div class="banner" style="margin-top:14px"><b>${plural(waived.length, 'grant')} (${money(sumW)}) passed diligence only by the small-ask waiver; ${over.length} of them (${money(sumO)}) ${over.length === 1 ? 'is' : 'are'} sized above its ${money(limit)} ceiling.</b> Nothing about these teams has been verified, and above the ceiling the waiver would not apply. They are marked in the positions below.<br>${toggle}</div>` : '';
  })()}
  ${(() => {
    const latest = new Map();
    for (const d of state.session.decisions || []) latest.set(d.opportunity_id, d);
    const funded = [...latest.values()].filter((d) => d.decision === 'fund');
    const total = funded.reduce((a, d) => a + (d.amount || 0), 0);
    const inProp = funded.filter((d) => items.some((i) => i.id === d.opportunity_id)).length;
    return `<p class="small committed">${funded.length ? `<b>Committed by the committee:</b> <span class="num">${money(total)}</span> in ${plural(funded.length, 'fund decision')} (${inProp} within the proposal), ${total > pf.budget ? `<b style="color:var(--fail)">${money(total - pf.budget)} over the ${money(pf.budget)} budget</b>.` : `so <span class="num">${money(pf.budget - total)}</span> of the ${money(pf.budget)} budget is not yet committed.`} <a href="#/minutes">See the minutes</a>.` : '<b>Committed by the committee:</b> nothing yet. Fund decisions taken on the committee papers are counted here against the budget.'}</p>`;
  })()}
  <section class="sec" style="margin-top:32px"><div class="sec-head"><span class="no">1</span><h2>Scenario analysis</h2><span class="aside">If a belief in the mandate is wrong, which grants still hold?</span></div>
    <div class="two-col even">
      <div><div class="scen-picker" role="group" aria-label="Scenarios">${pf.scenarios.map((s, k) => `<button type="button" data-k="${k}" aria-pressed="${pick === k}"><span><span class="muted num">S${k + 1}</span> ${esc(scenarioLabel(s.label))}</span><span class="h">${s.holds} of ${s.of} hold<span class="holds-bar" aria-hidden="true">${Array.from({ length: s.of }, (_, j) => `<i class="${j < s.holds ? '' : 'x'}"></i>`).join('')}</span></span></button>`).join('') || '<p class="empty-line">The mandate took no positions on the challenges, so there is nothing to stress-test.</p>'}</div>
        ${(() => {
          const quiet = pf.scenarios.map((s2, k) => ({ k, s2 })).filter(({ s2 }) => !s2.drops.length);
          if (!quiet.length || quiet.length === pf.scenarios.length) return '';
          const worst = Math.min(0, ...quiet.flatMap(({ s2 }) => (s2.changes || []).map((c) => Math.round(c.to * 100) - Math.round(c.from * 100))));
          return `<p class="small" style="margin-top:10px"><b>${quiet.map(({ k }) => `S${k + 1}`).join(', ')}:</b> every grant holds${worst < 0 ? `; the largest fall in fit is ${-worst} points` : ''}. Only ${pf.scenarios.length - quiet.length === 1 ? 'one belief carries' : `${pf.scenarios.length - quiet.length} beliefs carry`} real exposure.</p>`;
        })()}
        ${pick != null ? '<button class="quiet" type="button" id="clear-scen" style="margin-top:8px">Clear the scenario</button>' : '<p class="plain" style="margin-top:8px">Choose a scenario to see it on the allocation below.</p>'}</div>
      <div>${sc ? `<div class="banner ${sc.drops.length ? 'fail' : 'info'}" style="margin-top:0"><b>${esc(scenarioLabel(sc.label))}:</b> ${sc.holds} of ${sc.of} grants hold. ${sc.drops.length ? `${money(exposed)} (${pct(exposed / Math.max(1, pf.allocated))} of the proposed allocation) sits in grants whose fit falls by ${pct(cfg.robustness_drop ?? 0.3)} or more.` : heldNote(sc, items)}</div>` : ''}
        <div class="kicker" style="margin-bottom:8px">Stress-test grid</div>${matrix}<p class="plain" style="margin-top:6px">Change in mandate fit (out of 100) with that belief reversed. <b style="color:var(--fail)">Red</b>: falls by ${pct(cfg.robustness_drop ?? 0.3)} or more, so the grant weakens; anything smaller holds. A grant that also serves another threat model in the mandate barely moves when one is dropped; a reversed dissent can raise fit.</p></div>
    </div></section>
  <section class="sec"><div class="sec-head"><span class="no">2</span><h2>Positions</h2><span class="aside" style="margin-left:0">in the order the allocator chose them, highest value first</span><span class="aside">${money(pf.allocated)} across ${plural(items.length, 'grant')}${sc ? ` · scenario S${pick + 1} applied` : ''}</span></div>
    <div class="table-wrap"><table class="ledger stack"><thead><tr><th>#</th><th>Grant</th><th class="r">Amount</th><th class="r">Of budget</th><th class="r">Mandate fit</th><th>Others likely to fund</th>${sc ? '<th>In this scenario</th>' : ''}<th>Decision</th></tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><td></td><td>Total proposed</td><td class="r num">${money(pf.allocated)}</td><td class="r num">${pct(pf.allocated / pf.budget)}</td><td colspan="${sc ? 4 : 3}"></td></tr></tfoot></table></div></section>
  <div class="two-col sec">
    <section><div class="sec-head"><span class="no">3</span><h2>Exposure</h2><span class="aside">By threat model and step, on each grant's strongest path</span></div><div class="exposure">${exposure}</div><p class="plain" style="margin-top:8px">Amounts are rounded to the nearest $1k for display; totals are summed before rounding, so a column can differ from its rounded parts by $1k.</p></section>
    <section><div class="sec-head"><span class="no">4</span><h2>Limits applied</h2></div>
      <div class="table-wrap"><table class="ledger stack"><thead><tr><th>Limit</th><th>Setting</th><th>Observed</th></tr></thead><tbody>${limits.map((l) => `<tr><td data-l="Limit"><b>${l[0]}</b></td><td data-l="Setting">${l[1]}</td><td data-l="Observed">${l[2]}</td></tr>`).join('')}</tbody></table></div>
      <p class="plain" style="margin-top:8px">${esc(pf.method)} Settings live in <code>config/ranking.json</code>.</p></section>
  </div>`;
  $$('.scen-picker button', el).forEach((b) => b.addEventListener('click', () => { const k = Number(b.dataset.k); pick = pick === k ? null : k; paint(); $(`.scen-picker button[data-k="${k}"]`, el)?.focus({ preventScroll: true }); }));
  $('#clear-scen')?.addEventListener('click', () => { pick = null; paint(); });
  $('#print-alloc').addEventListener('click', () => window.print());
  $$('[data-cap]', el).forEach((b) => b.addEventListener('click', () => { state.capWaived = b.dataset.cap === '1'; pick = null; paint(); $(`[data-cap="${b.dataset.cap}"]`, el)?.focus({ preventScroll: true }); }));
}

// When every grant holds, say whether that is because nothing rests on the belief, or because the grants that rest on
// it (by their strongest path) also fit what remains of the mandate: fit is re-scored against the threat models and
// steps that remain, so a grant serving two threat models barely moves when one is dropped.
function heldNote(sc, items) {
  const tm = sc.label.match(/^If (.+) is not a real risk$/);
  const st = sc.label.match(/^If you are wrong about "(.+)" \((.+)\)$/);
  const on = items.filter((i) => {
    const [t, s] = i.step.split(':');
    if (tm) return templateName(t) === tm[1];
    if (st) return templateName(t) === st[2] && stepLabel(t, s) === st[1];
    return false;
  });
  const amt = on.reduce((a, i) => a + i.amount, 0);
  if (!on.length) return 'No grant in the allocation has this as its strongest path, and none weakens.';
  return `${plural(on.length, 'grant')} (${money(amt)}) ${on.length === 1 ? 'has this as its' : 'have this as their'} strongest path, yet ${on.length === 1 ? 'it' : 'each'} also fits ${tm ? 'the threat models that remain' : 'other steps the mandate weights'} about as well, so its fit barely changes: fit is re-scored against what remains of the mandate.`;
}
