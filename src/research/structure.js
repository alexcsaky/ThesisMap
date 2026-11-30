// Structured reading of an application: its theory of change as steps, each mapped to steps in the threat-model
// library, with the verbatim span it rests on. Funder-independent, so it is computed once per application.
// With Claude: three independent readings with the library in shuffled order; we keep the mean and spread per
// template step (single AI judgements are inconsistent and order-biased; aggregates are steadier).
// Without Claude: each sentence is matched to step descriptions by content-word overlap plus intervention keywords.
import { loadLibrary } from '../library.js';
import { classify } from '../classify.js';
import { jsonCall, llmStatus, matchQuote } from '../llm.js';

const STOP = new Set('the and for that with this from into their they them are was were will would could should have has had not but our its can may such more than also about which while what when where how why who all any each other some most many very just only into onto over under between through using use used based being been make made work works new model models ai system systems step'.split(' '));
const stem = (w) => w.replace(/(ing|ed|es|s|ly|ation|ment)$/, '');
const words = (s) => new Set((String(s).toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)).map(stem));

function stepIndex() {
  const { templates } = loadLibrary();
  return templates.flatMap((t) => t.steps.map((s) => ({ key: `${t.id}:${s.id}`, template: t.id, template_name: t.name, step: s.id, label: s.label, words: words(`${s.label} ${s.description}`), interventions: s.interventions })));
}

export function readStructureRules(text) {
  const idx = stepIndex();
  const sents = String(text).split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 30).slice(0, 80);
  const support = {};
  const steps = [];
  for (const s of sents) {
    const ws = words(s);
    const ivs = classify({ summary: s });
    let best = null;
    for (const st of idx) {
      let overlap = 0;
      for (const w of st.words) if (ws.has(w)) overlap++;
      const ivScore = Math.max(0, ...st.interventions.map((i) => ivs[i]?.score || 0));
      const score = Math.min(1, overlap / 4) * 0.6 + ivScore * 0.4;
      if (score >= 0.35 && (!best || score > best.score)) best = { ...st, score };
    }
    if (best) {
      steps.push({ span: s.length > 300 ? s.slice(0, 297) + '…' : s, maps_to: [{ template: best.template, step: best.step, label: best.label, confidence: +best.score.toFixed(2) }] });
      if (!support[best.key] || support[best.key].mean < best.score) support[best.key] = { mean: +best.score.toFixed(2), spread: null, span: s.slice(0, 300), runs: 1 };
    }
  }
  return { steps: steps.sort((a, b) => b.maps_to[0].confidence - a.maps_to[0].confidence).slice(0, 6), step_support: support, method: 'sentence-to-step matching (rules)', runs: 1 };
}

async function readStructureLLM(text, runs = 3) {
  const idx = stepIndex();
  const schema = { type: 'object', additionalProperties: false, required: ['theory_of_change'], properties: { theory_of_change: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['span', 'maps_to'], properties: { span: { type: 'string' }, maps_to: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'confidence'], properties: { key: { type: 'string' }, confidence: { type: 'number' } } } } } } } } };
  // Independent readings, run concurrently, each with the library in its own shuffled order.
  const readings = await Promise.all(Array.from({ length: runs }, async () => {
    const shuffled = [...idx].sort(() => Math.random() - 0.5);
    const out = await jsonCall(
      'You read a funding application and write out its theory of change as an ordered list of steps (at most 6), each as an exact quote from the application (at most 300 characters). For each step, list which threat-model steps it would reduce, by key, with confidence 0 to 1. Only map where the application\'s work would plausibly affect that step; leave maps_to empty otherwise. Be conservative.',
      `THREAT-MODEL STEPS (key: label):\n${shuffled.map((s) => `${s.key}: ${s.label} (${s.template_name})`).join('\n')}\n\nAPPLICATION:\n${text.slice(0, 16000)}`, schema, { worker: true });
    return out ? out.theory_of_change.map((x) => ({ ...x, span: matchQuote(text, x.span) })).filter((x) => x.span).map((x) => ({ span: x.span, maps_to: x.maps_to.filter((m) => idx.some((s) => s.key === m.key)) })) : null;
  }));
  const results = readings.filter(Boolean);
  if (!results.length) return null;
  // Aggregate: per template step, mean confidence across runs (0 when a run did not map it) and spread.
  const keys = new Set(results.flatMap((run) => run.flatMap((x) => x.maps_to.map((m) => m.key))));
  const support = {};
  for (const k of keys) {
    const per = results.map((run) => Math.max(0, ...run.flatMap((x) => x.maps_to.filter((m) => m.key === k).map((m) => m.confidence))));
    const mean = per.reduce((a, b) => a + b, 0) / per.length;
    const span = results.flatMap((run) => run.filter((x) => x.maps_to.some((m) => m.key === k))).map((x) => x.span)[0];
    support[k] = { mean: +mean.toFixed(2), spread: +(Math.max(...per) - Math.min(...per)).toFixed(2), span, runs: per.length };
  }
  const first = results[0].map((x) => ({ span: x.span, maps_to: x.maps_to.map((m) => { const s = idx.find((i) => i.key === m.key); return { template: s.template, step: s.step, label: s.label, confidence: support[m.key]?.mean ?? m.confidence }; }) }));
  return { steps: first, step_support: support, method: `Claude, ${results.length} independent readings in shuffled order (mean and spread)`, runs: results.length };
}

export async function readStructure(text) {
  return (llmStatus().enabled && (await readStructureLLM(text))) || readStructureRules(text);
}
