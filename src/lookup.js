// Finding any open opportunity, not only those on a funder's shortlist (used by the committee-paper view).
// Additive: read-only helpers over the same opportunity records and research results the rest of the engine uses.

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/**
 * Search opportunities by words in the title, organisation, applicant or summary.
 * opts.researched: 'claude' keeps only those with research run by Claude; 'any' only those with any research.
 * Returns compact rows, best title matches first.
 */
export function searchOpportunities(opps, q = '', { researched = null, limit = 30 } = {}) {
  const words = norm(q).split(/\s+/).filter((w) => w.length > 1);
  const rows = [];
  for (const o of opps) {
    const R = o._research || null;
    const llm = !!R?.llm?.enabled;
    if (researched === 'claude' && !llm) continue;
    if (researched === 'any' && !R?.ran_at) continue;
    const title = norm(o.title);
    const hay = `${title} ${norm(o.who?.org?.name)} ${norm(o.who?.name)} ${norm(o.what)}`;
    if (words.length && !words.every((w) => hay.includes(w))) continue;
    const score = words.reduce((a, w) => a + (title.includes(w) ? 2 : 1), 0) + (llm ? 0.5 : 0);
    rows.push({
      id: o.id, title: o.title, source_label: o.source_label, org: o.who?.org?.name || o.who?.name || null,
      amount: o.amount ? { min: o.amount.min ?? null, ideal: o.amount.ideal ?? null } : null,
      private: !!o.private, researched: R?.ran_at ? (llm ? 'claude' : 'rules') : null, score,
    });
  }
  return rows.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit).map(({ score, ...r }) => r);
}

/** Where an opportunity sits in a ranking: 'shortlist' (with its rank), 'gate_failed_close', or 'other'. */
export function placeIn(ranked, id) {
  const i = ranked.shortlist.findIndex((r) => r.id === id);
  if (i >= 0) return { list: 'shortlist', rank: i + 1 };
  if (ranked.gate_failed_close.some((r) => r.id === id)) return { list: 'gate_failed_close', rank: null };
  return { list: 'other', rank: null };
}
