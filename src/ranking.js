// Ranking: quality gate first, then fit to the funder's threat models among options that pass.
// All weights and thresholds come from config/ranking.json (re-read on every call).
import { rankingConfig } from './config.js';
import { loadLibrary } from './library.js';
import { classifyOpportunity } from './classify.js';
import { money } from './records.js';

/** Quality gate. Returns { passed, checks[], little_public_record, verified_signals[] }. */
export function gate(o, cfg, reliability) {
  const g = cfg.gate;
  const checks = [];
  const ask = o.amount?.min || o.amount?.ideal || null;

  // 1. Ask specified
  if (g.require_ask_specified) {
    checks.push(ask
      ? { id: 'ask', label: 'Ask is specified', result: 'pass', reason: `Asks ${money(o.amount.min)} minimum${o.amount.ideal ? `, ${money(o.amount.ideal)} ideal` : ''} (platform field).` }
      : { id: 'ask', label: 'Ask is specified', result: 'fail', reason: 'No amount on the listing, so ability to absorb the money cannot be judged.' });
  }

  // Verified signals of track record
  const s = o.signals || {};
  const tr = g.track_record_signals;
  const verifiedGrants = (s.prior_grants || []).filter((x) => x.status === 'verified' && (x.amount == null || x.amount >= g.min_prior_grant_usd));
  const donations = (s.platform_funding || []).filter((x) => x.status === 'verified' && x.amount && !x.pending && x.kind !== 'origin');
  const donationTotal = donations.reduce((a, x) => a + x.amount, 0);
  const endorsements = (s.endorsements || []).filter((x) => x.status === 'verified');
  const origin = (s.platform_funding || []).filter((x) => x.kind === 'origin');
  const rel = reliability?.lookupFor ? reliability.lookupFor(o) : null;
  const signals = [];
  if (tr.verified_prior_grant) for (const x of verifiedGrants) signals.push({ kind: 'prior grant', text: x.text, source_url: x.source_url, verified_by: x.verified_by });
  if (tr.platform_donations && donationTotal >= g.min_platform_donations_usd) signals.push({ kind: 'platform funding', text: donations.map((d) => d.text).join('; '), source_url: donations[0].source_url, verified_by: donations[0].verified_by });
  if (tr.public_endorsement) for (const x of endorsements) signals.push({ kind: 'endorsement', text: x.text, source_url: x.source_url, verified_by: x.verified_by });
  if (tr.hackathon_origin) for (const x of origin) signals.push({ kind: 'origin', text: x.text, source_url: x.source_url, verified_by: x.verified_by });
  if (tr.reliability_score && rel?.status === 'complete' && rel.score >= g.reliability_min_score) signals.push({ kind: 'reliability', text: `Reliability score ${rel.score}`, source_url: rel.report_url, verified_by: 'external reliability API' });

  // Research-based signals (tool research, labelled as such; never called "verified").
  const R = o._research || {};
  const rg = g.research || {};
  const supportedClaims = (R.claims?.claims || []).filter((c) => c.verdict === 'supported' && ['publication', 'code', 'prior_funding', 'award'].includes(c.type));
  if (tr.research_supported_claim) for (const c of supportedClaims.slice(0, 2)) signals.push({ kind: 'claim supported by tool research', text: c.span, source_url: c.evidence.find((e) => e.ok)?.url, verified_by: `tool research (${c.method})` });
  if (tr.delivered_past_project && R.delivery?.delivered > 0) signals.push({ kind: 'delivered a past grant', text: R.delivery.summary, source_url: R.delivery.profile_url, verified_by: 'Manifund reports (self-reported delivery, platform record of reports)' });

  // 2. Ability to absorb the money
  const largestVerified = Math.max(0, ...verifiedGrants.map((x) => x.amount || 0), donationTotal);
  if (ask) {
    if (largestVerified > 0) {
      const ratio = ask / largestVerified;
      checks.push(ratio <= g.max_ask_to_largest_verified_funding_ratio
        ? { id: 'absorb', label: 'Ask is in proportion to verified funding handled before', result: 'pass', reason: `Minimum ask ${money(ask)} is ${ratio.toFixed(1)}× the largest verified funding (${money(largestVerified)}); limit ${g.max_ask_to_largest_verified_funding_ratio}×.` }
        : { id: 'absorb', label: 'Ask is in proportion to verified funding handled before', result: 'fail', reason: `Minimum ask ${money(ask)} is ${ratio.toFixed(1)}× the largest verified funding (${money(largestVerified)}); limit ${g.max_ask_to_largest_verified_funding_ratio}×.` });
    } else {
      checks.push(ask <= g.max_ask_without_verified_record_usd
        ? { id: 'absorb', label: 'Ask is small enough without a verified funding record', result: 'pass', reason: `No verified funding history, but the minimum ask (${money(ask)}) is within the ${money(g.max_ask_without_verified_record_usd)} limit for unproven teams.` }
        : { id: 'absorb', label: 'Ask is small enough without a verified funding record', result: 'fail', reason: `No verified funding history and a minimum ask of ${money(ask)}, above the ${money(g.max_ask_without_verified_record_usd)} limit for unproven teams.` });
    }
  }

  // 3. Track record
  const littleRecord = signals.length === 0;
  const smallAsk = ask && g.small_ask_without_record_usd && ask <= g.small_ask_without_record_usd;
  if (signals.length < g.min_verified_track_record_signals && smallAsk) {
    checks.push({ id: 'track', label: 'Verified track record', result: 'pass', reason: `Little public record, but the minimum ask (${money(ask)}) is at or below ${money(g.small_ask_without_record_usd)}, where first-time teams are given a chance (see the back-test).`, evidence: [] });
  } else checks.push(signals.length >= g.min_verified_track_record_signals
    ? { id: 'track', label: 'Verified track record', result: 'pass', reason: `${signals.length} track-record signal${signals.length > 1 ? 's' : ''}: ${signals.slice(0, 3).map((x) => x.kind).join(', ')}${signals.some((x) => /tool research/.test(x.kind)) ? ' (tool research counts here but is not a verification)' : ''}.`, evidence: signals }
    : { id: 'track', label: 'Verified track record', result: g.unknown_is === 'pass' ? 'unknown' : 'fail', reason: 'Little public record: no verified prior grants, platform funding or endorsements found. Claims in the application are unverified.', evidence: [] });

  // 4. Reliability (external API, optional)
  if (rel) {
    if (rel.status === 'complete' && typeof rel.score === 'number') {
      checks.push(rel.score >= g.reliability_min_score
        ? { id: 'reliability', label: 'External reliability check', result: 'pass', reason: `Score ${rel.score} (confidence ${rel.confidence ?? 'n/a'}) for ${rel.subject}.`, source_url: rel.report_url }
        : { id: 'reliability', label: 'External reliability check', result: 'fail', reason: `Score ${rel.score} for ${rel.subject}, below ${g.reliability_min_score}.`, source_url: rel.report_url });
    } else {
      checks.push({ id: 'reliability', label: 'External reliability check', result: 'n/a', reason: rel.label || rel.status });
    }
  }

  // 5. Delivery on past grants (research agent)
  if (rg.delivery_check && R.delivery && (R.delivery.delivered + R.delivery.no_report) > 0) {
    const rate = R.delivery.rate;
    checks.push(rate >= rg.min_delivery_rate
      ? { id: 'delivery', label: 'Delivered on past grants', result: 'pass', reason: R.delivery.summary, source_url: R.delivery.profile_url }
      : { id: 'delivery', label: 'Delivered on past grants', result: 'fail', reason: `${R.delivery.summary} Below the ${Math.round(rg.min_delivery_rate * 100)}% threshold.`, source_url: R.delivery.profile_url });
  }
  // 6. Contradicted claims
  const contradicted = (R.claims?.claims || []).filter((c) => c.verdict === 'contradicted');
  if (contradicted.length) {
    const llmJudged = contradicted.some((c) => c.method !== 'rules');
    const counts = rg.contradicted_claims_fail === 'always' || (rg.contradicted_claims_fail === 'llm_only' && llmJudged);
    checks.push({ id: 'claims', label: 'No claim contradicted by public records', result: counts ? 'fail' : 'n/a', reason: `${contradicted.length} claim(s) contradicted: "${contradicted[0].span.slice(0, 120)}" (${contradicted[0].reason})${counts ? '' : ' Shown as a warning: rule-based checks only.'}` });
  }
  // 7. Reviewer panel
  const med = R.review?.overall_median;
  if (rg.review_in_gate !== 'never' && med != null && (rg.review_in_gate === 'always' || R.review.panel)) {
    checks.push(med >= rg.min_review_median
      ? { id: 'review', label: 'Reviewer panel', result: 'pass', reason: `Median ${med} of 5 across ${R.review.panel.length} reviewers (threshold ${rg.min_review_median}).` }
      : { id: 'review', label: 'Reviewer panel', result: 'fail', reason: `Median ${med} of 5 across ${R.review.panel.length} reviewers, below ${rg.min_review_median}.` });
  }

  const passed = checks.every((c) => c.result === 'pass' || c.result === 'n/a' || (c.result === 'unknown' && g.unknown_is === 'pass'));
  return { passed, checks, little_public_record: littleRecord, verified_signals: signals };
}

