// Claim-checking agent. For one application:
//   1. extract checkable claims as verbatim spans (Claude if available, else pattern rules);
//   2. gather evidence with public APIs (arXiv, Crossref, Semantic Scholar, OpenReview, GitHub, grants database,
//      the cited page itself);
//   3. reach a verdict per claim: supported, partly supported, contradicted, not found, could not check.
// A verdict is only "supported" when it links to evidence. Nothing here is ever labelled "verified": that word is
// reserved for platform and third-party records. Tool research gets its own status.
import { arxivById, arxivSearchTitle, crossrefDoi, paperTitleSearch, openreviewSearch, githubRepo, pageCheck, allGrants, titleSim, nameInAuthors, norm } from './tools.js';
import { jsonCall, webResearch, extractJson, llmStatus } from '../llm.js';
import { extractCitations } from '../records.js';

export const RESEARCH_STATUS = 'supported by tool research';

const PATTERNS = [
  ['publication', /\b(published|paper|preprint|accepted (at|to|in)|neurips|icml|iclr|acl|emnlp|aaai|facct|workshop paper|arxiv|co-?authored|first author|journal)\b/i],
  ['code', /(github\.com\/|\b(released|published|built|developed|shipped) (a|an|the|our)? ?(open[- ]source )?(tool|library|package|dataset|benchmark|repository|codebase)\b)/i],
  ['prior_funding', /\b(funded by|grant from|grants? (of|totall?ing)|received (a |an )?(\$[\d,.]+[km]? )?(grant|funding)|awarded|ltff|long-term future fund|open philanthropy|coefficient giving|survival and flourishing|sff|manifund regrant|lightspeed)\b/i],
  ['employment', /\b(worked (at|for|with)|previously (at|worked)|formerly|currently (at|a|an)|research (scientist|engineer|fellow) at|interned? at|employed (at|by)|scholar at|fellow at|mats scholar|mats fellow|alumn(us|a|i) of)\b/i],
  ['education', /\b(phd|ph\.d|doctorate|master'?s|msc|m\.sc|bsc|b\.sc|undergraduate|postdoc|professor|lecturer)\b/i],
  ['traction', /\b\d[\d,.]*\+?\s*(k\s*)?(users|downloads|stars|participants|attendees|subscribers|views|citations|readers|members|students|signups|sign-ups)\b/i],
  ['award', /\b(won|winner|prize|award(ed)?|1st place|first place|top \d+%?)\b/i],
];

// Sentences with markdown removed (links kept as "text (url)"), so quotes read cleanly.
function sentences(text) {
  return String(text).replace(/\r/g, '').replace(/\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '$1 ($2)').replace(/[*_`]{1,3}/g, '').replace(/<(https?:[^>]+)>/g, '$1')
    .split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/^[-#>\s]+/, '').trim()).filter((s) => s.length >= 25);
}
// Statements about NOT having something are not claims to check.
const NEGATIVE = /\b(applied (for|to)|pending|have not (yet )?(received|been)|no (funding|grants?) (has|have) been|not yet (funded|received)|\$0 (external )?funding|plan to|will be|would like to)\b/i;

export function extractClaimsRules(text) {
  const out = [];
  for (const s of sentences(text)) {
    const hit = PATTERNS.find(([, re]) => re.test(s));
    if (!hit || NEGATIVE.test(s)) continue;
    if (out.some((c) => c.span === s || (refScore(refsFrom(s)) && JSON.stringify(refsFrom(s)) === JSON.stringify(c.refs)))) continue;
    const span = s.length > 320 ? s.slice(0, 317) + '…' : s;
    out.push({ span, type: hit[0], refs: refsFrom(s), extracted_by: 'rules' });
  }
  // Prefer claims with concrete references (ids, links), then keep order.
  return out.sort((a, b) => refScore(b.refs) - refScore(a.refs)).slice(0, 10);
}
function refScore(r) { return r.arxiv.length * 3 + r.dois.length * 3 + r.github.length * 2 + r.titles.length * 2 + r.urls.length; }

export function refsFrom(s) {
  const arxiv = [...new Set((s.match(/\b(\d{4}\.\d{4,5})(v\d+)?\b/g) || []).map((x) => x.replace(/v\d+$/, '')))];
  const dois = [...new Set((s.replace(/\\(?=[./_-])/g, '').match(/\b10\.\d{4,9}\/[^\s)\]"',;\\]+/g) || []).map((d) => d.replace(/[.]+$/, '').replace(/v\d+$/, '')))];
  const github = [...new Set((s.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/g) || []).map((g) => g.replace(/^github\.com\//, '').replace(/\.git$|[.]+$/, '')))];
  const titles = [...new Set((s.match(/["“]([^"”]{12,160})["”]/g) || []).map((t) => t.slice(1, -1)))];
  const { urls, orgs } = extractCitations(s);
  return { arxiv, dois, github, titles, urls: urls.filter((u) => !/github\.com|arxiv\.org|doi\.org/.test(u)).slice(0, 3), orgs };
}

async function extractClaimsLLM(text) {
  const schema = { type: 'object', additionalProperties: false, required: ['claims'], properties: { claims: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['span', 'type', 'what_would_verify'], properties: { span: { type: 'string' }, type: { type: 'string', enum: ['publication', 'code', 'prior_funding', 'employment', 'education', 'traction', 'award', 'other'] }, what_would_verify: { type: 'string' } } } } } };
  const r = await jsonCall(
    'You extract checkable factual claims an applicant makes about their own past (publications, code, prior funding, roles, degrees, traction numbers, awards). Ignore plans, opinions and claims about the world. Copy each claim as an exact substring of the application, at most 300 characters. At most 10 claims, most important first.',
    `APPLICATION:\n${text.slice(0, 20000)}`, schema, { worker: true });
  if (!r) return null;
  return r.claims.filter((c) => text.includes(c.span)).map((c) => ({ span: c.span, type: c.type, what_would_verify: c.what_would_verify, refs: refsFrom(c.span), extracted_by: 'llm' }));
}

async function gatherEvidence(claim, ctx) {
  const ev = [];
  const name = ctx.lead_name;
  for (const id of claim.refs.arxiv) {
    const a = await arxivById(id);
    ev.push({ tool: 'arXiv', url: a.url, ok: a.ok, unknown: a.unknown, detail: a.ok ? `arXiv ${id}: "${a.title}" (${a.published}); authors ${a.authors.slice(0, 6).join(', ')}${a.authors.length > 6 ? '…' : ''}` : a.unknown ? `arXiv could not be reached` : `arXiv ${id} not found`, author_match: name ? nameInAuthors(name, a.authors) : null });
  }
  for (const doi of claim.refs.dois) {
    const c = await crossrefDoi(doi);
    ev.push({ tool: `DOI (${c.registry || 'doi.org'})`, url: c.url, ok: c.ok, unknown: c.unknown, detail: c.ok ? `DOI ${doi}${c.title ? `: "${c.title}"` : ''}${c.year ? ` (${c.year}${c.venue ? `, ${c.venue}` : ''})` : ''}` : `DOI ${doi}: ${c.note}`, author_match: name && c.authors?.length ? nameInAuthors(name, c.authors) : null });
  }
  for (const repo of claim.refs.github) {
    const g = await githubRepo(repo);
    ev.push({ tool: 'GitHub', url: g.url, ok: g.ok, exists: g.exists, detail: !g.ok ? `GitHub could not be reached (HTTP ${g.status})` : g.exists ? `Repository exists; created ${g.created}, last push ${g.pushed}, ${g.stars} stars` : 'Repository not found' });
  }
  if (claim.type === 'publication' && !claim.refs.arxiv.length && !claim.refs.dois.length) {
    const q = claim.refs.titles[0] || (claim.span.match(/^[^(:]{12,160}?(?=\s\(https?:|$)/)?.[0]) || claim.span;
    // arXiv title search first (generous limits), then Semantic Scholar.
    let s = await arxivSearchTitle(q);
    let best = s.papers.map((p) => ({ ...p, venue: 'arXiv', sim: titleSim(q, p.title) })).sort((a, b) => b.sim - a.sim)[0];
    if (!best || best.sim < 0.75) {
      const s2 = await paperTitleSearch(q, { limit: 3 });
      const b2 = s2.papers.map((p) => ({ ...p, sim: titleSim(q, p.title) })).sort((a, b) => b.sim - a.sim)[0];
      if (b2 && (!best || b2.sim > best.sim)) { best = b2; s = s2; }
      else if (!s.ok && !s2.ok) s = s2;
    }
    if (s.ok && best && (claim.refs.titles.length ? best.sim >= 0.75 : best.sim >= 0.6)) {
      ev.push({ tool: best.venue === 'arXiv' ? 'arXiv search' : (process.env.S2_API_KEY ? 'Semantic Scholar' : 'OpenAlex'), url: best.url, ok: true, detail: `Closest paper: "${best.title}" (${best.year}${best.venue ? `, ${best.venue}` : ''}); authors ${best.authors.slice(0, 6).join(', ')}`, author_match: name ? nameInAuthors(name, best.authors) : null, sim: +best.sim.toFixed(2) });
    } else {
      ev.push({ tool: process.env.S2_API_KEY ? 'arXiv and Semantic Scholar' : 'arXiv and OpenAlex', url: s.url, ok: s.ok, detail: s.ok ? 'No closely matching paper found' : `Search failed (HTTP ${s.status})`, none: s.ok });
      if (claim.refs.titles.length) {
        const o = await openreviewSearch(claim.refs.titles[0]);
        const hit = o.notes.find((n) => titleSim(claim.refs.titles[0], n.title) >= 0.75);
        if (hit) ev.push({ tool: 'OpenReview', url: hit.url, ok: true, detail: `OpenReview: "${hit.title}"${hit.venue ? ` (${hit.venue})` : ''}`, author_match: name ? nameInAuthors(name, hit.authors) : null });
      }
    }
  }
  if (claim.type === 'prior_funding') {
    const grants = await allGrants();
    const names = [ctx.lead_name, ctx.org_name].filter(Boolean).map(norm);
    const hits = grants.filter((g) => names.some((n) => n && norm(g.recipient?.name || '').includes(n)));
    for (const g of hits.slice(0, 3)) ev.push({ tool: 'grantmaking.ai grants database', url: g.sourceUrl || g.webUrl, ok: true, detail: `${g.funder?.name || 'Funder'} → ${g.recipient?.name}: ${g.amountHidden ? 'amount private' : `$${Number(g.amount).toLocaleString('en-GB')}`} (${(g.dateAwarded || '').slice(0, 7)}, source ${g.source || 'n/a'})`, grant: true });
    if (!hits.length) ev.push({ tool: 'grantmaking.ai grants database', url: 'https://app.grantmaking.ai/database', ok: true, none: true, detail: `No public grant found to ${names.join(' or ')}` });
  }
  for (const u of claim.refs.urls) {
    const p = await pageCheck(u);
    ev.push({ tool: 'Cited page', url: u, ok: p.ok, detail: p.ok ? `Page resolves${p.title ? `: "${p.title.slice(0, 100)}"` : ''}` : p.status === 'robots' ? 'Not fetched: the site\'s robots.txt disallows it' : `Page did not resolve (HTTP ${p.status})`, weak: true, none: p.status === 'robots' ? false : undefined });
  }
  return ev;
}

function ruleVerdict(claim, ev) {
  const strong = ev.filter((e) => e.ok && !e.none && !e.weak && e.exists !== false);
  if (strong.some((e) => e.author_match === true || e.grant || (e.tool === 'GitHub' && e.exists))) return { verdict: 'supported', reason: 'A public record matches the claim and names the applicant (or is the cited repository).' };
  if (strong.length) return { verdict: 'partly supported', reason: 'A public record matches the work cited, but it does not clearly name the applicant.' };
  if (!ev.some((e) => e.ok && !e.none) && (ev.some((e) => e.tool === 'GitHub' && e.exists === false) || ev.some((e) => e.tool === 'arXiv' && !e.ok && !e.unknown) || ev.some((e) => e.tool.startsWith('DOI') && !e.ok && !e.unknown))) return { verdict: 'contradicted', reason: 'A specific identifier in the claim does not resolve.' };
  if (ev.some((e) => e.none)) return { verdict: 'not found', reason: 'Searched public records; nothing matching found. Absence of evidence is not evidence the claim is false.' };
  if (ev.some((e) => e.weak && e.ok)) return { verdict: 'partly supported', reason: 'The page the claim cites exists; its content was not checked.' };
  return { verdict: 'could not check', reason: ['employment', 'education', 'award', 'traction'].includes(claim.type) ? 'No public API covers this kind of claim; needs web research.' : 'No checkable reference in the claim.' };
}

async function llmVerdict(claim, ev, ctx) {
  // Claims no API covers: let Claude search the web, then judge with the gathered sources.
  let web = null;
  if (!ev.some((e) => e.ok && !e.none) && ['employment', 'education', 'award', 'traction', 'publication', 'other'].includes(claim.type)) {
    web = await webResearch(
      'You check one factual claim an applicant made about their own past. Search the public web. Use only professional public information. Do not look for or report contact details or private life. Reply with a JSON object: {"verdict": "supported"|"partly supported"|"contradicted"|"not found", "reason": "one or two sentences", "evidence_urls": [urls you relied on]}.',
      `Applicant: ${ctx.lead_name || 'unknown'}${ctx.org_name ? ` (organisation: ${ctx.org_name})` : ''}\nClaim (quoted from their application): "${claim.span}"`);
    const j = web ? extractJson(web.text) : null;
    if (j?.verdict) {
      const known = new Set((web.sources || []).map((s) => s.url));
      const urls = (j.evidence_urls || []).filter((u) => known.has(u));
      if (j.verdict !== 'not found' && !urls.length) return { verdict: 'not found', reason: 'Web research gave a verdict without a source it actually retrieved; treated as not found.', method: 'llm+web' };
      for (const u of urls) ev.push({ tool: 'Web search (Claude)', url: u, ok: true, detail: (web.sources.find((s) => s.url === u) || {}).title || u });
      return { verdict: j.verdict, reason: j.reason, method: 'llm+web' };
    }
  }
  const schema = { type: 'object', additionalProperties: false, required: ['verdict', 'reason', 'evidence_used'], properties: { verdict: { type: 'string', enum: ['supported', 'partly supported', 'contradicted', 'not found', 'could not check'] }, reason: { type: 'string' }, evidence_used: { type: 'array', items: { type: 'integer' } } } };
  const r = await jsonCall('You judge whether public evidence supports a claim an applicant made. Be strict: "supported" needs evidence that matches the specific claim and the applicant. Cite evidence by index. If evidence is missing, say "not found" or "could not check"; absence of evidence is not contradiction.',
    `Applicant: ${ctx.lead_name || 'unknown'}${ctx.org_name ? ` (organisation: ${ctx.org_name})` : ''}\nCLAIM: "${claim.span}"\nEVIDENCE:\n${ev.map((e, i) => `[${i}] ${e.tool}: ${e.detail} (${e.url})`).join('\n') || '(none)'}`, schema, { worker: true });
  if (!r) return null;
  if (r.verdict === 'supported' && !r.evidence_used.some((i) => ev[i]?.ok)) return { verdict: 'partly supported', reason: `${r.reason} (Downgraded: no cited evidence item resolved.)`, method: 'llm' };
  return { verdict: r.verdict, reason: r.reason, method: 'llm' };
}

/** Run the claim-checking agent on one application's full text. */
export async function checkClaims(text, ctx) {
  const llm = llmStatus().enabled;
  let claims = (llm && (await extractClaimsLLM(text))) || extractClaimsRules(text);
  const out = [];
  for (const c of claims) {
    const ev = await gatherEvidence(c, ctx);
    const v = (llm && (await llmVerdict(c, ev, ctx))) || { ...ruleVerdict(c, ev), method: 'rules' };
    out.push({ ...c, verdict: v.verdict, reason: v.reason, method: v.method, evidence: ev.map(({ author_match, sim, ...e }) => ({ ...e, author_match })) });
  }
  const tally = Object.fromEntries(['supported', 'partly supported', 'contradicted', 'not found', 'could not check'].map((k) => [k, out.filter((c) => c.verdict === k).length]));
  return { claims: out, tally, method: llm ? 'claude + public APIs' : 'pattern rules + public APIs' };
}
