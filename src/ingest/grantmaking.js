// grantmaking.ai ingestion via its documented public API (https://app.grantmaking.ai/resources/api).
// Anonymous reads only (~30 requests/minute per IP); every response is cached with URL and fetch date.
// Endorsements are not exposed by the API, so they are read from the public, robots-allowed
// /actively-fundraising listing (3 pages), which embeds the same records. That step can be disabled in config.
import { fetchCached } from '../cache.js';
import { claim, verified, excerpt, firstSentences, extractCitations, money, CLAIMED } from '../records.js';

const PAGE_HOST = 'https://app.grantmaking.ai';

export async function ingestGrantmaking(cfg, log = console.log) {
  const asks = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const res = await fetchCached(`${cfg.api}/funding-asks?limit=100&offset=${offset}&status=open`, { maxAgeHours: 12 });
    const rows = res.data?.data;
    if (!Array.isArray(rows)) { log(`grantmaking.ai: funding-asks failed (HTTP ${res.status})`); break; }
    asks.push(...rows.map((r) => ({ ...r, _fetched_at: res.fetched_at })));
    log(`grantmaking.ai: ${asks.length}/${res.data.meta?.total} funding asks${res.from_cache ? ' (cache)' : ''}`);
    if (asks.length >= (res.data.meta?.total || 0) || rows.length < 100) break;
  }
  const live = asks.filter((a) => a.status === 'open' && (!a.closesAt || Date.parse(a.closesAt) > Date.now()));
  const endorsements = cfg.endorsements_from_public_pages === false ? {} : await readEndorsements(log);

  const out = [];
  let i = 0;
  for (const a of live) {
    i++;
    const projectId = a.project?.id;
    let project = null, grants = [], org = null, orgGrants = [];
    if (projectId && cfg.fetch_project_details) {
      const pr = await fetchCached(`${cfg.api}/projects/${projectId}`, { maxAgeHours: 72 });
      project = pr.data?.data || null;
    }
    if (projectId && cfg.fetch_grants) {
      const gr = await fetchCached(`${cfg.api}/projects/${projectId}/grants?limit=100`, { maxAgeHours: 72 });
      grants = gr.data?.data || [];
    }
    const orgId = project?.orgId || a.project?.orgId;
    if (orgId && cfg.fetch_organizations) {
      const orr = await fetchCached(`${cfg.api}/organizations/${orgId}`, { maxAgeHours: 72 });
      org = orr.data?.data || null;
      if (cfg.fetch_grants) {
        const og = await fetchCached(`${cfg.api}/organizations/${orgId}/grants?limit=100`, { maxAgeHours: 72 });
        orgGrants = og.data?.data || [];
      }
    }
    if (i % 20 === 0) log(`grantmaking.ai: enriched ${i}/${live.length}`);
    out.push(normalise(a, project, org, [...grants, ...orgGrants], endorsements[projectId] || []));
  }
  return out;
}

async function readEndorsements(log) {
  const byProject = {};
  for (let page = 1; page <= 5; page++) {
    const url = `${PAGE_HOST}/actively-fundraising${page > 1 ? `?page=${page}` : ''}`;
    const res = await fetchCached(url, { maxAgeHours: 12, as: 'text' });
    if (typeof res.data !== 'string') break;
    const opps = parseFlightOpportunities(res.data);
    if (!opps.length) break;
    for (const o of opps) {
      const pid = o.opportunity?.id;
      if (!pid) continue;
      byProject[pid] = (o.endorsers || []).map((e) => ({ name: e.displayName || e.name, provenance: e.provenance || e.source || null }));
      if (o.opportunity?.importSource) byProject[pid].importSource = o.opportunity.importSource;
      byProject[pid].tags = o.opportunity?.tags || [];
      byProject[pid].lead = o.leadPerson?.name || null;
    }
    if (opps.length < 50) break;
  }
  log(`grantmaking.ai: endorsement data for ${Object.keys(byProject).length} projects`);
  return byProject;
}

// The public listing embeds records in Next.js flight data; decode and pull out {"opportunity":...} objects.
export function parseFlightOpportunities(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => m[1]);
  let flight = '';
  for (const c of chunks) { try { flight += JSON.parse(`"${c}"`); } catch { /* skip */ } }
  const found = [];
  let idx = 0;
  while ((idx = flight.indexOf('{"opportunity":', idx)) !== -1) {
    const obj = readJsonObject(flight, idx);
    if (obj) found.push(obj);
    idx += 15;
  }
  return found;
}
function readJsonObject(s, start) {
  let depth = 0, inStr = false, esc = false;
  for (let j = start; j < s.length; j++) {
    const ch = s[j];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { try { return JSON.parse(s.slice(start, j + 1)); } catch { return null; } } }
  }
  return null;
}