/** Fit to the funder's (adapted) threat models, sized to their typical grant. */
export function fit(o, funder, cfg, ivs) {
  const f = cfg.fit;
  const { templateById, interventionById } = loadLibrary();
  const perTemplate = [];
  for (const ft of funder.templates || []) {
    const t = (funder._templateById || templateById)[ft.id];
    const wt = f.template_weight[ft.status] ?? 0;
    if (!t || wt <= 0) continue;
    let best = { contrib: 0 };
    const paths = [];
    for (const step of t.steps) {
      const state = ft.steps?.[step.id] || 'unanswered';
      const ws = f.step_weight[state] ?? 1;
      const sup = o._research?.structure?.step_support?.[`${t.id}:${step.id}`];
      const sw = sup ? (f.structure_weight ?? 0.4) : 0;
      let any = false;
      for (const iid of step.interventions || []) {
        const hit = ivs[iid];
        if (!hit || hit.score < f.min_intervention_score) continue;
        any = true;
        const blended = (1 - sw) * hit.score + sw * (sup?.mean || 0);
        // A rule-based reading may only add support; a Claude reading (several runs) may also lower it.
        const score = sup && !/Claude/.test(o._research?.structure?.method || '') ? Math.max(hit.score, blended) : blended;
        const contrib = ws * score;
        const p = { template: t.id, template_name: t.name, step: step.id, step_label: step.label, step_state: state, intervention: iid, intervention_name: interventionById[iid]?.name || iid, score: +score.toFixed(3), step_weight: ws, contrib: +contrib.toFixed(3), evidence: hit.hits, structure: sup ? { mean: sup.mean, spread: sup.spread, span: sup.span } : null };
        paths.push(p);
        if (contrib > best.contrib) best = p;
      }
      if (!any && sup && sup.mean >= (f.structure_only_min ?? 0.5)) {
        const contrib = ws * sup.mean * (f.structure_only_discount ?? 0.8);
        const p = { template: t.id, template_name: t.name, step: step.id, step_label: step.label, step_state: state, intervention: 'structure', intervention_name: 'Structured reading', score: sup.mean, step_weight: ws, contrib: +contrib.toFixed(3), evidence: [], structure: { mean: sup.mean, spread: sup.spread, span: sup.span } };
        paths.push(p);
        if (contrib > best.contrib) best = p;
      }
    }
    perTemplate.push({ id: t.id, weight: wt, tfit: best.contrib || 0, best, paths });
  }
  const sumW = perTemplate.reduce((a, x) => a + x.weight, 0) || 1;
  const maxPart = Math.max(0, ...perTemplate.map((x) => x.weight * x.tfit));
  const avgPart = perTemplate.reduce((a, x) => a + x.weight * x.tfit, 0) / sumW;
  const threatFit = +(0.8 * maxPart + 0.2 * avgPart).toFixed(3);

  // Size fit
  const sf = f.size_fit;
  const G = funder.money?.typical_grant?.best || funder.money?.typical_grant?.high || null;
  const budget = funder.money?.total_budget || null;
  const min = o.amount?.min || o.amount?.ideal || null;
  let sizeFit = 0.5, sizeReason = 'Typical grant size or ask unknown; size not scored.';
  if (G && min) {
    if (budget && min > budget) { sizeFit = sf.too_large; sizeReason = `Minimum ask ${money(min)} exceeds your total budget (${money(budget)}).`; }
    else if (min < sf.ask_tiny_vs_grant_ratio * G) { sizeFit = sf.ask_tiny; sizeReason = `Ask ${money(min)} is small next to your typical grant (${money(G)}): easy to fund in full, low leverage per decision.`; }
    else if (G >= min) { sizeFit = sf.covers_minimum; sizeReason = `Your typical grant (${money(G)}) covers the minimum ask (${money(min)})${o.amount.ideal && G >= o.amount.ideal ? ' and the ideal amount' : ''}.`; }
    else if (G >= 0.25 * min) { sizeFit = sf.covers_quarter_of_minimum; sizeReason = `Your typical grant (${money(G)}) covers ${Math.round((100 * G) / min)}% of the minimum ask (${money(min)}): needs co-funders.`; }
    else { sizeFit = sf.too_large; sizeReason = `Minimum ask ${money(min)} is far above your typical grant (${money(G)}).`; }
  }
  const sizeFactor = 1 - f.size_weight + f.size_weight * sizeFit;
  const score = +(threatFit * sizeFactor).toFixed(3);
  const allPaths = perTemplate.flatMap((x) => x.paths).sort((a, b) => b.contrib - a.contrib);
  return { score, threat_fit: threatFit, size_fit: sizeFit, size_reason: sizeReason, per_template: perTemplate.map(({ paths, ...r }) => r), paths: allPaths.slice(0, 6) };
}

