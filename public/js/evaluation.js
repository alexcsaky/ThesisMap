// Companion document: evaluation. Back-test of the gate, where funders override the tool, a blind set for
// grantmakers, and the comparison with a plain chat model. Every figure comes from GET /api/eval.
import { $, esc, link, api, fmtDateTime, q, labelTables } from './util.js';

const pctOf = (g) => (g?.rate != null ? `${Math.round(g.rate * 100)}%` : '—');
const ci = (g) => (g?.ci ? `${Math.round(g.ci[0] * 100)}–${Math.round(g.ci[1] * 100)}%` : '—');

function rateRow(label, g, base) {
  return `<tr><td>${esc(label)}</td><td class="num r">${esc(g?.n ?? 0)}</td><td class="num r">${esc(g?.delivered ?? 0)}</td><td class="num r"><b>${pctOf(g)}</b></td><td class="num r faint">${ci(g)}</td><td class="rate-cell"><span class="rate-track"><span class="rate-ci" style="left:${g?.ci ? g.ci[0] * 100 : 0}%;width:${g?.ci ? (g.ci[1] - g.ci[0]) * 100 : 0}%"></span>${base != null ? `<span class="rate-base" style="left:${base}%"></span>` : ''}<span class="rate-dot" style="left:${(g?.rate || 0) * 100}%"></span></span></td></tr>`;
}

const askBand = (k) => String(k).replace(/^<\s*(\d+)k$/, 'under $$$1k').replace(/^(\d+)-(\d+)k$/, '$$$1k–$$$2k').replace(/^(\d+)k\+$/, '$$$1k or more');

