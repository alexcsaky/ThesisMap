// Section 7: a possible allocation. The portfolio as a table and a figure, the stress test of each crux,
// and the funder’s own decisions reflected beside it. Worded as a starting point, never as advice to fund.
import { $, $$, esc, ty, link, money, q, words } from './util.js';
import { decisionsFor, anchorOf } from './profile.js';

const passage = (text, margin = '', cls = '') => `<div class="passage ${cls}"><div class="text">${text}</div><div class="margin">${margin}</div></div>`;

export function allocationHtml(pf, s, r) {
  if (!pf || pf.status !== 'ok') return passage(`<p class="lede">${esc(pf?.note || 'No allocation could be drawn up from the options that pass the gate.')}</p>`);
  const dec = decisionsFor(s);
  const inShort = new Set(r.shortlist.map((x) => x.id));
  // The scale ends on a round figure (a round step times a power of ten), not on whichever bar is longest.
  const raw = Math.max(1, pf.remaining || 0, ...pf.items.map((i) => i.amount));
  const mag = 10 ** Math.floor(Math.log10(raw));
  const max = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((v) => v >= raw);
  const decMark = (id) => { const d = dec.get(id); return d ? `<span class="dec dec-${esc(d.decision)}">${esc(d.decision)}${d.amount ? ` ${money(d.amount)}` : ''}</span>` : '<span class="faint">—</span>'; };
  const stepName = (key) => { const [t, st] = String(key || '').split(':'); const tm = r.templates.find((x) => x.id === t); return tm?.steps.find((x) => x.id === st)?.label || key; };

  // Figure 2: one bar per grant, in ink, on a common scale of the budget.
  const rowH = 30, labelW = 0;
  const bars = pf.items.map((it, i) => {
    const w = Math.max(0.006, it.amount / max);
    const d = dec.get(it.id);
    return `<div class="fg-row${d ? ` has-dec dec-${esc(d.decision)}` : ''}" role="row">
      <span class="fg-n num" role="cell">${i + 1}</span>
      <span class="fg-t" role="rowheader">${inShort.has(it.id) ? `<a href="#${anchorOf(it.id)}">${esc(it.title)}</a>` : esc(it.title)}${d ? ` <span class="dec dec-${esc(d.decision)}">${esc(d.decision)}${d.amount && d.amount !== it.amount ? ` ${esc(money(d.amount))}` : ''}</span>` : ''}${it.co_funding_needed ? ' <span class="faint small">co-funding needed</span>' : ''}</span>
      <span class="fg-bar" role="cell" aria-hidden="true"><span class="bar" style="--p:${w.toFixed(4)}"></span></span>
      <span class="fg-v num" role="cell">${money(it.amount)}</span>
    </div>`;
  }).join('');
  const remW = pf.remaining / max;
  void rowH; void labelW;
  const fig2 = `<figure class="figure fig-bars" id="fig-2">
    <div class="fig-grid" role="table" aria-label="${esc(`Allocation of ${money(pf.budget)}: ${pf.items.map((it) => `${it.title} ${money(it.amount)}`).join('; ')}; unallocated ${money(pf.remaining)}`)}">
      <div class="fg-row fg-head" role="row"><span role="columnheader"></span><span role="columnheader">Grant, in the order chosen</span><span role="columnheader" class="fg-scale"><span>$0</span><span>${money(max)}</span></span><span role="columnheader" class="r">Amount</span></div>
      ${bars}
      <div class="fg-row remainder" role="row"><span role="cell"></span><span class="fg-t" role="rowheader">Not allocated, left for what the shortlist does not cover (<a href="#s8">section 8</a>)</span><span class="fg-bar" role="cell" aria-hidden="true"><span class="bar" style="--p:${remW.toFixed(4)}"></span></span><span class="fg-v num" role="cell">${money(pf.remaining)}</span></div>
      <div class="fg-row fg-total" role="row"><span role="cell"></span><span class="fg-t" role="rowheader">${pf.items.length} grants allocated, of ${money(pf.budget)}</span><span role="cell"></span><span class="fg-v num" role="cell">${money(pf.allocated)}</span></div>
    </div>
    <figcaption><span class="fig-n">Figure 2.</span> One way to spend ${money(pf.budget)} (${esc(pf.budget_source)}): ${pf.items.length} grants from options that pass the gate, drawn to one scale: the longest bar is the largest amount. Decisions you record in the margin are marked on the bars.</figcaption>
  </figure>`;

  const rows = pf.items.map((it, i) => `<tr${dec.get(it.id) ? ' class="has-dec"' : ''}><td class="num">${i + 1}</td><td>${inShort.has(it.id) ? `<a href="#${anchorOf(it.id)}">${esc(it.title)}</a>` : link(it.source_url, it.title)}<br><span class="faint small sans">${esc(stepName(it.step))}</span></td><td class="num r">${money(it.amount)}${it.co_funding_needed ? '<br><span class="faint small">co-funding needed</span>' : ''}</td><td class="num r">${Math.round(it.fit * 100)}</td><td>${esc(it.others_likely.level)}${it.others_likely.reasons.length ? `<br><span class="faint small sans">${esc(it.others_likely.reasons.join('; '))}</span>` : ''}</td><td>${decMark(it.id)}</td></tr>`).join('');

  // Funder’s decisions: committed so far, and decisions outside this allocation.
  let committed = 0, nFund = 0;
  let nMaybe = 0, nPass = 0;
  for (const d of dec.values()) { if (d.decision === 'fund') { nFund++; committed += d.amount || 0; } if (d.decision === 'maybe') nMaybe++; if (d.decision === 'pass') nPass++; }
  const inPf = new Set(pf.items.map((i) => i.id));
  const outside = [...dec.values()].filter((d) => !inPf.has(d.opportunity_id));
  const decNote = dec.size ? `<div class="m-note dec-summary"><span class="label">Your decisions so far</span>${nFund} to fund, ${nMaybe} maybe, ${nPass} pass${committed ? `, ${money(committed)} committed of ${money(pf.budget)} ${committed > pf.budget ? `<b class="over">(${money(committed - pf.budget)} over budget)</b>` : `(${money(pf.budget - committed)} left)`}` : ''}${[...dec.values()].some((d) => d.decision === 'fund' && !d.amount) ? '; some without an amount' : ''}.${outside.length ? `<br>Outside this allocation: ${outside.map((d) => `${esc(d.title)} (${esc(d.decision)})`).join('; ')}.` : ''}</div>` : '<div class="m-note faint">Decisions you record on any profile appear here and on the figure.</div>';

  // Figure 3: the stress test.
  const sc = pf.scenarios || [];
  const exposed = sc.filter((x) => x.holds < x.of);
  const steady = sc.filter((x) => x.holds === x.of);
  const fig3 = exposed.length ? `<figure class="figure fig-stress" id="fig-3">
    <div class="fig-grid stress" role="table" aria-label="Stress test: grants that still hold if each view is wrong">
      <div class="fg-row fg-head" role="row"><span role="columnheader"></span><span role="columnheader">If this view is wrong</span><span role="columnheader" class="fg-scale"><span>0</span><span>${exposed[0]?.of ?? ''}</span></span><span role="columnheader" class="r">Hold</span></div>
      ${exposed.map((x) => `<div class="fg-row" role="row"><span role="cell"></span><span class="fg-t" role="rowheader">${ty(x.label)}${x.drops.length ? `<span class="st-drops small sans faint">Weaker: ${x.drops.slice(0, 3).map((d) => esc(d.title)).join('; ')}${x.drops.length > 3 ? `; and ${x.drops.length - 3} more` : ''}</span>` : ''}</span><span class="fg-bar" role="cell" aria-hidden="true"><span class="bar" style="--p:${(x.holds / Math.max(1, x.of)).toFixed(4)}"></span></span><span class="fg-v num" role="cell">${esc(x.holds)} of ${esc(x.of)}</span></div>`).join('')}
    </div>
    <figcaption><span class="fig-n">Figure 3.</span> If you are wrong. The views on which this allocation depends: for each, how many of the ${pf.items.length} grants keep their fit if that view turns out to be mistaken.${steady.length ? ` Every grant keeps its fit if you are wrong about any of the other ${words(steady.length)}: ${steady.map((x) => ty(x.label.replace(/^If (you are wrong about )?/, '').replace(/ is not a real risk$/, ' being a real risk'))).join('; ')}.` : ''}</figcaption>
  </figure>` : sc.length ? `<p>Every grant keeps its fit whichever single view turns out to be wrong.</p>` : '<p class="muted">You took no positions on cruxes, so there is nothing to stress-test.</p>';

  const spread = Object.entries(pf.spread || {}).sort((a, b) => b[1] - a[1]);
  return passage(`<p class="lede">This is one way to spend your budget, worked out from options that pass the gate. It spreads money across the steps you care about, discounts options other funders are likely to back anyway, and tests which grants still hold if one of your views is wrong. It is a starting point for your judgement, not a recommendation to fund.</p>`,
    decNote) +
    fig2 +
    passage(`<div class="table-wrap"><table class="data"><caption class="sr-only">Allocation, grant by grant</caption><thead><tr><th>#</th><th>Option and the step it addresses</th><th class="r">Amount</th><th class="r">Fit</th><th>Others likely to fund</th><th>Your decision</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td></td><td>Allocated, of ${money(pf.budget)}</td><td class="num r">${money(pf.allocated)}</td><td colspan="3" class="faint">${money(pf.remaining)} not allocated</td></tr></tfoot></table></div>`,
    `<div class="m-note"><span class="label">Spread across steps</span>${spread.map(([k, v]) => `${esc(k.split(': ').pop())}: <span class="num">${money(v)}</span>`).join('<br>')}</div>`) +
    passage(`<h3 class="sub">The stress test</h3><p>Your brief rests on views about how AI goes wrong. ${stressSentence(sc)}</p>`) +
    fig3;
}

// One sentence that says what the stress test shows, computed from the scenarios.
function stressSentence(sc) {
  if (!sc.length) return '';
  const full = sc.filter((x) => x.holds === x.of);
  const worst = [...sc].sort((a, b) => a.holds / a.of - b.holds / b.of)[0];
  const lower = (t) => t.replace(/^If /, 'if ');
  if (full.length === sc.length) return `In all ${words(sc.length)} ways tested that you might be wrong, every grant keeps its fit.`;
  return `${full.length ? `In ${words(full.length)} of the ${words(sc.length)} ways tested that you might be wrong, every grant keeps its fit. ` : ''}The most exposed case is ${esc(lower(worst.label))}: then only ${esc(worst.holds)} of ${esc(worst.of)} grants still fit.`;
}

export function wireAllocation(root) { void root; void $; void $$; void q; }