function constraintExclusion(o, funder, ivs) {
  const c = funder.constraints || {};
  const top = Object.entries(ivs).filter(([, v]) => v.score >= 0.5).map(([k]) => k);
  for (const x of c.exclude_interventions || []) if (top.includes(x)) return `You excluded ${x} work.`;
  for (const k of c.exclude_keywords || []) if ((o.text || '').toLowerCase().includes(k)) return `Mentions "${k}", which you excluded.`;
  if (c.organisations_only && o.who?.kind !== 'organisation') return 'You asked for organisations only; this is listed as a project or individual.';
  if (c.max_ask_usd && (o.amount?.min || 0) > c.max_ask_usd) return `Minimum ask above your stated limit (${money(c.max_ask_usd)}).`;
  return null;
}

/** Rank opportunities for a funder. Shows gate and fit separately for each option. */
export function rank(opportunities, funder, reliability = null) {
  const cfg = rankingConfig();
  const results = opportunities.map((o) => {
    const ivs = o._ivs || classifyOpportunity(o);
    const excluded = constraintExclusion(o, funder, ivs);
    return { id: o.id, opportunity: o, interventions: ivs, gate: gate(o, cfg, reliability), fit: fit(o, funder, cfg, ivs), excluded };
  });
  const eligible = results.filter((r) => !r.excluded);
  const close = eligible.filter((r) => r.fit.score >= cfg.fit.close_match_threshold).sort((a, b) => b.fit.score - a.fit.score);
  const passing = close.filter((r) => r.gate.passed);
  let shortlist = passing.slice(0, cfg.shortlist.max_options);
  let fallbackUsed = false;
  if (!shortlist.length && cfg.fallback.enabled) {
    fallbackUsed = true;
    shortlist = close.slice(0, cfg.fallback.max_options).map((r) => ({ ...r, fallback: true }));
  }
  return {
    config_snapshot: cfg,
    counts: { total: results.length, excluded: results.length - eligible.length, close_matches: close.length, passing_close: passing.length },
    fallback_used: fallbackUsed,
    shortlist,
    gate_failed_close: close.filter((r) => !r.gate.passed).slice(0, 10),
    all: results.sort((a, b) => b.fit.score - a.fit.score),
  };
}
