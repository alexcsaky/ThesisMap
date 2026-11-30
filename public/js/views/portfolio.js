// Portfolio: a starting point for spreading the budget over gate-passing options. Not a recommendation to fund.
import { $, $$, esc, money, moneyFull, pct, plural, emptyState, fitMeter, gateBadge, gateBadgeFor, isGateException, srcLink, fit100, fitBest } from '../util.js';
import { icon } from '../icons.js';
import { api, getResults, templateName, state } from '../api.js';
import { href } from '../shell.js';

const LEVELS = ['low', 'medium', 'high'];
const hostLabel = (u) => { try { return new URL(u).hostname.replace(/^www\.|^app\./, ''); } catch { return 'source'; } };

export async function render(host) {
  const [r, cfg] = await Promise.all([getResults(), api('/api/config').catch(() => null)]);
  const pf = r?.portfolio;
  const excLim = cfg?.gate?.small_ask_without_record_usd || 0;
  const head = `<div class="page-head">
      <div class="titles"><div class="pf-title"><h1>Portfolio</h1><span class="badge outline" title="One way your budget could be spread across gate-passing options: a starting point for your own judgement, not a recommendation to fund">Starting point</span></div></div>
      <div class="actions"><a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open pipeline</a></div>
    </div>`;

  if (!pf || pf.status !== 'ok') {
    host.innerHTML = `${head}<div class="card">${emptyState({ ic: 'portfolio', title: 'No portfolio yet', body: esc(pf?.note || 'Finish your thesis to build a starting point.'), actions: `<a class="btn primary" href="${href('thesis')}">${icon('thesis')}Open thesis</a>` })}</div>`;
    return undefined;
  }

  // Lookups from the same results payload.
  const ranked = [...(r.shortlist || []), ...(r.gate_failed_close || [])];
  const byId = new Map(ranked.map((x, i) => [x.id, { item: x, rank: i < (r.shortlist || []).length ? i + 1 : null }]));
  const stepNode = new Map((r.map?.nodes || []).filter((n) => n.kind === 'step').map((n) => [`${n.template}:${n.step}`, n]));
  const stepLabel = (key) => { const n = stepNode.get(key); const [t] = String(key || '').split(':'); return n ? { step: n.text, template: templateName(n.template) } : { step: key === 'none' ? 'No single step' : key, template: templateName(t) }; };

  const items = pf.items.map((it, i) => {
    const hit = byId.get(it.id);
    return { ...it, order: i + 1, rank: hit?.rank ?? null, gate: hit?.item?.gate, sourceLabel: hit?.item?.opportunity?.source_label || hostLabel(it.source_url), where: stepLabel(it.step), rests: hit?.item?.fit ? fitBest(hit.item.fit) : null };
  }).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.order - b.order);

  const B = pf.budget || 0;
  const share = (v) => (B ? v / B : 0);
  const scen = pf.scenarios || [];
  const weakest = scen.length ? scen.reduce((w, s) => (s.holds / Math.max(1, s.of) < w.holds / Math.max(1, w.of) ? s : w), scen[0]) : null;

  // Spread: "Threat model: step" -> amount, grouped by threat model.
  const spread = Object.entries(pf.spread || {}).map(([k, v]) => {
    const i = k.indexOf(': ');
    const template = i > 0 ? k.slice(0, i) : '';
    const step = i > 0 ? k.slice(i + 2) : k;
    const grants = items.filter((it) => it.where.template === template && it.where.step === step);
    return { key: k, template, step, amount: v, grants };
  });
  const groups = [];
  for (const s of spread) { let g = groups.find((x) => x.template === s.template); if (!g) groups.push((g = { template: s.template, rows: [], total: 0 })); g.rows.push(s); g.total += s.amount; }
  groups.sort((a, b) => b.total - a.total);
  groups.forEach((g) => g.rows.sort((a, b) => b.amount - a.amount));
  const maxSpread = Math.max(1, ...spread.map((s) => s.amount));

  // The starting point is computed from the ranking, before your decisions; say how they relate.
  const latest = new Map((state.session?.decisions || []).map((d) => [d.opportunity_id, d]));
  const decidedHere = items.filter((it) => latest.has(it.id));
  const committed = [...latest.values()].filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);
  const decNote = latest.size ? `<a class="pf-decnote" href="#/decisions" title="${esc(`This starting point is computed from the ranking alone; your decisions are not subtracted.${decidedHere.length ? ` ${plural(decidedHere.length, 'grant')} below already ${decidedHere.length === 1 ? 'has' : 'have'} a decision (marked).` : ''}`)}">${icon('decisions')}<span>Committed</span><b class="num">${esc(moneyFull(committed))}</b><span>(not included)</span></a>` : '';
  host.innerHTML = `${head}${decNote}
    <div class="pf-kpis">
      <div class="kpi" title="${esc(`From ${pf.budget_source}`)}"><div class="label">${icon('scale')}Budget</div><div class="figure">${esc(moneyFull(B))}</div></div>
      <div class="kpi"><div class="label"><i class="pf-sw"></i>Allocated</div><div class="figure">${esc(moneyFull(pf.allocated))}<small>${esc(pct(share(pf.allocated)))}</small></div><div class="foot">${esc(plural(items.length, 'grant'))}</div></div>
      <div class="kpi" title="Left for your own picks"><div class="label"><i class="pf-sw rest"></i>Remaining</div><div class="figure">${esc(moneyFull(pf.remaining))}<small>${esc(pct(share(pf.remaining)))}</small></div></div>
      ${weakest ? `<a class="kpi" href="#pf-stress" data-jump="pf-stress" title="${esc(`Worst case: ${worstText(weakest.label)}`)}"><div class="label">${icon('shield')}If a crux flips</div><div class="figure">${weakest.holds}<small>of ${weakest.of} still hold</small></div>${icon('arrowRight', 'go')}</a>` : ''}
    </div>

    <section class="card pf-alloc" aria-labelledby="pf-alloc-h">
      <div class="card-head"><h2 id="pf-alloc-h">Allocation</h2></div>
      <div class="card-body">
        <div class="pf-bar-wrap">
          <div class="pf-bar" role="list" aria-label="Budget of ${esc(moneyFull(B))}: ${esc(moneyFull(pf.allocated))} allocated across ${plural(items.length, 'grant')}, ${esc(moneyFull(pf.remaining))} unallocated">
            ${items.map((it) => `<a role="listitem" class="pf-seg" href="${href('pipeline', it.id)}" data-id="${esc(it.id)}" style="flex-grow:${it.amount}" title="${esc(`${it.rank ? `#${it.rank} ` : ''}${it.title}: ${moneyFull(it.amount)}`)}" aria-label="${esc(`${it.rank ? `Rank ${it.rank}: ` : ''}${it.title}, ${moneyFull(it.amount)}, ${pct(share(it.amount))} of the budget`)}"><span class="pf-seg-l">${esc(money(it.amount))}</span></a>`).join('')}
            ${pf.remaining > 0 ? `<span role="listitem" class="pf-seg rest" style="flex-grow:${pf.remaining}" tabindex="0" data-rest aria-label="${esc(`Unallocated: ${moneyFull(pf.remaining)}, ${pct(share(pf.remaining))} of the budget`)}"><span class="pf-seg-l">${esc(money(pf.remaining))} left</span></span>` : ''}
          </div>
          <div class="pf-tip" role="tooltip" hidden></div>
        </div>
        <div class="pf-scale"><span>$0</span>${B && pf.allocated ? `<span class="pf-scale-a${share(pf.allocated) < 0.3 ? ' is-left' : ''}" style="left:${(100 * share(pf.allocated)).toFixed(2)}%">Allocated ${esc(money(pf.allocated))}</span>` : ''}<span class="pf-scale-b">Budget ${esc(money(B))}</span></div>
      </div>
      <div class="table-wrap pf-table-wrap">
        <table class="table pf-table">
          <thead><tr><th class="num" scope="col" title="Shortlist rank. Gaps mean a shortlisted option was left out: another grant already covers its step, or the budget ran out.">Shortlist #</th><th scope="col">Option</th><th scope="col">Gate</th><th scope="col">Fit</th><th scope="col" title="Rough chance that someone else funds it: more filled bars, more likely">Others may fund</th><th class="num" scope="col">Amount</th></tr></thead>
          <tbody>${items.length ? items.map((it) => `<tr data-id="${esc(it.id)}">
            <td class="num pf-rank"${it.rank ? ' title="Shortlist rank"' : ''}>${it.rank ? `#${it.rank}` : '—'}</td>
            <td class="pf-opt"><a class="title-cell" href="${href('pipeline', it.id)}">${esc(it.title)}</a>${latest.has(it.id) ? ` <span class="badge accent sm" title="Your recorded decision">You: ${esc({ fund: 'Fund', maybe: 'Maybe', pass: 'Pass' }[latest.get(it.id).decision] || latest.get(it.id).decision)}${latest.get(it.id).amount ? ` ${esc(money(latest.get(it.id).amount))}` : ''}</span>` : ''}
              <div class="sub-cell pf-opt-sub" title="${esc(it.rests ? `Fit rests on ${it.rests.template_name}: ${it.rests.step_label}` : `${it.where.template}: ${it.where.step}`)}">${srcLink(it.source_url, it.sourceLabel)}</div></td>
            <td class="pf-gate">${it.gate ? (isGateException(it.gate) ? gateBadgeFor(it.gate, true) : it.gate.passed ? `<span class="pf-pass" role="img" aria-label="Passes gate" title="Passes the quality gate on a record">${icon('check')}</span>` : gateBadge(false)) : '<span class="badge neutral">Not ranked</span>'}</td>
            <td class="pf-fit">${fitMeter(it.fit)}</td>
            <td class="pf-others">${othersHtml(it.others_likely)}</td>
            <td class="num pf-amt"><span class="pf-amt-v">${esc(moneyFull(it.amount))}</span>${it.co_funding_needed ? '<span class="badge outline pf-co" title="The minimum ask is above twice your typical grant, so this amount needs other funders alongside you">Co-funding</span>' : ''}${excLim && isGateException(it.gate) && it.amount > excLim ? `<span class="badge warn pf-co" title="This option passed the gate by exception, which covers first asks of up to ${esc(money(excLim))} from teams with little public record">${icon('warn')}Over ${esc(money(excLim))} exception</span>` : ''}</td>
          </tr>`).join('') : `<tr><td colspan="6">${emptyState({ ic: 'portfolio', title: 'No gate-passing option fits the budget', body: 'Open the pipeline for the closest matches.' })}</td></tr>`}</tbody>
          ${items.length ? `<tfoot><tr><td class="pf-blank"></td><td colspan="4" class="pf-total-l">Total</td><td class="num pf-total">${esc(moneyFull(pf.allocated))}<span class="pf-amt-s">of ${esc(moneyFull(B))}</span></td></tr></tfoot>` : ''}
        </table>
      </div>
    </section>

    <div class="pf-grid">
      <section class="card pf-spread" aria-labelledby="pf-spread-h">
        <div class="card-head"><h2 id="pf-spread-h" title="Each grant counted at its strongest single match, before your threat-model weights. The allocation lowers an option's value for each grant already on the same step, so money spreads rather than piling onto one step.">Spread by step</h2></div>
        <div class="card-body">${spread.length ? groups.map((g) => `<div class="pf-group">
            <div class="pf-group-h"><span class="pf-group-t">${esc(g.template || 'Other')}</span><span class="pf-group-v">${esc(money(g.total))} · ${esc(pct(g.total / Math.max(1, pf.allocated)))}</span></div>
            ${g.rows.map((s) => `<div class="pf-row" tabindex="0" data-key="${esc(s.key)}" aria-label="${esc(`${s.step}: ${moneyFull(s.amount)}, ${pct(s.amount / Math.max(1, pf.allocated))} of the allocation${s.grants.length ? `, ${plural(s.grants.length, 'grant')}` : ''}`)}">
              <div class="pf-row-l">${esc(s.step)}${s.grants.length ? `<span class="pf-row-n">${esc(plural(s.grants.length, 'grant'))}</span>` : ''}</div>
              <div class="pf-row-bar"><span class="pf-b" style="width:${((s.amount / maxSpread) * 100).toFixed(2)}%"></span><span class="pf-v">${esc(money(s.amount))} <span>${esc(pct(s.amount / Math.max(1, pf.allocated)))}</span></span></div>
            </div>`).join('')}
          </div>`).join('') : '<p class="muted small">Nothing allocated yet.</p>'}
        </div>
      </section>

      <section class="card pf-stress" id="pf-stress" aria-labelledby="pf-stress-h">
        <div class="card-head"><h2 id="pf-stress-h" title="Each position you took, flipped: how many grants keep most of their fit">Crux flips</h2><span class="pf-key" aria-hidden="true"><i class="on"></i>Holds<i></i>Weaker</span></div>
        <div class="card-body">${scen.length ? (() => {
          // Scenarios where every grant still holds are summarised in one line; the ones that bite are shown in full.
          const bite = scen.filter((x) => x.holds < x.of);
          const robust = scen.filter((x) => x.holds === x.of);
          return `${bite.length ? `<ul class="pf-scen">${bite.map(scenarioHtml).join('')}</ul>` : ''}${robust.length ? `<details class="disclose pf-robust"><summary>${robust.length} more, all ${robust[0].of} hold</summary><ul class="pf-scen">${robust.map(scenarioHtml).join('')}</ul></details>` : ''}`;
        })() : '<p class="muted small">No crux positions to flip.</p>'}</div>
      </section>
    </div>

    <details class="disclose pf-method"><summary>Method</summary><p>${esc(pf.method)}</p></details>`;

  // ---------- interactions: linked hover between blocks, rows and the tooltip ----------
  const bar = $('.pf-bar', host);
  const tip = $('.pf-tip', host);
  const wrap = $('.pf-bar-wrap', host);
  const itemById = new Map(items.map((it) => [it.id, it]));
  const highlight = (id, on) => { $$(`[data-id="${CSS.escape(id)}"]`, host).forEach((el) => el.classList.toggle('hl', on)); bar?.classList.toggle('has-hl', on); };
  function showTip(seg) {
    const it = seg.dataset.id ? itemById.get(seg.dataset.id) : null;
    tip.innerHTML = it ? `<div class="pf-tip-t">${it.rank ? `<span class="pf-tip-r">#${it.rank}</span>` : ''}${esc(it.title)}</div><div class="pf-tip-m"><b>${esc(moneyFull(it.amount))}</b> · ${esc(pct(share(it.amount)))} of the budget · fit ${fit100(it.fit)}</div><div class="pf-tip-s">${esc(it.rests?.template_name || it.where.template)}: ${esc(it.rests?.step_label || it.where.step)}</div>`
      : `<div class="pf-tip-t">Unallocated</div><div class="pf-tip-m"><b>${esc(moneyFull(pf.remaining))}</b> · ${esc(pct(share(pf.remaining)))} of the budget</div>`;
    tip.hidden = false;
    const w = wrap.getBoundingClientRect();
    const s = seg.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const x = Math.max(0, Math.min(w.width - tw, s.left - w.left + s.width / 2 - tw / 2));
    tip.style.left = `${x}px`;
  }
  const hideTip = () => { tip.hidden = true; };
  $$('.pf-seg', host).forEach((seg) => {
    const on = () => { showTip(seg); if (seg.dataset.id) highlight(seg.dataset.id, true); };
    const off = () => { hideTip(); if (seg.dataset.id) highlight(seg.dataset.id, false); };
    seg.addEventListener('pointerenter', on); seg.addEventListener('pointerleave', off);
    seg.addEventListener('focus', on); seg.addEventListener('blur', off);
  });
  $$('.pf-table tbody tr[data-id]', host).forEach((tr) => {
    tr.addEventListener('pointerenter', () => highlight(tr.dataset.id, true));
    tr.addEventListener('pointerleave', () => highlight(tr.dataset.id, false));
  });
  // Spread rows: highlight the grants on that step.
  $$('.pf-row', host).forEach((row) => {
    const s = spread.find((x) => x.key === row.dataset.key);
    const on = (v) => s?.grants.forEach((g) => highlight(g.id, v));
    row.addEventListener('pointerenter', () => on(true)); row.addEventListener('pointerleave', () => on(false));
    row.addEventListener('focus', () => on(true)); row.addEventListener('blur', () => on(false));
  });
  $('[data-jump]', host)?.addEventListener('click', (e) => { e.preventDefault(); const t = $('#pf-stress', host); t.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); t.focus?.({ preventScroll: true }); });

  // Print an amount inside a block only when it fits with padding; otherwise it stays in the tooltip and table.
  const fitLabels = () => $$('.pf-seg', host).forEach((seg) => { const l = $('.pf-seg-l', seg); l.style.visibility = 'hidden'; const fits = l.scrollWidth + 14 <= seg.clientWidth; l.style.visibility = fits ? '' : 'hidden'; });
  const ro = new ResizeObserver(() => fitLabels());
  if (bar) ro.observe(bar);
  fitLabels();
  return () => ro.disconnect();
}

