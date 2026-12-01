// Read-only views over a ranking for the console front end: pipeline rows and overview figures.
// Additive: nothing here changes how options are ranked; it only summarises what rank() returns.

const DAY = 86400000;

function latestDecision(session, id) {
  return [...(session?.decisions || [])].reverse().find((d) => d.opportunity_id === id) || null;
}

function researchTally(r) {
  const R = r.opportunity._research;
  if (!R?.ran_at) return null;
  // cited_only: "partly supported" verdicts that rest on a record of work the applicant cites, not of the applicant.
  const citedOnly = (R.claims?.claims || []).filter((c) => c.verdict === 'partly supported' && /does not clearly name the applicant/i.test(c.reason || '')).length;
  return { ran_at: R.ran_at, claude: !!R.llm?.enabled, tally: R.claims?.tally || null, cited_only: citedOnly, delivery: R.delivery?.status || null };
}

function bestPath(r) {
  // The path the fit rests on: the best path of the threat model with the highest weighted score (as in the fit
  // arithmetic), not simply the highest unweighted path, so "Addresses" and the fit explanation agree.
  const pt = (r.fit.per_template || []).filter((x) => x.best?.template).sort((a, b) => b.weight * b.tfit - a.weight * a.tfit)[0];
  const p = pt?.best || r.fit.paths?.[0];
  return p ? { template: p.template, template_name: p.template_name, step: p.step, step_label: p.step_label, step_state: p.step_state, intervention: p.intervention, intervention_name: p.intervention_name, evidence: (p.evidence || []).slice(0, 4) } : null;
}

/** One compact row per close match (gate-passing and gate-failing), in fit order. Gate and fit stay separate.
 *  With { scope: 'all' }, every open listing is included (close_match false below the threshold; excluded carries the reason). */
export function pipelineRows(ranked, session, { scope = 'close' } = {}) {
  const shortlistRank = new Map(ranked.shortlist.map((r, i) => [r.id, i + 1]));
  const cfg = ranked.config_snapshot;
  const isClose = (r) => !r.excluded && r.fit.score >= cfg.fit.close_match_threshold;
  const close = scope === 'all' ? [...ranked.all] : ranked.all.filter(isClose);
  // A fallback shortlist can hold items below nothing else; make sure every shortlisted id is present.
  for (const r of ranked.shortlist) if (!close.find((c) => c.id === r.id)) close.push(r);
  return close.map((r) => {
    const o = r.opportunity;
    const d = latestDecision(session, r.id);
    const sig = o.signals || {};
    return {
      id: r.id,
      title: o.title,
      what: o.what,
      who: o.who?.org?.name || o.who?.name || null,
      who_kind: o.who?.org ? 'organisation' : o.who?.kind || null,
      source: o.source,
      source_label: o.source_label,
      source_url: o.source_url,
      also_listed: (o.also_listed || []).map((a) => a.source),
      private: !!o.private,
      ask_min: o.amount?.min ?? null,
      ask_ideal: o.amount?.ideal ?? null,
      created_at: o.created_at || null,
      closes_at: o.closes_at || null,
      fetched_at: o.fetched_at || null,
      shortlist_rank: shortlistRank.get(r.id) || null,
      fallback: !!ranked.shortlist.find((s) => s.id === r.id)?.fallback,
      gate: { passed: r.gate.passed, little_public_record: !!r.gate.little_public_record, checks: r.gate.checks.map((c) => ({ id: c.id, label: c.label, result: c.result })) },
      fit: { score: r.fit.score, threat_fit: r.fit.threat_fit, size_fit: r.fit.size_fit },
      best: bestPath(r),
      claims: (o.claims || []).filter((c) => c.text).length,
      verified_signals: (sig.prior_grants || []).concat(sig.platform_funding || [], sig.endorsements || []).filter((v) => v.status === 'verified' && v.kind !== 'origin').length,
      research: researchTally(r),
      decision: d ? { decision: d.decision, amount: d.amount, at: d.at } : null,
      close_match: isClose(r) || shortlistRank.has(r.id),
      excluded: r.excluded || null,
      interventions: Object.entries(r.interventions || {}).filter(([, v]) => (v?.score ?? 0) >= 0.5).sort((a, b) => b[1].score - a[1].score).map(([k]) => k),
    };
  });
}

