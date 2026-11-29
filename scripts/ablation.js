// "Is ThesisMap better than asking a chat model?" For each session with a first read (and the demo persona),
// ask Claude, with no tools and no ThesisMap data, for specific open grant opportunities matching the funder's
// own words. Then measure, against the same open listings:
//   - how many suggestions correspond to a real open listing;
//   - how many of those pass ThesisMap's quality gate;
//   - overlap with ThesisMap's shortlist;
//   - how many suggestions came with a checkable source.
// Needs THESISMAP_ANTHROPIC_API_KEY. Writes data/eval/ablation.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/cache.js';
import { jsonCall, llmStatus, usage } from '../src/llm.js';
import { listSessions } from '../src/store.js';
import { runPersona } from '../src/persona.js';
import { rank } from '../src/ranking.js';
import { classifyOpportunity } from '../src/classify.js';
import { sessionTemplates } from '../src/elicitation.js';
import { loadAllResearch } from '../src/research/runner.js';
import { normTitle } from '../src/records.js';

if (!llmStatus().enabled) {
  console.log('Not run: needs THESISMAP_ANTHROPIC_API_KEY. Nothing written.');
  process.exit(0);
}
const research = loadAllResearch();
const opps = JSON.parse(readFileSync(join(ROOT, 'data', 'opportunities.json'), 'utf8')).opportunities.map((o) => ({ ...o, _ivs: classifyOpportunity(o), _research: research[o.id] }));
const sessions = [await runPersona(), ...listSessions().filter((s) => s.first_read && !s.persona)].slice(0, 10);
const schema = { type: 'object', additionalProperties: false, required: ['suggestions'], properties: { suggestions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'organisation', 'why', 'source_url'], properties: { name: { type: 'string' }, organisation: { type: 'string' }, why: { type: 'string' }, source_url: { type: 'string' } } } } } };

function matchListing(sugg) {
  const words = new Set(normTitle(`${sugg.name} ${sugg.organisation}`).split(' ').filter((w) => w.length > 4));
  let best = null;
  for (const o of opps) {
    const ow = normTitle(`${o.title} ${o.who?.org?.name || ''}`).split(' ').filter((w) => w.length > 4);
    const inter = ow.filter((w) => words.has(w)).length;
    const score = inter / Math.max(3, Math.min(words.size, ow.length));
    if (score >= 0.6 && (!best || score > best.score)) best = { o, score };
  }
  return best?.o || null;
}

const results = [];
for (const s of sessions) {
  const words = s.statements.filter((x) => ['goal', 'worry', 'crux', 'crux_reason', 'grant_size', 'budget', 'constraints'].includes(x.kind)).map((x) => `- ${x.kind}: ${x.text}`).join('\n');
  const r = await jsonCall('You are a helpful assistant advising an AI safety funder.', `Here is what a funder told me about their views and budget:\n${words}\n\nSuggest 10 specific grant opportunities (projects or organisations currently seeking funding) that best match. Give a link for each.`, schema, { maxTokens: 4000, effort: 'medium' });
  if (!r) continue;
  const funder = { ...s.funder, _templateById: Object.fromEntries(sessionTemplates(s).map((t) => [t.id, t])) };
  const ranked = rank(opps, funder);
  const shortIds = new Set(ranked.shortlist.map((x) => x.id));
  const byId = Object.fromEntries(ranked.all.map((x) => [x.id, x]));
  const rows = r.suggestions.map((sg) => { const m = matchListing(sg); return { ...sg, matched_listing: m ? { id: m.id, title: m.title, url: m.source_url } : null, gate_passed: m ? byId[m.id]?.gate.passed : null, in_thesismap_shortlist: m ? shortIds.has(m.id) : false, has_source: /^https?:\/\//.test(sg.source_url) }; });
  results.push({ session: s.id, persona: s.persona || null, suggestions: rows.length, matched_open_listing: rows.filter((x) => x.matched_listing).length, matched_and_pass_gate: rows.filter((x) => x.gate_passed).length, overlap_with_shortlist: rows.filter((x) => x.in_thesismap_shortlist).length, with_source_link: rows.filter((x) => x.has_source).length, thesismap_shortlist: ranked.shortlist.length, thesismap_shortlist_pass_gate: ranked.shortlist.filter((x) => x.gate.passed).length, rows });
}
mkdirSync(join(ROOT, 'data', 'eval'), { recursive: true });
writeFileSync(join(ROOT, 'data', 'eval', 'ablation.json'), JSON.stringify({ generated_at: new Date().toISOString(), model: llmStatus().model, note: 'Chat model given only the funder\'s own words; matched against the same open listings ThesisMap uses. A link that does not match an open listing may still be real but is not currently seeking funding on these platforms.', results, usage }, null, 1));
console.log(results.map((x) => `${x.session}: ${x.matched_open_listing}/${x.suggestions} match open listings, ${x.matched_and_pass_gate} pass gate, ${x.overlap_with_shortlist} overlap with ThesisMap`).join('\n'));