function othersHtml(o) {
  if (!o) return '<span class="muted">—</span>';
  const lvl = LEVELS.indexOf(o.level);
  const lv = o.level ? o.level[0].toUpperCase() + o.level.slice(1) : '—';
  const tip = `Others likely to fund: ${lv} (${pct(o.p)}). ${o.reasons?.length ? o.reasons.join('; ') : 'No public signal of other funders'}`;
  return `<span class="pf-lvl" tabindex="0" role="img" aria-label="${esc(tip)}" title="${esc(tip)}"><span class="pf-lvl-dots" aria-hidden="true">${LEVELS.map((_, i) => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('')}</span></span>`;
}

function scenarioParts(label) {
  let m = String(label).match(/^If you are wrong about "(.+)" \((.+)\)$/);
  if (m) return { lead: 'Wrong about', what: m[1], ctx: m[2] };
  m = String(label).match(/^If (.+) is not a real risk$/);
  if (m) return { lead: 'Not a real risk:', what: m[1], ctx: 'Whole threat model dropped' };
  return { lead: '', what: label, ctx: '' };
}
function worstText(label) {
  const p = scenarioParts(label);
  if (p.lead === 'Wrong about') return `you are wrong about “${p.what}”`;
  if (p.lead) return `${p.what} turns out not to be a real risk`;
  return p.what;
}

