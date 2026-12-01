// Evaluation: how far to trust the tool. Back-test of the quality gate, funder overrides, blind ratings, plain chat model comparison.
import { $, $$, esc, link, srcLink, money, num, pct, fmtDate, fmtDateTime, plural, emptyState, DECISION } from '../util.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { toast } from '../shell.js';

const ASK_LABEL = { '<10k': 'Under $10k', '10-50k': '$10k to $50k', '50k+': '$50k and over', 'no ask': 'No ask stated' };
const rate = (g) => (g?.rate == null ? '—' : pct(g.rate));
const ciText = (g) => (g?.ci?.[0] != null ? `${pct(g.ci[0])} to ${pct(g.ci[1])}` : '—');
const pFmt = (p) => (p == null ? null : p < 0.001 ? '< 0.001' : p.toFixed(p < 0.01 ? 3 : 2));
const sig = (p) => (p == null ? '' : p < 0.05 ? 'significant at the 5% level' : 'not statistically significant');

// ---------- dot-and-whisker chart (HTML, so labels stay crisp at every width) ----------
function axisHtml() {
  return `<div class="ev-axis" aria-hidden="true"><span></span><div class="ev-ticks">${[0, 25, 50, 75, 100].map((t) => `<span style="left:${t}%">${t}%</span>`).join('')}</div><span></span></div>`;
}
function gridHtml() { return `<div class="ev-grid" aria-hidden="true">${[0, 25, 50, 75, 100].map((t) => `<i style="left:${t}%"></i>`).join('')}</div>`; }
function markHtml(g, kind, off = 0) {
  if (g?.rate == null) return '';
  const lo = (g.ci?.[0] ?? g.rate) * 100, hi = (g.ci?.[1] ?? g.rate) * 100;
  return `<span class="ev-mark ${kind}" style="--lo:${lo}%;--hi:${hi}%;--r:${g.rate * 100}%;--off:${off}px"><i class="wh"></i><i class="cap l"></i><i class="cap h"></i><i class="dot"></i></span>`;
}
const tipData = (label, g, extra = '') => esc(JSON.stringify({ label, rate: rate(g), ci: ciText(g), d: g?.delivered ?? 0, nr: g?.no_report ?? 0, ip: g?.in_progress_or_unclear ?? 0, extra }));

function rateChart(b) {
  const base = b.counts.delivered / Math.max(1, b.counts.delivered + b.counts.no_report);
  const groups = [
    { title: 'Quality gate', sub: 'Signals as of the project start', p: b.significance?.by_gate, rows: [['Passes gate', b.by_gate?.pass, 'pass'], ['Fails gate', b.by_gate?.fail, 'fail']] },
    { title: 'Verified prior signal', sub: 'An earlier funded project or third-party grant', p: b.significance?.by_prior_signal, rows: [['Has one', b.by_prior_signal?.yes, 'acc'], ['Has none', b.by_prior_signal?.no, 'acc2']] },
    { title: 'Minimum ask', sub: 'Size of the ask', rows: Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => [ASK_LABEL[k] || k, v, 'acc']) },
  ];
  return `<div class="ev-chart" style="--base:${base * 100}%">
    <div class="ev-legend"><span class="lg"><i class="lg-wh"></i>95% interval</span><span class="lg"><i class="lg-base"></i>Base rate ${pct(base)}</span></div>
    ${groups.map((gr) => `<div class="ev-group">
      <div class="ev-ghead"><h4 title="${esc(gr.sub)}">${esc(gr.title)}</h4>${gr.p != null ? `<span class="ev-p" title="${esc(`Two-sided Fisher exact test: ${sig(gr.p)}`)}">p = ${esc(pFmt(gr.p))}${gr.p < 0.05 ? '' : ' · n.s.'}</span>` : ''}</div>
      ${gr.rows.map(([label, g, kind]) => `<div class="ev-row" tabindex="0" role="img" aria-label="${esc(label)}: ${esc(rate(g))} delivered, ${num(g?.delivered)} of ${num(g?.n)}; 95% interval ${esc(ciText(g))}" data-tip="${tipData(`${gr.title}: ${label}`, g)}">
        <div class="ev-lab">${kind === 'pass' ? `<span class="ev-gi pass">${icon('check')}</span>` : kind === 'fail' ? `<span class="ev-gi fail">${icon('x')}</span>` : ''}${esc(label)}</div>
        <div class="ev-plot">${gridHtml()}<i class="ev-baseline"></i>${markHtml(g, kind)}</div>
        <div class="ev-n"><b>${esc(rate(g))}</b><span>${num(g?.delivered)} of ${num(g?.n)}</span></div></div>`).join('')}
    </div>`).join('')}
    ${axisHtml()}
  </div>`;
}