export async function renderEvaluation(main) {
  main.innerHTML = '<div class="companion view-in"><div class="ph"><span class="ph-note">Reading the evaluation results…</span><i></i><i></i><i></i></div></div>';
  const nav = main.dataset.nav;
  const e = await api('/api/eval');
  if (main.dataset.nav !== nav) return;
  const b = e.backtest, o = e.overrides, a = e.ablation;
  const base = b ? Math.round((100 * b.counts.delivered) / Math.max(1, b.counts.delivered + b.counts.no_report)) : null;
  const pv = b?.fisher || b?.p_values || b?.significance;
  main.innerHTML = `<div class="companion view-in">
    <header class="doc-head">
      <p class="kicker"><span class="acc">ThesisMap</span> · Companion document</p>
      <h1 class="doc-title">How well does it work?</h1>
      <p class="doc-dek">Four tests of the tool: whether the quality gate predicts delivery, where funders overrule it, how it compares with experienced grantmakers, and how it compares with asking a chat model.</p>
    </header>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">1</span> A back-test of the quality gate</h2>
      ${b ? `<p>Historical Manifund AI safety grants, with the gate rebuilt from the signals available when each project started. Of ${esc(Number(b.counts.delivered) + Number(b.counts.no_report))} grants with a known outcome, ${esc(b.counts.delivered)} delivered a report: a base rate of <b>${base}%</b>.</p>
      <figure class="figure"><div class="table-wrap"><table class="data rates"><thead><tr><th>Group</th><th class="r">Grants</th><th class="r">Delivered</th><th class="r">Rate</th><th class="r">95% interval</th><th class="rate-h"><span class="rate-axis"><span>0%</span><span>50%</span><span>100%</span></span><span class="sr-only">Chart</span></th></tr></thead><tbody>
        ${`<tr class="base-row"><td colspan="5" class="faint">Base rate: every funded grant with a known outcome</td><td class="rate-cell"><span class="rate-track"><span class="rate-base" style="left:${base}%"></span><span class="rate-base-l" style="left:${base}%">base rate ${base}%</span></span></td></tr>` + rateRow('The gate would have passed', b.by_gate?.pass, base)}
        ${rateRow('The gate would have failed', b.by_gate?.fail, base)}
        ${rateRow('Any verified prior signal', b.by_prior_signal?.yes, base)}
        ${rateRow('No verified prior signal', b.by_prior_signal?.no, base)}
        ${Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => rateRow(`Minimum ask ${askBand(k)}`, v, base)).join('')}
      </tbody></table></div>
      <figcaption><span class="fig-n">Table 1.</span> Delivery rate by group: the dot is the rate, the bar its 95% interval, the dashed line the base rate of ${base}%. ${pv?.by_gate != null ? `Gate pass against fail: Fisher p = ${esc(pv.by_gate)}, ${Number(pv.by_gate) < 0.05 ? 'statistically significant on a small sample' : 'not statistically significant; read as indicative'}.` : ''} Run ${esc(fmtDateTime(b.generated_at))}.</figcaption></figure>
      <p class="small muted">${esc(b.label_rule)}</p>
      <details class="limits"><summary>Limitations (${(b.limitations || []).length})</summary><ul class="small">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '<p class="muted">Not run yet: <code>node scripts/backtest.js</code>.</p>'}
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">2</span> Where funders override the tool</h2>
      <p>${esc(o.sessions)} real ${o.sessions === 1 ? 'session' : 'sessions'} on this machine (the demo persona is excluded), with ${esc(o.decisions)} decisions: ${esc(o.fund)} fund, ${esc(o.maybe)} maybe, ${esc(o.pass)} pass. Funded from the tool’s top five: ${esc(o.fund_in_top5)}. Funded despite failing the gate: ${esc(o.fund_gate_failed)}. Funded from outside the shortlist: ${esc(o.fund_outside_shortlist)}. Passed on one of the top three: ${esc(o.pass_in_top3)}.</p>
      ${o.caveat ? `<p class="small muted">${esc(o.caveat)}</p>` : ''}
      ${o.notes.length ? `<ul class="small">${o.notes.map((n) => `<li>${esc(n.decision)} on ${q(n.title)} (rank ${esc(n.rank ?? '—')}): ${q(n.note)}</li>`).join('')}</ul>` : ''}
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">3</span> A blind comparison with grantmakers</h2>
      <p>Download a set of options without any tool score, have an experienced grantmaker rate them (would fund; can use the money well), then upload the sheet to see how far they agree with the gate and the fit ranking. The answer key stays on this machine.</p>
      <div class="upload"><a class="btn" href="/api/eval/blind-set?n=20" download="thesismap-blind-set.csv">Download a blind set of 20</a><label class="btn quiet" for="up-ratings">Upload ratings…</label><input type="file" id="up-ratings" accept=".csv" class="sr-only"></div>
      <p class="small sans muted" id="ratings-msg" role="status"></p>
      ${e.blind_ratings.length ? `<ul class="small">${e.blind_ratings.map((r) => `<li>${esc(r.rater)}, ${esc(r.n)} items: rank agreement with fit ${esc(r.spearman_fit_vs_would_fund ?? '—')}; gate agreement ${r.gate_agreement != null ? `${Math.round(r.gate_agreement * 100)}%` : '—'}</li>`).join('')}</ul>` : '<p class="small muted">No ratings yet.</p>'}
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">4</span> Against a plain chat model</h2>
      ${a ? `<p>${esc(a.note)}</p>
      ${a.results.map((r) => `<div class="ablation"><div class="ab-col"><p class="label">A chat model, given the same words</p><p class="ab-num num">${esc(r.matched_open_listing)}<span class="of"> of ${esc(r.suggestions)}</span></p><p class="small">suggestions are open funding asks on these platforms; ${esc(r.matched_and_pass_gate)} of them pass the gate.</p></div><div class="ab-col"><p class="label">ThesisMap</p><p class="ab-num num">${esc(r.thesismap_shortlist_pass_gate)}<span class="of"> of ${esc(r.thesismap_shortlist)}</span></p><p class="small">shortlisted options pass the gate; every one is an open ask with sourced claims.</p></div></div>
      <p class="small muted">${esc(r.persona ? 'Demo persona' : r.session)}. ${esc(r.source_link_resolves)} of ${esc(r.with_source_link)} chat-model links resolve. Run with ${esc(a.model || 'Claude')}, ${esc(fmtDateTime(a.generated_at))}.</p>
      ${(r.rows || []).length ? `<details class="limits"><summary>What the chat model suggested (${esc(r.rows.length)})</summary><ol class="small abl-rows">${r.rows.map((x) => `<li><b>${link(x.source_url, x.name)}</b>${x.matched_listing ? ' <span class="tag">open listing</span>' : ' <span class="faint">· not an open funding ask on these platforms</span>'}${x.in_thesismap_shortlist ? ' <span class="tag accent">also on ThesisMap’s shortlist</span>' : ''}<br><span class="muted">${esc(x.why || '')}</span></li>`).join('')}</ol></details>` : ''}`).join('')}` : '<p class="muted">Not run: needs a Claude key (<code>THESISMAP_ANTHROPIC_API_KEY</code>), then <code>node scripts/ablation.js</code>.</p>'}
    </section>
  </div>`;
  labelTables(main);
  $('#up-ratings')?.addEventListener('change', async () => {
    const f = $('#up-ratings').files[0]; if (!f) return;
    try {
      const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater: f.name } });
      $('#ratings-msg').textContent = r.error || `Imported ${esc(r.n)} ratings.`;
      setTimeout(() => renderEvaluation(main), 900);
    } catch (err) { $('#ratings-msg').textContent = err.message; }
  });
}
