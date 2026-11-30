// Portfolio builder. Takes the gate-passing shortlist and the funder's budget and:
//   - allocates the budget greedily, rewarding spread across threat-model steps (diversity decay) and
//     discounting options other funders are likely to fund anyway;
//   - tests robustness: for each step the funder took a position on, and each threat model they kept,
//     "if you are wrong about this, which grants still hold?";
// Every number is explained; the funder decides. All parameters are in config/ranking.json -> portfolio.
import { fit } from './ranking.js';
import { rankingConfig } from './config.js';
import { money } from './records.js';

/** How likely others fund this anyway, from public signals only. */
export function othersLikely(o) {
  const s = o.signals || {};
  const min = o.amount?.min || o.amount?.ideal || 0;
  const pending = (s.platform_funding || []).filter((x) => x.pending).reduce((a, x) => a + (x.amount || 0), 0);
  const raised = (s.platform_funding || []).filter((x) => !x.pending && x.amount && x.kind !== 'origin').reduce((a, x) => a + x.amount, 0);
  const endorse = (s.endorsements || []).length;
  const reasons = [];
  let p = 0;
  if (min && pending >= 0.5 * min) { p += 0.3; reasons.push(`${money(pending)} in pending offers`); }
  if (min && raised >= min) { p += 0.3; reasons.push(`already raised ${money(raised)}, at or above the minimum`); }
  if (endorse) { p += Math.min(2, endorse) * 0.1; reasons.push(`${endorse} public endorsement${endorse > 1 ? 's' : ''}`); }
  p = Math.min(0.9, p);
  return { p: +p.toFixed(2), level: p >= 0.5 ? 'high' : p >= 0.2 ? 'medium' : 'low', reasons };
}

function flipState(st) {
  return ['agree', 'emphasised', 'unanswered'].includes(st) ? 'depart' : 'agree';
}