function scenarioHtml(s) {
  const p = scenarioParts(s.label);
  const all = s.holds === s.of;
  const cells = s.of <= 24 ? `<span class="pf-cells" aria-hidden="true">${Array.from({ length: s.of }, (_, k) => `<i class="${k < s.holds ? 'on' : ''}"></i>`).join('')}</span>`
    : `<span class="meter pf-cmeter" aria-hidden="true"><span style="width:${((s.holds / Math.max(1, s.of)) * 100).toFixed(1)}%"></span></span>`;
  const drops = s.drops || [];
  const dropRow = (d) => `<li><a href="${href('pipeline', d.id)}">${esc(d.title)}</a><span class="pf-drop-fit" title="Fit before and after">${fit100(d.from)} ${icon('arrowRight')} ${fit100(d.to)}</span></li>`;
  return `<li class="pf-sc${all ? ' all' : ''}">
    <div class="pf-sc-top">
      <div class="pf-sc-l"${p.ctx ? ` title="${esc(p.ctx)}"` : ''}>${p.lead ? `<span class="pf-sc-lead">${esc(p.lead)}</span> ` : ''}<b>${p.lead === 'Wrong about' ? `“${esc(p.what)}”` : esc(p.what)}</b></div>
      <div class="pf-sc-m" aria-label="${s.holds} of ${s.of} grants hold">${cells}<span class="pf-sc-n"><b>${s.holds}</b> of ${s.of} hold</span></div>
    </div>
    ${drops.length ? `<div class="pf-drops"><div class="pf-drops-h">Weaker</div><ul>${drops.slice(0, 3).map(dropRow).join('')}</ul>${drops.length > 3 ? `<details class="disclose pf-more"><summary>${drops.length - 3} more</summary><ul>${drops.slice(3).map(dropRow).join('')}</ul></details>` : ''}</div>` : ''}
  </li>`;
}
