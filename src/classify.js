// Tag text (an application, a funder's first read) with intervention types from the library taxonomy.
// Deterministic keyword matching so every tag can show the words that produced it.
import { loadLibrary } from './library.js';
import { rankingConfig } from './config.js';

// Platform tags (grantmaking.ai work areas, Manifund causes) mapped to intervention ids.
export const TAG_MAP = {
  control: ['control'], interp: ['interp'], interpretability: ['interp'], evals: ['evals'], governance: ['governance-policy'],
  'ai governance': ['governance-policy'], comms: ['comms-advocacy'], media: ['comms-advocacy'], 'ai safety advocacy': ['comms-advocacy'],
  advocacy: ['comms-advocacy'], training: ['field-building'], hub: ['field-building'], community: ['field-building'],
  incubator: ['field-building'], 'ai safety field-building': ['field-building'], 'ais field-building': ['field-building'],
  robustness: ['adversarial-robustness'], security: ['infosec'], 'alignment theory': ['agent-foundations'],
  oversight: ['scalable-oversight'], verification: ['international-coordination', 'compute-governance'], standards: ['lab-practices'],
  forecasting: ['strategy-forecasting'], epistemics: ['societal-resilience'], 'model organisms': ['model-organisms'],
  'multi-agent': ['cooperative-ai'], alignment: ['alignment-training'],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reCache = new Map();
function kwRe(kw) {
  if (!reCache.has(kw)) reCache.set(kw, new RegExp(`(^|[^a-z0-9])${esc(kw.toLowerCase())}(s|es)?([^a-z0-9]|$)`, 'g'));
  return reCache.get(kw);
}
function countHits(text, kw, cap) {
  if (!text) return 0;
  const m = text.match(kwRe(kw));
  return Math.min(m ? m.length : 0, cap);
}

/** Returns { [interventionId]: { score 0..1, hits: [keywords] } } for interventions with any hit. */
// Plain-language words a funder might use (first read, own chain). Only used when lay: true,
// because in applications these words are too common to be informative.
const LAY = {
  evals: ['evaluation', 'evaluations', 'eval', 'testing', 'tests', 'benchmark', 'measure', 'measuring'],
  control: ['control', 'monitoring', 'containment', 'sandbox'],
  interp: ['interpretability', 'interp', 'inside the model', 'internals', 'detecting deception', 'look inside'],
  'model-organisms': ['model organisms', 'demonstrations of misalignment'],
  'field-building': ['fellowship', 'fellowships', 'training people', 'mentoring', 'researchers', 'talent', 'new people', 'students', 'programme', 'program'],
  'governance-policy': ['policy', 'governance', 'regulation', 'regulators', 'law', 'government'],
  'comms-advocacy': ['advocacy', 'media', 'communication', 'public', 'outreach', 'awareness'],
  'international-coordination': ['international', 'treaty', 'china', 'diplomacy'],
  'compute-governance': ['compute', 'chips', 'hardware'],
  'agent-foundations': ['theory', 'theoretical', 'foundations', 'maths', 'math'],
  'scalable-oversight': ['oversight', 'supervision', 'debate'],
  'alignment-training': ['alignment research', 'training methods', 'rlhf', 'alignment techniques'],
  'lab-practices': ['lab practices', 'safety frameworks', 'labs'],
  infosec: ['security', 'weights theft', 'cyber'],
  'strategy-forecasting': ['forecasting', 'strategy', 'timelines', 'scenarios'],
  'societal-resilience': ['democracy', 'institutions', 'society', 'economy', 'jobs'],
  'transparency-monitoring': ['transparency', 'incident', 'whistleblow', 'tracking'],
  'cooperative-ai': ['multi-agent', 'cooperation', 'game theory'],
  'adversarial-robustness': ['jailbreak', 'robustness', 'red teaming', 'red-teaming'],
};

export function classify({ title = '', summary = '', body = '', tags = [], lay = false }) {
  const { interventions } = loadLibrary();
  const c = rankingConfig().classifier;
  const T = title.toLowerCase(), S = summary.toLowerCase(), B = body.toLowerCase();
  const out = {};
  for (const iv of interventions) {
    let w = 0;
    const hits = [];
    for (const kw of iv.keywords || []) {
      const h = countHits(T, kw, c.max_hits_per_keyword) * c.title_weight
        + countHits(S, kw, c.max_hits_per_keyword) * c.summary_weight
        + countHits(B, kw, c.max_hits_per_keyword) * c.body_weight;
      if (h > 0) { w += h; hits.push(kw); }
    }
    if (lay) for (const kw of LAY[iv.id] || []) {
      const h = countHits(S, kw, c.max_hits_per_keyword) * c.summary_weight + countHits(B, kw, c.max_hits_per_keyword) * c.body_weight;
      if (h > 0) { w += h; hits.push(kw); }
    }
    for (const t of tags) {
      if ((TAG_MAP[t.toLowerCase()] || []).includes(iv.id)) { w += c.platform_tag_weight; hits.push(`platform tag: ${t}`); }
    }
    if (w > 0) out[iv.id] = { score: +(1 - Math.exp(-w / c.saturation)).toFixed(3), hits: hits.slice(0, 8) };
  }
  return out;
}

export function classifyOpportunity(o) {
  return classify({ title: o.title, summary: o.what, body: o.text, tags: o.platform_tags || [] });
}