// opts.waiverCap (additive, default off): an opportunity that passed the track-record check only by the small-ask
// waiver (no verified signal) is sized at no more than the waiver ceiling, so the allocation stays within what
// diligence actually tested. Without the option the allocation is exactly as before.
export function buildPortfolio(ranked, funder, templates, opts = {}) {
  const cfg = rankingConfig();
  const pc = cfg.portfolio;
  const G = funder.money?.typical_grant?.best || null;
  const B = funder.money?.total_budget || (G ? G * 10 : null);
  if (!B) return { status: 'no budget', note: 'Give a grant size or total budget to build a portfolio.' };
  const cands = ranked.shortlist.filter((r) => r.gate.passed).map((r) => {
    const o = r.opportunity;
    const min = o.amount?.min || o.amount?.ideal || null;
    const ideal = o.amount?.ideal || min;
    let amount = null, co = false;
    if (min && G) {
      if (min <= G) amount = Math.min(ideal, Math.max(min, G));
      else { amount = Math.min(min, G * 2); co = amount < min; }
    } else amount = min || G;
    let capped = false;
    const lim = cfg.gate.small_ask_without_record_usd;
    if (opts.waiverCap && lim && amount > lim && !(r.gate.verified_signals || []).length && r.gate.checks.some((c) => c.id === 'track' && c.result === 'pass')) { amount = Math.max(min || 0, lim); capped = true; }
    const key = r.fit.paths[0] ? `${r.fit.paths[0].template}:${r.fit.paths[0].step}` : 'none';
    return { r, o, amount, co, key, others: othersLikely(o), capped };
  }).filter((c) => c.amount);

  const chosen = [];
  let remaining = B;
  const keyCount = {};
  while (chosen.length < pc.max_items) {
    let best = null;
    for (const c of cands) {
      if (chosen.includes(c) || c.amount > remaining) continue;
      const value = c.r.fit.score * (1 - pc.others_fund_discount * c.others.p) * pc.diversity_decay ** (keyCount[c.key] || 0);
      if (!best || value > best.value) best = { c, value };
    }
    if (!best) break;
    best.c.value = +best.value.toFixed(3);
    chosen.push(best.c);
    keyCount[best.c.key] = (keyCount[best.c.key] || 0) + 1;
    remaining -= best.c.amount;
  }

  // Robustness: re-score the chosen grants under each flipped crux and each dropped threat model.
  const scenarios = [];
  const rescore = (fmod) => Object.fromEntries(chosen.map((c) => [c.r.id, fit(c.o, fmod, cfg, c.r.interventions).score]));
  for (const ft of funder.templates.filter((t) => t.status !== 'rejected')) {
    const t = templates.find((x) => x.id === ft.id);
    if (!t) continue;
    for (const [stepId, st] of Object.entries(ft.steps || {})) {
      const fmod = { ...funder, templates: funder.templates.map((x) => (x.id === ft.id ? { ...x, steps: { ...x.steps, [stepId]: flipState(st) } } : x)) };
      scenarios.push(scenario(`If you are wrong about "${t.steps.find((s) => s.id === stepId)?.label || stepId}" (${t.name})`, rescore(fmod)));
    }
    const fdrop = { ...funder, templates: funder.templates.map((x) => (x.id === ft.id ? { ...x, status: 'rejected' } : x)) };
    scenarios.push(scenario(`If ${t.name} is not a real risk`, rescore(fdrop)));
  }
  function scenario(label, scores) {
    const holds = [], drops = [], changes = [];
    for (const c of chosen) {
      const before = c.r.fit.score, after = scores[c.r.id];
      changes.push({ id: c.r.id, from: before, to: +after.toFixed(3) });
      if (after >= (1 - pc.robustness_drop) * before) holds.push(c.r.id);
      else drops.push({ id: c.r.id, title: c.o.title, from: before, to: +after.toFixed(3) });
    }
    // `changes` (additive): the re-scored fit of every grant, so a reader can see by how much each one holds.
    return { label, holds: holds.length, of: chosen.length, drops, changes };
  }

  const spread = {};
  for (const c of chosen) { const p = c.r.fit.paths[0]; const k = p ? `${p.template_name}: ${p.step_label}` : 'other'; spread[k] = (spread[k] || 0) + c.amount; }
  return {
    status: 'ok', budget: B, budget_source: funder.money?.total_budget ? 'your stated budget' : '10 × your typical grant (no budget given)',
    allocated: B - remaining, remaining,
    items: chosen.map((c) => ({ id: c.r.id, title: c.o.title, source_url: c.o.source_url, amount: c.amount, ...(opts.waiverCap ? { capped_by_waiver: c.capped } : {}), co_funding_needed: c.co, fit: c.r.fit.score, value: c.value, others_likely: c.others, step: c.key })),
    spread, scenarios: scenarios.sort((a, b) => a.holds / Math.max(1, a.of) - b.holds / Math.max(1, b.of)),
    method: `Greedy allocation: value = fit × (1 − ${pc.others_fund_discount} × chance others fund it) × ${pc.diversity_decay}^(grants already on the same step). Robustness: a grant "holds" if its fit falls by less than ${Math.round(pc.robustness_drop * 100)}%.`,
  };
}

/**
 * Sensitivity (additive): the same belief reversals as the portfolio's scenarios, applied to any ranked items
 * (the shortlist and the close fits that failed the gate), so every committee paper can say what would change
 * the view. Returns { scenarios: [{ label }], items: { [id]: [{ from, to, weakens }] } } in scenario order.
 */
export function sensitivity(items, funder, templates) {
  const cfg = rankingConfig();
  const drop = cfg.portfolio.robustness_drop;
  const variants = [];
  for (const ft of funder.templates.filter((t) => t.status !== 'rejected')) {
    const t = templates.find((x) => x.id === ft.id);
    if (!t) continue;
    for (const [stepId, st] of Object.entries(ft.steps || {})) {
      variants.push({ label: `If you are wrong about "${t.steps.find((s) => s.id === stepId)?.label || stepId}" (${t.name})`, funder: { ...funder, templates: funder.templates.map((x) => (x.id === ft.id ? { ...x, steps: { ...x.steps, [stepId]: flipState(st) } } : x)) } });
    }
    variants.push({ label: `If ${t.name} is not a real risk`, funder: { ...funder, templates: funder.templates.map((x) => (x.id === ft.id ? { ...x, status: 'rejected' } : x)) } });
  }
  const out = {};
  for (const r of items) {
    out[r.id] = variants.map((v) => {
      const to = +fit(r.opportunity, v.funder, cfg, r.interventions).score.toFixed(3);
      return { from: r.fit.score, to, weakens: to < (1 - drop) * r.fit.score };
    });
  }
  return { scenarios: variants.map((v) => ({ label: v.label })), items: out, method: `Each belief reversed in turn and the fit re-scored; a grant weakens if its fit falls by ${Math.round(drop * 100)}% or more.` };
}
