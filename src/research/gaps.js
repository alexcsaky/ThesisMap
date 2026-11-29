// Gap research. Before the tool calls something a gap, it checks the wider world, not just the two platforms:
//   - recent papers on the step and kind of work (Semantic Scholar, last two years);
//   - public grants of that kind (grantmaking.ai grants database).
// Library-level, so it is computed once for every template step and intervention pair and reused for all funders.
// It also supplies people for gap-finding from publication records, each with the paper as source.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadLibrary } from '../library.js';
import { classify } from '../classify.js';
import { openalexSearch, allGrants } from './tools.js';
import { RESEARCH_DIR } from './runner.js';
import { jsonCall, llmStatus } from '../llm.js';
import { money } from '../records.js';

const FILE = join(RESEARCH_DIR, '_gap-evidence.json');
export function loadGapEvidence() { return existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { pairs: {} }; }

const GENERIC = new Set(['model', 'models', 'becomes', 'human', 'humans', 'their', 'there', 'which', 'build', 'built', 'agents', 'systems', 'growing', 'arises', 'beyond', 'opportunity', 'possibly', 'unintended', 'reliably', 'when', 'gain', 'gains']);
/** A boolean OpenAlex query for one step and kind of work, anchored to AI so results stay on topic. */
const QUERIES = JSON.parse(readFileSync(join(RESEARCH_DIR, '..', 'library', 'gap-queries.json'), 'utf8'));
export function gapQuery(step, iv, templateId) {
  const sq = QUERIES.steps[`${templateId}:${step.id}`];
  const iq = QUERIES.interventions[iv?.id];
  if (sq && iq) return `(${sq}) AND (${iq})`;
  const words = (step.label.toLowerCase().match(/[a-z-]{5,}/g) || []).filter((w) => !GENERIC.has(w)).slice(0, 2);
  return [...words, `"${iv?.keywords?.[0] || ''}"`, '("language model" OR "artificial intelligence" OR "AI safety")'].join(' AND ');
}

export async function refreshGapEvidence() {
  const { templates, interventionById } = loadLibrary();
  const grants = await allGrants();
  const recentGrants = grants.filter((g) => (g.dateAwarded || '') >= `${new Date().getFullYear() - 2}`);
  const grantIvs = recentGrants.map((g) => ({ g, ivs: classify({ title: g.name || '', summary: g.purpose || '' }) }));
  const pairs = {};
  for (const t of templates) {
    for (const s of t.steps) {
      for (const iid of s.interventions) {
        const iv = interventionById[iid];
        const query = gapQuery(s, iv, t.id);
        const r = await openalexSearch(query, { fromYear: new Date().getFullYear() - 2, perPage: 20 });
        const authors = {};
        for (const p of r.papers) for (const a of p.authors.slice(0, 6)) { (authors[a.name] ||= { name: a.name, id: a.id, papers: [] }).papers.push({ title: p.title, url: p.url, year: p.year }); }
        const topAuthors = Object.values(authors).sort((a, b) => b.papers.length - a.papers.length).slice(0, 6);
        const g = grantIvs.filter((x) => (x.ivs[iid]?.score || 0) >= 0.4).map((x) => x.g);
        pairs[`${t.id}:${s.id}:${iid}`] = {
          query, papers_total: r.total, search_ok: r.ok, search_url: r.url,
          top_papers: r.papers.slice(0, 5).map((p) => ({ title: p.title, year: p.year, url: p.url, citations: p.citations })),
          authors: topAuthors,
          recent_grants: { n: g.length, total_usd: g.reduce((a, x) => a + (x.amountHidden ? 0 : Number(x.amount) || 0), 0), examples: g.slice(0, 3).map((x) => ({ name: x.name, funder: x.funder?.name, amount: x.amountHidden ? null : Number(x.amount), url: x.sourceUrl || x.webUrl })) },
        };
      }
    }
  }
  const out = { generated_at: new Date().toISOString(), pairs };
  writeFileSync(FILE, JSON.stringify(out, null, 1));
  return out;
}

/** How "real" a gap is, from the wider evidence. */
export function gapVerdict(ev) {
  if (!ev) return { level: 'unchecked', text: 'Not yet checked against the literature and public grants.' };
  const papers = ev.papers_total ?? 0, grants = ev.recent_grants?.n ?? 0;
  if (papers >= 200 && grants >= 5) return { level: 'active elsewhere', text: `Active area: about ${papers} papers since ${new Date().getFullYear() - 2} and ${grants} public grants of this kind (${money(ev.recent_grants.total_usd)}). The gap is in open funding asks, not in the field.` };
  if (papers >= 50 || grants >= 3) return { level: 'partly covered', text: `Some work exists: about ${papers} recent papers and ${grants} recent public grants of this kind. Check whether it addresses this step specifically.` };
  return { level: 'likely gap', text: `Little visible work: about ${papers} recent papers and ${grants} recent public grants of this kind.` };
}

/** A request for proposals the funder could post. Claude drafts it when available; otherwise it is assembled from the plan. */
export async function draftRfp(gap, funder) {
  const G = funder?.money?.typical_grant?.best;
  if (llmStatus().enabled) {
    const schema = { type: 'object', additionalProperties: false, required: ['title', 'body'], properties: { title: { type: 'string' }, body: { type: 'string' } } };
    const r = await jsonCall('Draft a short request for proposals (under 350 words, British English, plain markdown) that a funder could post. Be concrete about scope, deliverables, who should apply, budget range and how proposals will be judged. Do not invent facts about the funder.',
      JSON.stringify({ gap: { title: gap.title, step: gap.step_label, threat_model: gap.template_name, what: gap.what, first_steps: gap.first_steps, cost: gap.cost, profile: gap.profile, evidence: gap.evidence_note }, typical_grant: G }), schema, { maxTokens: 2000 });
    if (r) return { ...r, method: 'drafted by Claude' };
  }
  return {
    title: `Request for proposals: ${gap.title}`,
    body: [`**Why:** ${gap.why_gap}`, `**What we want funded:** ${gap.what}`, `**First milestones:**\n${gap.first_steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`, `**Budget:** ${gap.cost}${G ? `; typical grant from this funder about ${money(G)}` : ''}.`, `**Who should apply:** ${gap.profile}`, '**How proposals will be judged:** a verified track record (past grants delivered, public outputs), a specific plan with milestones, and a clear link from the work to the step above.'].join('\n\n'),
    method: 'assembled from the plan (no Claude key)',
  };
}