function withinAskChart(b) {
  const rows = Object.entries(b.by_gate_within_ask || {}).filter(([, v]) => (v.pass?.n || 0) + (v.fail?.n || 0) > 0);
  if (!rows.length) return '';
  const base = b.counts.delivered / Math.max(1, b.counts.delivered + b.counts.no_report);
  return `<div class="ev-chart paired" style="--base:${base * 100}%">
    <div class="ev-legend"><span class="lg"><i class="lg-dot pass"></i>Passes gate</span><span class="lg"><i class="lg-dot fail"></i>Fails gate</span><span class="lg"><i class="lg-base"></i>Base rate ${pct(base)}</span></div>
    <div class="ev-group">${rows.map(([k, v]) => `<div class="ev-row" tabindex="0" role="img" aria-label="${esc(ASK_LABEL[k] || k)}: passes gate ${esc(rate(v.pass))} (${num(v.pass?.delivered)} of ${num(v.pass?.n)}), fails gate ${esc(rate(v.fail))} (${num(v.fail?.delivered)} of ${num(v.fail?.n)})" data-tip="${esc(JSON.stringify({ label: ASK_LABEL[k] || k, pair: [['Passes gate', rate(v.pass), ciText(v.pass), v.pass?.delivered ?? 0, v.pass?.n ?? 0], ['Fails gate', rate(v.fail), ciText(v.fail), v.fail?.delivered ?? 0, v.fail?.n ?? 0]] }))}">
      <div class="ev-lab">${esc(ASK_LABEL[k] || k)}</div>
      <div class="ev-plot">${gridHtml()}<i class="ev-baseline"></i>${markHtml(v.pass, 'pass', -7)}${markHtml(v.fail, 'fail', 7)}</div>
      <div class="ev-n two"><span><i class="lg-dot pass"></i>${num(v.pass?.delivered)}/${num(v.pass?.n)}</span><span><i class="lg-dot fail"></i>${num(v.fail?.delivered)}/${num(v.fail?.n)}</span></div></div>`).join('')}</div>
    ${axisHtml()}
  </div>`;
}

function rateTable(b) {
  const rows = [
    ['Passes gate', b.by_gate?.pass], ['Fails gate', b.by_gate?.fail],
    ['Verified prior signal: has one', b.by_prior_signal?.yes], ['Verified prior signal: has none', b.by_prior_signal?.no],
    ...Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => [`Minimum ask: ${ASK_LABEL[k] || k}`, v]),
    ...Object.entries(b.by_gate_within_ask || {}).flatMap(([k, v]) => [[`${ASK_LABEL[k] || k}, passes gate`, v.pass], [`${ASK_LABEL[k] || k}, fails gate`, v.fail]]).filter(([, g]) => g?.n),
  ];
  return `<div class="table-wrap ev-tw"><table class="table"><thead><tr><th>Group</th><th class="num">Delivery rate</th><th class="num">95% interval</th><th class="num">Delivered</th><th class="num">No report</th><th class="num">In progress (excluded)</th></tr></thead>
    <tbody>${rows.map(([l, g]) => `<tr><td>${esc(l)}</td><td class="num"><b>${esc(rate(g))}</b></td><td class="num">${esc(ciText(g))}</td><td class="num">${num(g?.delivered)}</td><td class="num">${num(g?.no_report)}</td><td class="num">${num(g?.in_progress_or_unclear)}</td></tr>`).join('')}</tbody></table></div>`;
}