function normalise(a, project, org, grants, endorsers) {
  const pid = a.project?.id;
  const pageUrl = pid ? `${PAGE_HOST}/projects/${pid}` : `${PAGE_HOST}/actively-fundraising`;
  const apiUrl = `https://app.grantmaking.ai${a.apiPath}`;
  const fetchedAt = a._fetched_at;
  const text = [a.title, a.oneLiner, a.summary, a.theoryOfImpact, a.fundingUse, project?.trackRecord, org?.trackRecord, org?.descriptionShort].filter(Boolean).join('\n');
  const signals = { prior_grants: [], endorsements: [], platform_funding: [] };
  const seen = new Set();
  for (const g of grants) {
    if (seen.has(g.id)) continue; seen.add(g.id);
    const selfReported = /self/i.test(g.reporterKind || '') || /self/i.test(g.provenanceLabel || '');
    const amt = g.amountHidden ? null : Number(g.amount);
    const rec = {
      text: `${g.funder?.name || 'A funder'} → ${g.recipient?.name || 'recipient'}: ${amt ? money(amt) : 'amount private'}${g.dateAwarded ? ` (${g.dateAwarded.slice(0, 7)})` : ''}`,
      funder: g.funder?.name || null,
      amount: amt,
      date: g.dateAwarded || null,
      source_url: g.sourceUrl || g.webUrl,
      record_url: g.webUrl,
      status: selfReported ? CLAIMED : 'verified',
      verified_by: selfReported ? null : `third-party record via grantmaking.ai (source: ${g.source || 'unknown'})`,
      checked_at: fetchedAt,
    };
    signals.prior_grants.push(rec);
  }
  for (const e of endorsers) {
    signals.endorsements.push(verified(`Publicly endorsed on grantmaking.ai by ${e.name}${e.provenance ? ` (${e.provenance})` : ''}`, `${PAGE_HOST}/actively-fundraising`, 'grantmaking.ai public listing', fetchedAt, { name: e.name }));
  }
  if (endorsers.importSource?.sourceUrl) {
    signals.platform_funding.push(verified(endorsers.importSource.sourceTooltip || `Imported from ${endorsers.importSource.sourceKind}`, endorsers.importSource.sourceUrl, 'grantmaking.ai import record', fetchedAt, { kind: 'origin' }));
  }
  const claims = [
    claim('What they say they will do', a.oneLiner || firstSentences(a.summary, 2), pageUrl, 'oneLiner'),
    claim('Summary (excerpt)', excerpt(a.summary, 600), pageUrl, 'summary'),
  ];
  if (a.theoryOfImpact) claims.push(claim('Theory of impact (excerpt)', excerpt(a.theoryOfImpact, 400), pageUrl, 'theoryOfImpact'));
  if (project?.trackRecord || org?.trackRecord) claims.push(claim('Track record they state', excerpt(project?.trackRecord || org?.trackRecord, 400), pageUrl, 'trackRecord'));
  if (project?.fundingRaisedToDate || org?.fundingRaisedToDate) claims.push(claim('Funding raised to date (self-entered)', money(project?.fundingRaisedToDate || org?.fundingRaisedToDate), pageUrl, 'fundingRaisedToDate'));
  if (project?.teamSize || org?.teamSize) claims.push(claim('Team size (self-entered)', String(project?.teamSize || org?.teamSize), pageUrl, 'teamSize'));
  return {
    id: `grantmaking:${a.id}`,
    source: 'grantmaking.ai',
    source_label: 'grantmaking.ai',
    source_url: pageUrl,
    api_url: apiUrl,
    fetched_at: fetchedAt,
    created_at: a.createdAt,
    closes_at: a.closesAt,
    // Some asks imported from Manifund carry the generic title "Manifund funding goal"; use the project's name instead.
    title: /^\s*manifund funding goal\s*$/i.test(a.title || '') ? (a.project?.name && !/^\s*manifund funding goal\s*$/i.test(a.project.name) ? a.project.name : project?.name || a.oneLiner?.slice(0, 90) || a.title) : a.title,
    what: excerpt(a.oneLiner, 320) || firstSentences(a.summary, 2),
    who: {
      name: org?.name || endorsers.lead || a.project?.name || a.title,
      lead_name: endorsers.lead || null,
      listed_by: org?.name || endorsers.lead || null,
      org: org ? { name: org.name, website: org.websiteUrl, type: org.orgType } : null,
      website: project?.websiteUrl || org?.websiteUrl || null,
      profile_url: org ? `${PAGE_HOST}/orgs/${org.id}` : null,
      kind: org ? 'organisation' : 'project',
    },
    amount: { min: Number(a.amountRequested) || null, ideal: Number(a.idealAmount) || null, currency: 'USD', status: 'verified as the ask', source_url: pageUrl },
    platform_tags: endorsers.tags || [],
    stage: a.status,
    text: text.slice(0, 2500),
    claims,
    signals,
    cited: extractCitations(text),
    links: { manifund: (grants.find((g) => /manifund\.org\/projects/.test(g.sourceUrl || '')) || {}).sourceUrl || null },
  };
}
