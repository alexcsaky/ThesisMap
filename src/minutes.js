// Minutes: the state of the evidence on an option at the moment it was shown or decided.
// Stored with each decision (field `evidence`) so the audit trail says what the funder knew when they chose.
// Additive only: older decisions without `evidence` remain valid.

/** Compact evidence snapshot for a ranked item (as returned by rank(), before slimming). */
export function evidenceOf(r, dataAsOf = null) {
  if (!r) return null;
  const o = r.opportunity || {};
  const checks = r.gate?.checks || [];
  const count = (res) => checks.filter((c) => c.result === res).length;
  const s = o.signals || {};
  const verified = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].filter((v) => v.status === 'verified' && v.kind !== 'origin').length; // import records are provenance
  const R = o._research || null;
  return {
    gate_passed: !!r.gate?.passed,
    gate_checks: { pass: count('pass'), fail: count('fail'), unknown: count('unknown'), not_applicable: count('n/a') },
    failed_checks: checks.filter((c) => c.result === 'fail' || c.result === 'unknown').map((c) => c.label),
    // A track-record check passed without any verified signal (the small-ask rule): a waiver, not a verified record.
    waived_checks: checks.filter((c) => c.id === 'track' && c.result === 'pass' && !(r.gate?.verified_signals || []).length).map((c) => c.label),
    min_ask: o.amount?.min ?? o.amount?.ideal ?? null,
    fit: typeof r.fit?.score === 'number' ? +r.fit.score.toFixed(3) : null,
    fallback: !!r.fallback,
    verified_records: verified,
    applicant_claims: (o.claims || []).filter((c) => c.text).length,
    // Statements quoted from the application by tool research to check them: also the applicant's claims, so the
    // screens show applicant_claims + research_claims as "claimed by applicant" (one definition everywhere).
    research_claims: (R?.claims?.claims || []).length,
    // The track record rests only on tool research findings (passes, but nothing about the team is verified).
    track_on_research: (() => { const v = r.gate?.verified_signals || []; return v.length > 0 && v.every((x) => /tool research/i.test(x.kind || '')); })(),
    research: R?.ran_at ? { ran_at: R.ran_at, with_claude: !!R.llm?.enabled, tally: R.claims?.tally || null,
      // "Partly supported" only because a cited work or page exists, with nothing tying it to the applicant.
      reference_only: (R.claims?.claims || []).filter((c) => c.verdict === 'partly supported' && /does not clearly name the applicant|its content was not checked/.test(c.reason || '')).length } : null,
    data_as_of: dataAsOf,
  };
}