function sensitivityHtml(b) {
  if (!b.sensitivity?.length) return '';
  return `<details class="disclose ev-disc"><summary>Sensitivity</summary>
    <div class="table-wrap ev-tw"><table class="table"><thead><tr><th title="Ask limit for applicants without a verified record">Ask limit, no record</th><th title="Unknown checks counted as fails (the shipped default) or as passes">Unknown as</th><th class="num">Passes: rate</th><th class="num">n</th><th class="num">Fails: rate</th><th class="num">n</th></tr></thead>
    <tbody>${b.sensitivity.map((r) => `<tr><td class="tnum">${esc(money(r.value))}</td><td>${esc(r.unknown_is)}</td><td class="num"><b>${esc(rate(r.pass))}</b></td><td class="num">${num(r.pass?.n)}</td><td class="num"><b>${esc(rate(r.fail))}</b></td><td class="num">${num(r.fail?.n)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

function examplesHtml(b) {
  const ex = b.examples || {};
  const list = (arr) => arr.map((x) => `<li><div class="ev-ex-top"><span class="ev-ex-t">${link(x.url, x.title)}</span><span class="ev-outcome ${x.label === 'delivered' ? 'yes' : 'no'}">${x.label === 'delivered' ? 'Delivered' : x.label === 'no_report' ? 'No report' : esc(x.label)}</span></div>
    <div class="ev-ex-meta">${esc(x.creator || '')}${x.creator ? ' · ' : ''}asked ${esc(money(x.ask))} · ${esc(fmtDate(x.created_at))}</div>
    ${x.reasons?.length ? `<ul class="ev-ex-r">${x.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</li>`).join('');
  if (!ex.pass?.length && !ex.fail?.length) return '';
  return `<details class="disclose ev-disc"><summary>Examples <span class="ev-sumn">${num((ex.pass || []).length)} pass · ${num((ex.fail || []).length)} fail</span></summary>
    <div class="ev-ex-cols"><div><h4 class="ev-ex-h">${icon('check')}Passed</h4><ol class="ev-ex">${list(ex.pass || [])}</ol></div>
    <div><h4 class="ev-ex-h fail">${icon('x')}Failed</h4><ol class="ev-ex">${list(ex.fail || [])}</ol></div></div></details>`;
}

function backtestHtml(b, smallAsk = 10000) {
  if (!b) return `<section class="card ev-sec" id="ev-backtest">${secHead('evaluation', 'Gate back-test')}<div class="card-body">${emptyState({ ic: 'evaluation', title: 'Run node scripts/backtest.js to fill this in.' })}</div></section>`;
  const c = b.counts;
  const base = c.delivered / Math.max(1, c.delivered + c.no_report);
  const pg = b.by_gate?.pass, fg = b.by_gate?.fail;
  const p = b.significance?.by_gate;
  const w = b.meta?.window;
  const sf = b.by_gate_within_ask?.['<10k']?.fail;
  const ci = (g) => (g?.ci?.[0] != null ? `<span class="ev-ci" title="95% interval">${esc(pct(g.ci[0]))}–${esc(pct(g.ci[1]))}</span>` : '');
  const ex = (k, v) => `<div class="ex" title="Excluded from the rates"><dt>${esc(k)}</dt><dd>${num(v)}</dd></div>`;
  return `<section class="card ev-sec" id="ev-backtest">
    ${secHead('evaluation', 'Gate back-test', `<span title="${esc(`Historical Manifund AI safety grants. Run ${fmtDateTime(b.generated_at)}`)}">Manifund${w ? ` · ${esc(fmtDate(w.from))} to ${esc(fmtDate(w.to))}` : ''}</span>`, `<span class="ev-strict" title="${esc(`Tested without the small-ask exception: the live gate lets first asks of ${money(smallAsk)} or less pass without a record (“by exception”); here they count as fails. So “passes” means passes on a record.`)}">${icon('shieldCheck')}Strict gate</span>`)}
    <div class="card-body">
      <div class="ev-stats">
        <div class="ev-stat"><span class="k" title="Grants that pass the strict gate (on a record) and delivered a report"><span class="ev-gi pass">${icon('check')}</span>Strict passes delivered</span><b>${esc(rate(pg))}</b><span class="s">${num(pg?.delivered)} of ${num(pg?.n)}${ci(pg)}</span></div>
        <div class="ev-stat"><span class="k" title="Grants that fail the strict gate (including small asks with no record) and delivered a report"><span class="ev-gi fail">${icon('x')}</span>Strict fails delivered</span><b>${esc(rate(fg))}</b><span class="s">${num(fg?.delivered)} of ${num(fg?.n)}${ci(fg)}</span></div>
        <div class="ev-stat"><span class="k">Base rate</span><b>${esc(pct(base))}</b><span class="s" title="Grants with a known outcome">${num(c.delivered)} of ${num(c.delivered + c.no_report)}</span></div>
        ${p != null ? `<div class="ev-stat"><span class="k">Difference</span><b>${pg?.rate != null && fg?.rate != null ? `${pg.rate >= fg.rate ? '+' : '−'}${Math.round(Math.abs(pg.rate - fg.rate) * 100)} pts` : '—'}</b><span class="s"><span class="ev-sig ${p < 0.05 ? 'yes' : 'no'}" title="Two-sided Fisher exact test${b.significance?._note ? `. ${esc(String(b.significance._note).replace(/delivered vs no_report/g, 'delivered against no report'))}` : ''}">${icon(p < 0.05 ? 'check' : 'question')}${p < 0.05 ? 'Significant' : 'Not significant'}</span> p = ${esc(pFmt(p))}</span></div>` : ''}
      </div>
      ${sf?.n ? `<div class="ev-line" title="${esc(`These are the grants the live gate would pass by exception. Read an exception pass as about the base rate, not the ${rate(pg)} of a pass on a record.`)}">${icon('minus')}<span>Small asks, no record: <b>${esc(rate(sf))}</b> delivered (${num(sf.delivered)} of ${num(sf.n)}) · near base rate</span></div>` : ''}
      <h3 class="ev-h3" title="Share of funded grants that posted a final report or progress update">Delivery rate by group</h3>
      ${rateChart(b)}
      <h3 class="ev-h3" title="Delivery also varies with the size of the ask; comparing within each band separates the gate from ask size">Gate within each ask band</h3>
      ${withinAskChart(b)}
      <dl class="ev-counts">
        <div><dt>Funded grants</dt><dd>${num(c.funded_ai_safety_grants)}</dd></div>
        <div><dt>Delivered</dt><dd>${num(c.delivered)}</dd></div>
        <div><dt>No report</dt><dd>${num(c.no_report)}</dd></div>
        ${ex('In progress', c.in_progress)}${ex('Not funded', c.not_funded_excluded)}${ex('Prizes', c.funded_non_grant_excluded)}
      </dl>
      <div class="ev-discs">
        <details class="disclose ev-disc"><summary>Table</summary>${rateTable(b)}</details>
        <details class="disclose ev-disc"><summary>Labelling rule</summary><p class="ev-rule">${esc(b.label_rule)}</p></details>
        <details class="disclose ev-disc"><summary>Limitations <span class="ev-sumn">${num((b.limitations || []).length)}</span></summary><ol class="ev-lim">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>
        ${sensitivityHtml(b)}
        ${examplesHtml(b)}
      </div>
    </div></section>`;
}

function secHead(ic, title, sub = '', right = '') {
  return `<div class="card-head ev-head"><span class="ev-hic">${icon(ic)}</span><div class="ev-ht"><h2>${esc(title)}</h2>${sub ? `<span class="sub">${sub}</span>` : ''}</div>${right}</div>`;
}

function overridesHtml(o) {
  const head = secHead('flag', 'Funder overrides', `<span title="Theses on this machine; demo persona runs are left out">${plural(o.sessions, 'thesis', 'theses')}${o.decisions ? ` · ${plural(o.decisions, 'decision')}` : ''} · demo excluded</span>`);
  if (!o.decisions) {
    return `<section class="card ev-sec" id="ev-overrides">${head}
    <div class="card-body"><p class="ev-empty-line">${icon('flag')}Record decisions in a real thesis to fill this in.</p></div></section>`;
  }
  const fig = (k, v, s = '', t = '') => `<div class="ev-mini"${t ? ` title="${esc(t)}"` : ''}><span class="k">${esc(k)}</span><b>${v}</b>${s ? `<span class="s">${s}</span>` : ''}</div>`;
  return `<section class="card ev-sec" id="ev-overrides">${head}
    <div class="card-body"${o.caveat ? ` title="${esc(o.caveat)}"` : ''}>
      <div class="ev-minis">
        ${fig('Decisions', num(o.decisions), `${num(o.fund)} fund · ${num(o.maybe)} maybe · ${num(o.pass)} pass`)}
        ${fig('Funded, top 5', num(o.fund_in_top5), o.fund ? `of ${num(o.fund)}` : '', 'Funded from the tool’s top 5')}
        ${fig('Funded, failed gate', num(o.fund_gate_failed), '', 'Funded despite failing the gate')}
        ${fig('Funded, off shortlist', num(o.fund_outside_shortlist), '', 'Funded from outside the shortlist')}
        ${fig('Passed, top 3', num(o.pass_in_top3), '', 'Passed on a top 3 option')}
        ${fig('Mean rank', o.mean_rank_funded != null || o.mean_rank_passed != null ? `${o.mean_rank_funded ?? '—'}<small> funded</small> · ${o.mean_rank_passed ?? '—'}<small> passed</small>` : '—', '', 'Mean tool rank of options funded and passed')}
      </div>
      <h3 class="ev-h3">Notes</h3>
      ${o.notes?.length ? `<ul class="ev-notes">${o.notes.map((n) => { const d = DECISION[n.decision] || { label: n.decision, cls: 'neutral' }; return `<li><div class="ev-note-top"><span class="badge ${esc(d.cls)} square">${esc(d.label)}</span><span class="ev-note-t" data-content>${esc(n.title)}</span><span class="ev-note-r" title="Tool rank">${n.rank != null ? `#${num(n.rank)}` : '—'}</span></div><p class="words quote">${esc(n.note)}</p></li>`; }).join('')}</ul>`
        : `<p class="ev-empty-line">${icon('quote')}No notes yet.</p>`}
    </div></section>`;
}

function blindHtml(ratings, canDownload) {
  return `<section class="card ev-sec" id="ev-blind">
    ${secHead('users', 'Blind comparison', '<span title="Options without any tool score, rated by a person, then compared with the gate and the fit ranking">No tool scores shown</span>')}
    <div class="card-body">
      <ol class="ev-steps">
        <li><span class="n">1</span><div>
          <button class="btn ${canDownload ? 'primary' : ''}" id="ev-blind-dl" title="Twenty options close to the most recent finished thesis, with no gate result or fit score. The answer key stays on this machine; each download writes a new one." ${canDownload ? '' : 'disabled aria-describedby="ev-blind-why"'}>${icon('download')}Download blind set</button>
          ${canDownload ? '' : `<p class="ev-fine" id="ev-blind-why">${icon('lock', 'ev-fi')}Record a first read in any thesis first.</p>`}</div></li>
        <li><span class="n">2</span><div><h4>Rate 1 to 5</h4><p class="ev-cols"><code>would_fund_1_to_5</code> <code>can_use_money_well_1_to_5</code></p></div></li>
        <li><span class="n">3</span><div>
          <div class="ev-drop" id="ev-drop"><input type="file" id="ev-file" accept=".csv,text/csv" class="sr-only">
            <div class="ev-drop-in">${icon('upload')}<div><b>Drop rated CSV</b><span>or <label for="ev-file" class="ev-pick" tabindex="0" role="button">choose file</label></span></div></div>
            <label class="field ev-rater"><span>Rater</span><input class="input" id="ev-rater" placeholder="Name or initials" autocomplete="off"></label></div>
          <p class="ev-fine" id="ev-up-msg" role="status"></p></div></li>
      </ol>
      <h3 class="ev-h3">Ratings</h3>
      <div id="ev-ratings">${ratingsHtml(ratings)}</div>
    </div></section>`;
}
function ratingsHtml(ratings) {
  if (!ratings?.length) return `<p class="ev-empty-line">${icon('users')}None yet. Upload a rated sheet.</p>`;
  return `<ul class="ev-raters">${ratings.map((r) => `<li><div class="ev-rater-who"><span class="thesis-avatar sm" aria-hidden="true">${esc(String(r.rater || '?').trim().charAt(0).toUpperCase())}</span><div><b data-content>${esc(r.rater)}</b><span>${plural(r.n, 'item')} · ${esc(fmtDateTime(r.at))}</span></div></div>
      <div class="ev-rater-fig" title="Spearman's ρ between the tool's fit score and “would fund”"><span>Fit agreement</span><b>${r.spearman_fit_vs_would_fund != null ? `ρ = ${esc(r.spearman_fit_vs_would_fund)}` : '—'}</b></div>
      <div class="ev-rater-fig" title="A rating of 3 or more on “can use the money well” counts as a pass"><span>Gate agreement</span><b>${r.gate_agreement != null ? esc(pct(r.gate_agreement)) : '—'}</b></div></li>`).join('')}</ul>`;
}

function ablationHtml(a) {
  if (!a?.results?.length) return `<section class="card ev-sec" id="ev-ablation">${secHead('terminal', 'Chat model comparison')}
    <div class="card-body">${emptyState({ ic: 'terminal', title: 'Set a Claude key, then run node scripts/ablation.js.' })}</div></section>`;
  return `<section class="card ev-sec" id="ev-ablation">
    ${secHead('terminal', 'Chat model comparison', `<span title="${esc(`Claude as a chat model, given only the funder's words. Run ${fmtDateTime(a.generated_at)}`)}">Same funder words</span>`)}
    <div class="card-body">
      ${a.results.map((r) => `<div class="ev-ab">
        <div class="ev-ab-h"><h4>${r.persona ? 'Demo persona' : 'Thesis'} <span class="ev-mono">${esc(r.session)}</span></h4></div>
        <div class="table-wrap"><table class="table ev-abt">
          <thead><tr><th></th><th class="num">${icon('target')}ThesisMap</th><th class="num">${icon('terminal')}Chat model</th></tr></thead>
          <tbody>
            <tr><th scope="row">Suggested</th><td class="num"><b>${num(r.thesismap_shortlist)}</b></td><td class="num"><b>${num(r.suggestions)}</b></td></tr>
            <tr><th scope="row" title="Asking for money on these platforms now">Open asks now</th><td class="num"><b>${num(r.thesismap_shortlist)}</b><small> / ${num(r.thesismap_shortlist)}</small></td><td class="num"><b>${num(r.matched_open_listing)}</b><small> / ${num(r.suggestions)}</small></td></tr>
            <tr><th scope="row" title="On a record or by exception. High by construction: the shortlist is drawn from gate passes.">Pass gate</th><td class="num"><b>${num(r.thesismap_shortlist_pass_gate)}</b><small> / ${num(r.thesismap_shortlist)}</small></td><td class="num faint" title="Not applicable">—</td></tr>
            <tr><th scope="row">Source link</th><td class="num faint" title="Not applicable: every claim carries its own source">—</td><td class="num"><b>${num(r.with_source_link)}</b><small> / ${num(r.suggestions)}</small></td></tr>
            <tr><th scope="row">Link resolves</th><td class="num faint" title="Not applicable">—</td><td class="num"><b>${num(r.source_link_resolves)}</b><small> / ${num(r.with_source_link)}</small></td></tr>
            <tr title="Chat-model suggestions that are also on ThesisMap's shortlist"><th scope="row">Overlap</th><td class="num" colspan="2"><b>${num(r.overlap_with_shortlist)}</b><small> in both</small></td></tr>
          </tbody></table></div>
        ${r.rows?.length ? `<details class="disclose ev-disc"><summary>Chat model's suggestions <span class="ev-sumn">${num(r.rows.length)}</span></summary><ol class="ev-sugg">${r.rows.map((x) => `<li><div class="ev-ex-top"><span class="ev-ex-t">${esc(x.name)}</span>${x.matched_listing ? '<span class="ev-outcome yes">Open listing</span>' : '<span class="ev-outcome no">No open listing</span>'}</div>
          <div class="ev-ex-meta">${esc(x.organisation || '')}${x.source_url ? ` · ${srcLink(x.source_url, 'Source it gave')}` : ''}${x.source_resolves === false ? ' · link did not resolve' : ''}</div>
          <p class="ev-why">${esc(x.why)}</p></li>`).join('')}</ol></details>` : ''}
      </div>`).join('')}
      ${a.note ? `<details class="disclose ev-disc"><summary>Method</summary><p class="ev-rule">${esc(a.note)}</p></details>` : ''}
    </div></section>`;
}

function wireTooltip(host) {
  const tip = document.createElement('div');
  tip.className = 'ev-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  host.appendChild(tip);
  const show = (row) => {
    let d; try { d = JSON.parse(row.dataset.tip); } catch { return; }
    tip.replaceChildren();
    const h = document.createElement('div'); h.className = 'tt-h'; h.textContent = d.label; tip.appendChild(h);
    const line = (v, k) => { const r = document.createElement('div'); r.className = 'tt-r'; const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; r.append(b, s); tip.appendChild(r); };
    if (d.pair) d.pair.forEach(([lab, rt, ci, dd, n]) => line(rt, `${lab} · ${dd} of ${n} · 95% interval ${ci}`));
    else { line(d.rate, 'delivered a report'); line(d.ci, '95% interval'); line(`${d.d} / ${d.nr}`, 'delivered / no report'); if (d.ip) line(String(d.ip), 'in progress, excluded'); }
    tip.hidden = false;
    const r = row.querySelector('.ev-plot').getBoundingClientRect(); const hr = host.getBoundingClientRect();
    const x = Math.min(Math.max(r.left - hr.left + r.width / 2 - 130, 0), hr.width - 260);
    tip.style.left = `${x}px`; tip.style.top = `${r.top - hr.top - tip.offsetHeight - 8}px`;
  };
  const hide = () => { tip.hidden = true; };
  $$('.ev-row', host).forEach((row) => {
    row.addEventListener('pointerenter', () => show(row)); row.addEventListener('pointerleave', hide);
    row.addEventListener('focus', () => show(row)); row.addEventListener('blur', hide);
  });
}

export async function render(host) {
  const [e, sessions, cfg] = await Promise.all([api('/api/eval'), api('/api/sessions').catch(() => []), api('/api/config').catch(() => null)]);
  const canDownload = sessions.some((s) => s.stage === 'results');
  const b = e.backtest;
  host.innerHTML = `
  <div class="page-head"><div class="titles"><h1>Evaluation</h1></div></div>
  <nav class="ev-jump" aria-label="Sections"><a href="#ev-backtest" data-jump>${icon('evaluation')}Back-test</a><a href="#ev-overrides" data-jump>${icon('flag')}Overrides</a><a href="#ev-blind" data-jump>${icon('users')}Blind set</a><a href="#ev-ablation" data-jump>${icon('terminal')}Chat model</a></nav>
  <div class="ev-stack">
    ${backtestHtml(b, cfg?.gate?.small_ask_without_record_usd || 10000)}
    <div class="ev-two">${overridesHtml(e.overrides)}${blindHtml(e.blind_ratings, canDownload)}</div>
    ${ablationHtml(e.ablation)}
  </div>`;

  // In-page jumps without touching the hash router.
  $$('[data-jump]', host).forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); const t = $(a.getAttribute('href'), host); t?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); t?.setAttribute('tabindex', '-1'); t?.focus({ preventScroll: true }); }));
  host.style.position = 'relative';
  wireTooltip(host);

  // Blind set download: fetched so a 409 is explained rather than saved as a file.
  $('#ev-blind-dl', host)?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const res = await fetch('/api/eval/blind-set?n=20');
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || `HTTP ${res.status}`); }
      const blob = await res.blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `thesismap-blind-set-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Blind set downloaded');
    } catch (err) { toast(`Could not make a blind set: ${err.message}`, { kind: 'error', ms: 5000 }); }
    btn.disabled = false;
  });

  // Ratings upload: file picker or drag and drop.
  const drop = $('#ev-drop', host), file = $('#ev-file', host), msg = $('#ev-up-msg', host);
  $('.ev-pick', host)?.addEventListener('keydown', (k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); file.click(); } });
  const upload = async (f) => {
    if (!f) return;
    msg.textContent = `Reading ${f.name}…`;
    drop.classList.add('busy');
    try {
      const rater = $('#ev-rater', host).value.trim() || f.name.replace(/\.csv$/i, '');
      const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater } });
      if (r.error) throw new Error(r.error);
      msg.textContent = '';
      toast(`Imported ${plural(r.n, 'rating')}`);
      const fresh = await api('/api/eval');
      $('#ev-ratings', host).innerHTML = ratingsHtml(fresh.blind_ratings);
    } catch (err) { msg.textContent = err.message; toast(err.message, { kind: 'error', ms: 5000 }); }
    drop.classList.remove('busy'); file.value = '';
  };
  file?.addEventListener('change', () => upload(file.files[0]));
  ['dragenter', 'dragover'].forEach((t) => drop?.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop?.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.remove('over'); }));
  drop?.addEventListener('drop', (ev) => upload(ev.dataTransfer?.files?.[0]));
}
