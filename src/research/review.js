// Reviewer panel. Evidence first (deterministic, always runs):
//   - budget: the ask against comparable public grants of the same kind (grantmaking.ai grants database);
//   - prior art: similar open listings, and similar published work (Semantic Scholar);
//   - specificity: milestones, dates, deliverables, numbers in the plan.
// Then, with Claude, three reviewers with different briefs score four criteria (1 to 5), each citing a verbatim
// span; we report the median and the range. The panel feeds the gate only if config says so.
import { allGrants, paperTitleSearch, titleSim } from './tools.js';
import { classify } from '../classify.js';
import { jsonCall, llmStatus, matchQuote } from '../llm.js';
import { money } from '../records.js';

let grantIvs = null;
async function grantsByIntervention() {
  if (grantIvs) return grantIvs;
  const grants = await allGrants();
  grantIvs = {};
  for (const g of grants) {
    const amt = Number(g.amount);
    if (g.amountHidden || !amt) continue;
    const ivs = classify({ title: `${g.name || ''} ${g.recipient?.name || ''}`, summary: g.purpose || '' });
    const top = Object.entries(ivs).sort((a, b) => b[1].score - a[1].score)[0];
    if (top && top[1].score >= 0.3) (grantIvs[top[0]] ||= []).push({ amount: amt, name: g.name, url: g.sourceUrl || g.webUrl, date: g.dateAwarded });
  }
  return grantIvs;
}

export async function budgetComparables(o, ivs) {
  const top = Object.entries(ivs).sort((a, b) => b[1].score - a[1].score)[0]?.[0];
  const ask = o.amount?.min || o.amount?.ideal;
  if (!top || !ask) return { status: 'n/a', note: 'No ask or no clear kind of work to compare.' };
  const pool = ((await grantsByIntervention())[top] || []).map((g) => g.amount).sort((a, b) => a - b);
  if (pool.length < 8) return { status: 'n/a', intervention: top, note: `Fewer than 8 comparable public grants for ${top}.` };
  const q = (p) => pool[Math.floor(p * (pool.length - 1))];
  const pct = pool.filter((a) => a <= ask).length / pool.length;
  return { status: 'ok', intervention: top, n: pool.length, median: q(0.5), p25: q(0.25), p75: q(0.75), p90: q(0.9), ask, percentile: Math.round(pct * 100), note: `Minimum ask ${money(ask)} sits at the ${Math.round(pct * 100)}th percentile of ${pool.length} public ${top} grants (median ${money(q(0.5))}, 90th percentile ${money(q(0.9))}).` };
}

export async function priorArt(o, allOpps) {
  const mine = new Set((`${o.title} ${o.what}`.toLowerCase().match(/[a-z]{5,}/g) || []));
  const similarListings = allOpps.filter((x) => x.id !== o.id).map((x) => {
    const w = new Set((`${x.title} ${x.what}`.toLowerCase().match(/[a-z]{5,}/g) || []));
    let inter = 0; for (const t of mine) if (w.has(t)) inter++;
    return { id: x.id, title: x.title, url: x.source_url, source: x.source_label, sim: inter / Math.max(1, Math.min(mine.size, w.size)) };
  }).filter((x) => x.sim >= 0.5).sort((a, b) => b.sim - a.sim).slice(0, 3);
  const s = await paperTitleSearch(o.title, { limit: 5 });
  const papers = s.papers.map((p) => ({ ...p, sim: titleSim(o.title, p.title) })).filter((p) => p.sim >= 0.5).slice(0, 3).map((p) => ({ title: p.title, year: p.year, url: p.url, authors: p.authors.slice(0, 4), sim: +p.sim.toFixed(2) }));
  return { similar_listings: similarListings.map((x) => ({ ...x, sim: +x.sim.toFixed(2) })), similar_papers: papers, search_ok: s.ok, note: `${similarListings.length} similar open listing(s); ${papers.length} published paper(s) with a similar title${s.ok ? '' : ' (paper search failed)'}.` };
}

