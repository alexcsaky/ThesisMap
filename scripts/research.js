// Batch-run the research agents over open opportunities and write data/research/*.json.
// Usage: node scripts/research.js [--limit N] [--only id1,id2] [--skip-done] [--gaps] [--parts claims,delivery,structure,review]
//   --gaps also refreshes the literature evidence for every template step (data/research/_gap-evidence.json).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/cache.js';
import { classifyOpportunity } from '../src/classify.js';
import { researchOpportunity, loadResearch } from '../src/research/runner.js';
import { refreshGapEvidence } from '../src/research/gaps.js';
import { llmStatus, usage, costUsd } from '../src/llm.js';

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const limit = Number(arg('--limit')) || Infinity;
const only = arg('--only')?.split(',') || null;
const skipDone = args.includes('--skip-done');
const parts = arg('--parts')?.split(',');

const opps = JSON.parse(readFileSync(join(ROOT, 'data', 'opportunities.json'), 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o) }));
console.log(`LLM: ${JSON.stringify(llmStatus())}`);
if (args.includes('--gaps')) { const g = await refreshGapEvidence(); console.log(`gap evidence: ${Object.keys(g.pairs).length} step/intervention pairs`); }
let todo = opps.filter((o) => (!only || only.includes(o.id)) && (!skipDone || !loadResearch(o.id)));
todo = todo.slice(0, limit);
const t0 = Date.now();
for (const [i, o] of todo.entries()) {
  const r = await researchOpportunity(o, opps, parts ? { parts } : undefined);
  const c = r.claims?.tally || {};
  console.log(`[${i + 1}/${todo.length}] ${o.title.slice(0, 60)} | claims ${r.claims?.claims?.length ?? 'err'} (supported ${c.supported ?? 0}, partly ${c['partly supported'] ?? 0}, contradicted ${c.contradicted ?? 0}) | delivery ${r.delivery?.status ?? 'err'} | structure ${Object.keys(r.structure?.step_support || {}).length} steps | budget ${r.review?.budget?.percentile ?? '-'}pct | ${r.seconds}s | $${r.llm_usage?.cost_usd_list ?? 0}`);
}
console.log(`done ${todo.length} in ${Math.round((Date.now() - t0) / 1000)}s; LLM usage ${JSON.stringify(usage)}, about $${costUsd()} at list prices`);