/** Figures for the overview screen. Every number is computed from the ranking, the session and the data file. */
export function overviewFigures(ranked, session, { dataAsOf = null, now = Date.now(), templates = [] } = {}) {
  const rows = pipelineRows(ranked, session);
  const passing = rows.filter((r) => r.gate.passed);
  const shortlist = rows.filter((r) => r.shortlist_rank).sort((a, b) => a.shortlist_rank - b.shortlist_rank);
  const sum = (arr, k) => arr.reduce((a, r) => a + (r[k] || 0), 0);
  const budget = session?.funder?.money?.total_budget || null;
  const typical = session?.funder?.money?.typical_grant?.best || null;

  // Split by threat model and step, using each option's strongest path (the one the fit score rests on).
  const tname = Object.fromEntries(templates.map((t) => [t.id, t.name]));
  const byTemplate = {};
  for (const r of rows) {
    if (!r.best) continue;
    const k = r.best.template;
    const t = (byTemplate[k] ||= { id: k, name: r.best.template_name || tname[k] || k, close: 0, passing: 0, shortlist: 0, steps: {} });
    t.close++; if (r.gate.passed) t.passing++; if (r.shortlist_rank) t.shortlist++;
    const s = (t.steps[r.best.step] ||= { id: r.best.step, label: r.best.step_label, state: r.best.step_state, close: 0, passing: 0 });
    s.close++; if (r.gate.passed) s.passing++;
  }
  // Funder's templates with no matching options still appear, so an empty threat model is visible.
  for (const ft of session?.funder?.templates || []) {
    if (ft.status === 'rejected' || byTemplate[ft.id]) continue;
    byTemplate[ft.id] = { id: ft.id, name: tname[ft.id] || ft.id, close: 0, passing: 0, shortlist: 0, steps: {} };
  }
  const split = Object.values(byTemplate).map((t) => ({ ...t, steps: Object.values(t.steps).sort((a, b) => b.close - a.close) })).sort((a, b) => b.close - a.close);

  const asOf = dataAsOf ? Date.parse(dataAsOf) : null;
  const listedRecently = asOf ? rows.filter((r) => r.created_at && asOf - Date.parse(r.created_at) <= 14 * DAY && Date.parse(r.created_at) <= asOf) : [];
  const closingSoon = rows.filter((r) => r.closes_at && Date.parse(r.closes_at) >= now && Date.parse(r.closes_at) - now <= 14 * DAY);
  const closed = rows.filter((r) => r.closes_at && Date.parse(r.closes_at) < now);

  const decisions = session?.decisions || [];
  const latest = new Map();
  for (const d of decisions) latest.set(d.opportunity_id, d);
  const latestList = [...latest.values()];
  const committed = latestList.filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);

  return {
    data_as_of: dataAsOf,
    counts: { ...ranked.counts, shortlist: shortlist.length, gate_failed_close: rows.length - passing.length },
    fallback_used: ranked.fallback_used,
    money: {
      budget, typical_grant: typical,
      shortlist_min_ask: sum(shortlist, 'ask_min'), shortlist_ideal_ask: shortlist.reduce((a, r) => a + (r.ask_ideal || r.ask_min || 0), 0),
      passing_min_ask: sum(passing, 'ask_min'), committed,
    },
    split,
    freshness: {
      listed_last_14_days_before_fetch: listedRecently.length,
      closing_next_14_days: closingSoon.length,
      closed_since_fetch: closed.length,
      researched: rows.filter((r) => r.research).length,
      researched_with_claude: rows.filter((r) => r.research?.claude).length,
    },
    decisions: {
      total: decisions.length,
      options_decided: latestList.length,
      fund: latestList.filter((d) => d.decision === 'fund').length,
      maybe: latestList.filter((d) => d.decision === 'maybe').length,
      pass: latestList.filter((d) => d.decision === 'pass').length,
      shortlist_outstanding: shortlist.filter((r) => !latest.has(r.id)).length,
      recent: decisions.slice(-5).reverse().map((d) => ({ at: d.at, title: d.title, decision: d.decision, amount: d.amount, opportunity_id: d.opportunity_id })),
    },
    top: shortlist.slice(0, 5).map((r) => ({ id: r.id, title: r.title, rank: r.shortlist_rank, gate_passed: r.gate.passed, fit: r.fit.score, ask_min: r.ask_min, best: r.best })),
  };
}