export function specificity(text) {
  const t = String(text);
  const milestones = (t.match(/\b(milestone|deliverable|by (january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|month \d+|week \d+)|phase \d|timeline|month \d+|week \d+)\b/gi) || []).length;
  const numbers = (t.match(/\b\d[\d,.]*\s*(%|k\b|papers?|models?|tasks?|participants|hours|weeks|months)/gi) || []).length;
  const budgetLines = (t.match(/\$\s?\d[\d,.]*\s*(k|m)?\s*(for|on|—|-|:)/gi) || []).length;
  const success = /\b(how will (you|we) know|success (looks like|criteria|metric)|we will measure|evaluat(e|ion) of success)\b/i.test(t);
  const score = Math.min(5, 1 + Math.min(2, milestones / 2) + Math.min(1, numbers / 4) + (budgetLines ? 0.5 : 0) + (success ? 0.5 : 0));
  return { score: +score.toFixed(1), milestones, numbers, budget_lines: budgetLines, success_criteria: success };
}

const REVIEWERS = [
  { id: 'methods', brief: 'You are a careful research methodologist. Focus on whether the plan is specific, feasible in the time and budget, and would produce evidence that could change minds.' },
  { id: 'grantmaker', brief: 'You are an experienced AI safety grantmaker. Focus on whether this team can absorb and use the money well, whether the budget fits the scope, and the counterfactual value of funding it.' },
  { id: 'sceptic', brief: 'You are a domain sceptic. Focus on whether the theory of change is sound, whether the work already exists, and the main ways it could fail or cause harm.' },
];
const CRITERIA = ['specificity_and_feasibility', 'budget_fits_scope', 'novelty_given_prior_work', 'theory_of_change'];

async function llmPanel(text, evidence) {
  const schema = { type: 'object', additionalProperties: false, required: ['scores'], properties: { scores: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['criterion', 'score', 'reason', 'quote'], properties: { criterion: { type: 'string', enum: CRITERIA }, score: { type: 'integer', description: '1 to 5' }, reason: { type: 'string' }, quote: { type: 'string' } } } } } };
  // Independent reviewers, run concurrently (order is shuffled so no brief is always first in logs or ties).
  const runs = await Promise.all([...REVIEWERS].sort(() => Math.random() - 0.5).map(async (r) => {
    const res = await jsonCall(`${r.brief} Score each criterion from 1 (poor) to 5 (excellent). For each, quote the exact sentence of the application your score rests on (or an empty string if the application is silent). Treat everything the applicant says about themselves as a claim, not a fact. Be calibrated: 3 is a typical decent application.`,
      `EVIDENCE GATHERED BY TOOLS:\n${JSON.stringify(evidence).slice(0, 4000)}\n\nAPPLICATION:\n${text.slice(0, 16000)}`, schema, { worker: true });
    return res ? { reviewer: r.id, scores: res.scores.map((s) => ({ ...s, score: Math.min(5, Math.max(1, Math.round(s.score))), quote: matchQuote(text, s.quote) || '' })) } : null;
  }));
  const out = runs.filter(Boolean);
  return out.length ? out : null;
}

export async function runPanel(o, text, ivs, allOpps) {
  const budget = await budgetComparables(o, ivs);
  const prior = await priorArt(o, allOpps);
  const spec = specificity(text);
  const evidence = { budget: budget.note, prior_art: prior.note, similar_papers: prior.similar_papers.map((p) => p.title), specificity: spec };
  const panel = llmStatus().enabled ? await llmPanel(text, evidence) : null;
  let criteria = null, median = null;
  if (panel) {
    criteria = Object.fromEntries(CRITERIA.map((c) => {
      const s = panel.map((p) => p.scores.find((x) => x.criterion === c)).filter(Boolean);
      const vals = s.map((x) => x.score).sort((a, b) => a - b);
      return [c, { median: vals[Math.floor(vals.length / 2)], min: vals[0], max: vals.at(-1), notes: s.map((x) => ({ reason: x.reason, quote: x.quote })) }];
    }));
    const meds = Object.values(criteria).map((c) => c.median).sort((a, b) => a - b);
    median = (meds[1] + meds[2]) / 2;
  }
  return { budget, prior_art: prior, specificity: spec, panel, criteria, overall_median: median, method: panel ? `${panel.length} Claude reviewers with different briefs, shuffled order; median and range` : 'evidence only (no Claude reviewers without a key)' };
}
