// Manifund ingestion via the documented public API (https://manifund.org/docs). No crawling.
import { fetchCached } from '../cache.js';
import { claim, verified, excerpt, firstSentences, extractCitations, money } from '../records.js';

export async function ingestManifund(cfg, log = console.log) {
  const out = [];
  let before = null;
  for (let page = 0; page < cfg.pages; page++) {
    const url = cfg.api + (before ? `?before=${encodeURIComponent(before)}` : '');
    const res = await fetchCached(url, { maxAgeHours: 12 });
    if (!Array.isArray(res.data)) { log(`manifund: page ${page + 1} failed (HTTP ${res.status})`); break; }
    log(`manifund: page ${page + 1}, ${res.data.length} projects${res.from_cache ? ' (cache)' : ''}`);
    for (const p of res.data) out.push(normalise(p, res.fetched_at, cfg));
    if (res.data.length < 100) break;
    before = res.data[res.data.length - 1].created_at;
    if ((Date.now() - Date.parse(before)) / 864e5 > cfg.max_age_days) break;
  }
  return out.filter(Boolean);
}

function normalise(p, fetchedAt, cfg) {
  const causes = (p.causes || []).map((c) => c.slug);
  if (!causes.some((c) => cfg.ai_safety_cause_slugs.includes(c))) return null;
  if (!cfg.include_stages.includes(p.stage)) return null;
  if ((Date.now() - Date.parse(p.created_at)) / 864e5 > cfg.max_age_days) return null;
  const url = `https://manifund.org/projects/${p.slug}`;
  const desc = p.description || '';
  const donated = (p.txns || []).filter((t) => t.amount > 0 && (!t.token || t.token === 'USD')).reduce((s, t) => s + t.amount, 0);
  const offered = (p.bids || []).filter((b) => b.status === 'pending').reduce((s, b) => s + (b.amount || 0), 0);
  const signals = { prior_grants: [], endorsements: [], platform_funding: [] };
  if (donated > 0) signals.platform_funding.push(verified(`Manifund records ${money(donated)} transferred to this project`, url, 'Manifund platform record', fetchedAt, { amount: donated }));
  if (offered > 0) signals.platform_funding.push(verified(`Manifund records ${money(offered)} in pending offers from donors or regrantors`, url, 'Manifund platform record', fetchedAt, { amount: offered, pending: true }));
  const leadName = p.profiles?.full_name || p.profiles?.username || 'Unknown';
  return {
    id: `manifund:${p.id}`,
    source: 'manifund',
    source_label: 'Manifund',
    source_url: url,
    fetched_at: fetchedAt,
    created_at: p.created_at,
    title: p.title,
    what: excerpt(p.blurb, 320) || firstSentences(desc, 2),
    who: { name: leadName, lead_name: p.profiles?.full_name || null, listed_by: leadName, profile_url: p.profiles?.username ? `https://manifund.org/${p.profiles.username}` : null, org: null, website: null, kind: 'unknown' },
    amount: { min: p.min_funding || null, ideal: p.funding_goal || null, currency: 'USD', status: 'verified as the ask', source_url: url },
    platform_tags: (p.causes || []).map((c) => c.title),
    stage: p.stage,
    text: `${p.title}\n${p.blurb || ''}\n${desc}`.slice(0, 2500),
    claims: [
      claim('What they say they will do', firstSentences(p.blurb || desc, 2), url, 'blurb'),
      claim('Their description (excerpt)', excerpt(desc, 600), url, 'description'),
    ],
    signals,
    cited: extractCitations(desc),
  };
}
