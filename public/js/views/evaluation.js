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
    <div class="ev-legend"><span class="lg"><i class="lg-dot pass"></i>Passes gate</span><span class="lg"><i class="lg-dot fail"></i>Fails gate</span><span class="lg"><i class="lg-dot acc"></i>Other groups</span><span class="lg"><i class="lg-wh"></i>95% confidence interval</span><span class="lg"><i class="lg-base"></i>Base rate ${pct(base)}</span></div>
    ${groups.map((gr) => `<div class="ev-group">
      <div class="ev-ghead"><h4>${esc(gr.title)}</h4><span class="muted">${esc(gr.sub)}</span>${gr.p != null ? `<span class="ev-p">Fisher exact p = ${esc(pFmt(gr.p))} · ${esc(sig(gr.p))}</span>` : ''}</div>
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
  return `<details class="disclose ev-disc"><summary>Sensitivity to the gate's settings</summary>
    <p class="ev-dnote">The same back-test with the ask limit for applicants without a verified record changed, and with unknown checks counted as fails (the shipped default) or as passes.</p>
    <div class="table-wrap ev-tw"><table class="table"><thead><tr><th>Ask limit without a verified record</th><th>Unknown counts as</th><th class="num">Passes: rate</th><th class="num">n</th><th class="num">Fails: rate</th><th class="num">n</th></tr></thead>
    <tbody>${b.sensitivity.map((r) => `<tr><td class="tnum">${esc(money(r.value))}</td><td>${esc(r.unknown_is)}</td><td class="num"><b>${esc(rate(r.pass))}</b></td><td class="num">${num(r.pass?.n)}</td><td class="num"><b>${esc(rate(r.fail))}</b></td><td class="num">${num(r.fail?.n)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

function examplesHtml(b) {
  const ex = b.examples || {};
  const list = (arr) => arr.map((x) => `<li><div class="ev-ex-top"><span class="ev-ex-t">${link(x.url, x.title)}</span><span class="ev-outcome ${x.label === 'delivered' ? 'yes' : 'no'}">${x.label === 'delivered' ? 'Delivered a report' : x.label === 'no_report' ? 'No report' : esc(x.label)}</span></div>
    <div class="ev-ex-meta">${esc(x.creator || '')}${x.creator ? ' · ' : ''}asked ${esc(money(x.ask))} · ${esc(fmtDate(x.created_at))}</div>
    ${x.reasons?.length ? `<ul class="ev-ex-r">${x.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</li>`).join('');
  if (!ex.pass?.length && !ex.fail?.length) return '';
  return `<details class="disclose ev-disc"><summary>Examples from the back-test (${num((ex.pass || []).length)} passing, ${num((ex.fail || []).length)} failing)</summary>
    <div class="ev-ex-cols"><div><h4 class="ev-ex-h">${icon('check')}Passed the reconstructed gate</h4><ol class="ev-ex">${list(ex.pass || [])}</ol></div>
    <div><h4 class="ev-ex-h fail">${icon('x')}Failed it</h4><ol class="ev-ex">${list(ex.fail || [])}</ol></div></div></details>`;
}

function backtestHtml(b, smallAsk = 10000) {
  if (!b) return `<section class="card ev-sec" id="ev-backtest">${secHead('evaluation', 'Back-test of the quality gate', 'Not run yet')}<div class="card-body">${emptyState({ ic: 'evaluation', title: 'No back-test on this machine', body: 'Run <code>node scripts/backtest.js</code> to label historical Manifund grants and test the gate against them.' })}</div></section>`;
  const c = b.counts;
  const base = c.delivered / Math.max(1, c.delivered + c.no_report);
  const pg = b.by_gate?.pass, fg = b.by_gate?.fail;
  const p = b.significance?.by_gate;
  const w = b.meta?.window;
  return `<section class="card ev-sec" id="ev-backtest">
    ${secHead('evaluation', 'Back-test of the quality gate', `Historical Manifund AI safety grants${w ? `, created ${esc(fmtDate(w.from))} to ${esc(fmtDate(w.to))}` : ''} · run ${esc(fmtDateTime(b.generated_at))}`)}
    <div class="card-body">
      <div class="ev-stats">
        <div class="ev-stat"><span class="k"><span class="ev-gi pass">${icon('check')}</span>Gate passes delivered</span><b>${esc(rate(pg))}</b><span class="s">${num(pg?.delivered)} of ${num(pg?.n)} grants</span></div>
        <div class="ev-stat"><span class="k"><span class="ev-gi fail">${icon('x')}</span>Gate fails delivered</span><b>${esc(rate(fg))}</b><span class="s">${num(fg?.delivered)} of ${num(fg?.n)} grants</span></div>
        <div class="ev-stat"><span class="k">Base rate</span><b>${esc(pct(base))}</b><span class="s">${num(c.delivered)} of ${num(c.delivered + c.no_report)} with a known outcome</span></div>
        ${p != null ? `<div class="ev-stat"><span class="k">Difference</span><b>${pg?.rate != null && fg?.rate != null ? `${pg.rate >= fg.rate ? '+' : '−'}${Math.round(Math.abs(pg.rate - fg.rate) * 100)} pts` : '—'}</b><span class="s">p = ${esc(pFmt(p))}, two-sided Fisher exact test</span></div>` : ''}
      </div>
      ${p != null ? `<div class="callout info ev-honest">${icon('info')}<div>${p < 0.05
        ? `<b>The difference is significant at the 5% level</b> (p = ${esc(pFmt(p))}), on small samples.`
        : `<b>Not statistically significant.</b> Gate passes delivered a report more often than gate fails (${esc(rate(pg))} against ${esc(rate(fg))}), but with ${num(pg?.n)} and ${num(fg?.n)} grants the difference could be chance (p = ${esc(pFmt(p))}). Read it as indicative only.`}
        ${b.significance?._note ? `<span class="ev-fine">${esc(String(b.significance._note).replace(/delivered vs no_report/g, 'delivered against no report'))}</span>` : ''}</div></div>` : ''}
      ${(() => {
        const sf = b.by_gate_within_ask?.['<10k']?.fail;
        if (!sf?.n) return '';
        return `<div class="callout warn ev-honest">${icon('warn')}<div><b>Scored without the small-ask exception.</b> The live gate lets first asks of ${esc(money(smallAsk))} or less through without a record, labelled "passes by exception". Here such grants count as fails; those under $10k delivered ${num(sf.delivered)} of ${num(sf.n)} (${esc(rate(sf))}), close to the ${esc(pct(base))} base rate. So read an exception pass as the base rate, not the ${esc(rate(pg))} of a pass on a record.</div></div>`;
      })()}
      <h3 class="ev-h3">Delivery rate by group</h3>
      <p class="ev-cap">Share of funded grants that posted a final report or progress update, with 95% confidence intervals. The dashed line is the base rate.</p>
      ${rateChart(b)}
      <h3 class="ev-h3">Gate result within each ask band</h3>
      <p class="ev-cap">Delivery also varies with the size of the ask; comparing within each band separates the gate from ask size.</p>
      ${withinAskChart(b)}
      <dl class="ev-counts">
        <div><dt>Funded AI safety grants</dt><dd>${num(c.funded_ai_safety_grants)}</dd></div>
        <div><dt>Delivered</dt><dd>${num(c.delivered)}</dd></div>
        <div><dt>No report</dt><dd>${num(c.no_report)}</dd></div>
        <div><dt>In progress (excluded)</dt><dd>${num(c.in_progress)}</dd></div>
        <div><dt>Not funded (excluded)</dt><dd>${num(c.not_funded_excluded)}</dd></div>
        <div><dt>Prizes and certificates (excluded)</dt><dd>${num(c.funded_non_grant_excluded)}</dd></div>
      </dl>
      <div class="ev-discs">
        <details class="disclose ev-disc"><summary>Show as a table</summary>${rateTable(b)}</details>
        <details class="disclose ev-disc"><summary>How the outcome is labelled</summary><p class="ev-rule">${esc(b.label_rule)}</p></details>
        <details class="disclose ev-disc"><summary>Limitations (${num((b.limitations || []).length)})</summary><ol class="ev-lim">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>
        ${sensitivityHtml(b)}
        ${examplesHtml(b)}
      </div>
    </div></section>`;
}

function secHead(ic, title, sub, right = '') {
  return `<div class="card-head ev-head"><span class="ev-hic">${icon(ic)}</span><div class="ev-ht"><h2>${esc(title)}</h2>${sub ? `<span class="sub">${sub}</span>` : ''}</div>${right}</div>`;
}

function overridesHtml(o) {
  if (!o.decisions) {
    return `<section class="card ev-sec" id="ev-overrides">
    ${secHead('flag', 'Where funders override the tool', `${plural(o.sessions, 'thesis', 'theses')} on this machine · demo persona excluded`)}
    <div class="card-body"><div class="ev-notyet">${icon('flag')}<div><b>Not enough real use yet.</b> This fills in as funders record decisions in their own theses: how often they fund the tool's top picks, fund something that failed the gate, or pass on a top-three option, with their notes in their own words. Demo-persona runs are left out on purpose.</div></div></div></section>`;
  }
  const fig = (k, v, s = '') => `<div class="ev-mini"><span class="k">${esc(k)}</span><b>${v}</b>${s ? `<span class="s">${s}</span>` : ''}</div>`;
  return `<section class="card ev-sec" id="ev-overrides">
    ${secHead('flag', 'Where funders override the tool', `${plural(o.sessions, 'thesis', 'theses')} and ${plural(o.decisions, 'decision')} on this machine · demo persona excluded`)}
    <div class="card-body">
      ${o.caveat ? `<div class="callout info ev-caveat">${icon('info')}<div>${esc(o.caveat)}</div></div>` : ''}
      <div class="ev-minis">
        ${fig('Decisions', num(o.decisions), `${num(o.fund)} fund · ${num(o.maybe)} maybe · ${num(o.pass)} pass`)}
        ${fig('Funded from the top 5', num(o.fund_in_top5), o.fund ? `of ${num(o.fund)} funded` : '')}
        ${fig('Funded despite failing the gate', num(o.fund_gate_failed))}
        ${fig('Funded from outside the shortlist', num(o.fund_outside_shortlist))}
        ${fig('Passed on a top 3 option', num(o.pass_in_top3))}
        ${fig('Mean tool rank', o.mean_rank_funded != null || o.mean_rank_passed != null ? `${o.mean_rank_funded ?? '—'}<small> funded</small> · ${o.mean_rank_passed ?? '—'}<small> passed</small>` : '—')}
      </div>
      <h3 class="ev-h3">Funders' notes</h3>
      ${o.notes?.length ? `<ul class="ev-notes">${o.notes.map((n) => { const d = DECISION[n.decision] || { label: n.decision, cls: 'neutral' }; return `<li><div class="ev-note-top"><span class="badge ${esc(d.cls)} square">${esc(d.label)}</span><span class="ev-note-t">${esc(n.title)}</span><span class="ev-note-r">${n.rank != null ? `Tool rank #${num(n.rank)}` : 'Not ranked'}</span></div><p class="words quote">${esc(n.note)}</p></li>`; }).join('')}</ul>`
        : `<p class="ev-empty-line">${icon('quote')}No notes yet. When a funder records a decision with a note in their own thesis, it appears here in their words.</p>`}
    </div></section>`;
}

function blindHtml(ratings, canDownload) {
  return `<section class="card ev-sec" id="ev-blind">
    ${secHead('users', 'Blind comparison with experienced grantmakers', 'Options without any tool score, rated by a person, then compared with the gate and the fit ranking')}
    <div class="card-body">
      <ol class="ev-steps">
        <li><span class="n">1</span><div><h4>Download a blind set</h4><p>Twenty options close to the most recent finished thesis: what each applicant says and their ask, with no gate result or fit score. The answer key stays on this machine.</p>
          <button class="btn ${canDownload ? 'primary' : ''}" id="ev-blind-dl" ${canDownload ? '' : 'disabled aria-describedby="ev-blind-why"'}>${icon('download')}Download a blind set of 20</button>
          ${canDownload ? '<p class="ev-fine">Each download writes a new answer key; ratings are matched to the most recent one.</p>' : `<p class="ev-fine" id="ev-blind-why">${icon('lock', 'ev-fi')}Needs one finished thesis first (first read recorded), because the set is drawn from options close to that funder.</p>`}</div></li>
        <li><span class="n">2</span><div><h4>Have a grantmaker rate it</h4><p>Two columns, 1 to 5: <code>would_fund_1_to_5</code> and <code>can_use_money_well_1_to_5</code>, plus an optional comment.</p></div></li>
        <li><span class="n">3</span><div><h4>Upload the rated sheet</h4>
          <div class="ev-drop" id="ev-drop"><input type="file" id="ev-file" accept=".csv,text/csv" class="sr-only">
            <div class="ev-drop-in">${icon('upload')}<div><b>Drop the rated CSV here</b><span>or <label for="ev-file" class="ev-pick" tabindex="0" role="button">choose a file</label></span></div></div>
            <label class="field ev-rater"><span>Rater</span><input class="input" id="ev-rater" placeholder="Name or initials" autocomplete="off"></label></div>
          <p class="ev-fine" id="ev-up-msg" role="status"></p></div></li>
      </ol>
      <h3 class="ev-h3">Results</h3>
      <div id="ev-ratings">${ratingsHtml(ratings)}</div>
    </div></section>`;
}
function ratingsHtml(ratings) {
  if (!ratings?.length) return `<p class="ev-empty-line">${icon('users')}No ratings yet. Agreement with the gate and the fit ranking appears here once a rated sheet is uploaded.</p>`;
  return `<ul class="ev-raters">${ratings.map((r) => `<li><div class="ev-rater-who"><span class="thesis-avatar sm" aria-hidden="true">${esc(String(r.rater || '?').trim().charAt(0).toUpperCase())}</span><div><b>${esc(r.rater)}</b><span>${plural(r.n, 'item')} · ${esc(fmtDateTime(r.at))}</span></div></div>
      <div class="ev-rater-fig"><span>Rank agreement with fit</span><b>${r.spearman_fit_vs_would_fund != null ? `ρ = ${esc(r.spearman_fit_vs_would_fund)}` : '—'}</b></div>
      <div class="ev-rater-fig"><span>Agreement with the gate</span><b>${r.gate_agreement != null ? esc(pct(r.gate_agreement)) : '—'}</b></div></li>`).join('')}</ul>
    <p class="ev-fine">Rank agreement is Spearman's ρ between the tool's fit score and "would fund". Gate agreement counts a rating of 3 or more on "can use the money well" as a pass.</p>`;
}

function ablationHtml(a) {
  if (!a?.results?.length) return `<section class="card ev-sec" id="ev-ablation">${secHead('terminal', 'Against a plain chat model', 'Not run on this machine')}
    <div class="card-body">${emptyState({ ic: 'terminal', title: 'Not run yet', body: 'Needs a Claude key in <code>THESISMAP_ANTHROPIC_API_KEY</code>, then <code>node scripts/ablation.js</code>. It gives a chat model only the funder\'s own words and checks its suggestions against the same open listings and the same quality gate.' })}</div></section>`;
    return `<section class="card ev-sec" id="ev-ablation">
    ${secHead('terminal', 'Against a plain chat model', `Claude as a chat model, given only the funder's words · run ${esc(fmtDateTime(a.generated_at))}`)}
    <div class="card-body">
      <p class="ev-cap">${esc(a.note)}</p>
      ${a.results.map((r) => `<div class="ev-ab">
        <div class="ev-ab-h"><h4>${r.persona ? 'Demo persona' : 'Thesis'} <span class="ev-mono">${esc(r.session)}</span></h4></div>
        <div class="ev-cmp">
          <div class="ev-cmp-col"><div class="ev-cmp-t">${icon('shieldCheck')}Two different answers to the same words</div>
            <div class="ev-cmp-r"><span>${icon('target')}ThesisMap: open asks you could act on now</span><b>${num(r.thesismap_shortlist)}<small> listed</small></b></div>
            <div class="ev-cmp-r"><span>Of those, pass the quality gate (on a record or by exception)</span><b>${num(r.thesismap_shortlist_pass_gate)}<small> of ${num(r.thesismap_shortlist)}</small></b></div>
            <div class="ev-cmp-r"><span>${icon('terminal')}Chat model: names it suggested</span><b>${num(r.suggestions)}<small> named</small></b></div>
            <div class="ev-cmp-r"><span>Of those, asking for money on these platforms now</span><b>${num(r.matched_open_listing)}<small> of ${num(r.suggestions)}</small></b></div>
            <p class="ev-fine"><b>Not a contest of quality.</b> The chat model is good at naming established groups and programmes, and its list is worth reading. It cannot say who is asking for money now, whether they can use it well, or which of their claims are verified. That is what ThesisMap adds: live asks, the gate before fit, and a status and a source on every claim. The gate figure is high by construction, since the shortlist is drawn from gate passes.</p>
          </div>
          <div class="ev-cmp-col"><div class="ev-cmp-t">${icon('terminal')}The chat model's suggestions</div>
            <div class="ev-cmp-r"><span>Suggestions</span><b>${num(r.suggestions)}</b></div>
            <div class="ev-cmp-r"><span>With a source link</span><b>${num(r.with_source_link)}<small> of ${num(r.suggestions)}</small></b></div>
            <div class="ev-cmp-r"><span>Source link resolves</span><b>${num(r.source_link_resolves)}<small> of ${num(r.with_source_link)}</small></b></div>
            <div class="ev-cmp-r"><span>Match an open listing</span><b>${num(r.matched_open_listing)}<small> of ${num(r.suggestions)}</small></b></div>
            <div class="ev-cmp-r"><span>Overlap with ThesisMap's shortlist</span><b>${num(r.overlap_with_shortlist)}</b></div>
          </div>
        </div>
        ${r.rows?.length ? `<details class="disclose ev-disc"><summary>Read the chat model's ${num(r.rows.length)} suggestions</summary><ol class="ev-sugg">${r.rows.map((x) => `<li><div class="ev-ex-top"><span class="ev-ex-t">${esc(x.name)}</span>${x.matched_listing ? '<span class="ev-outcome yes">Open listing</span>' : '<span class="ev-outcome no">No open listing</span>'}</div>
          <div class="ev-ex-meta">${esc(x.organisation || '')}${x.source_url ? ` · ${srcLink(x.source_url, 'Source it gave')}` : ''}${x.source_resolves === false ? ' · link did not resolve' : ''}</div>
          <p class="ev-why">${esc(x.why)}</p></li>`).join('')}</ol></details>` : ''}
      </div>`).join('')}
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
  <div class="page-head"><div class="titles"><h1>Evaluation</h1><p class="desc">How far to trust the tool: the quality gate tested against what past grantees delivered, where funders overrule it, blind ratings by experienced grantmakers, and a plain chat model given the same words.</p></div></div>
  <nav class="ev-jump" aria-label="Sections"><a href="#ev-backtest" data-jump>${icon('evaluation')}Back-test</a><a href="#ev-overrides" data-jump>${icon('flag')}Overrides</a><a href="#ev-blind" data-jump>${icon('users')}Blind comparison</a><a href="#ev-ablation" data-jump>${icon('terminal')}Chat model</a></nav>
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
      toast('Blind set downloaded. The answer key stays on this machine.');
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
      msg.textContent = `Imported ${plural(r.n, 'rating')} from ${rater}.`;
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
