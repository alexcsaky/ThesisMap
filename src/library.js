// Threat-model library: templates (causal chains, cruxes, interventions per step, sources) and the
// intervention taxonomy shared with opportunity tagging. Files live in data/library/.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './cache.js';

const LIB = join(ROOT, 'data', 'library');
let cache = null;

export function loadLibrary(force = false) {
  if (cache && !force) return cache;
  const interventions = JSON.parse(readFileSync(join(LIB, 'interventions.json'), 'utf8'));
  const tdir = join(LIB, 'templates');
  const templates = existsSync(tdir)
    ? readdirSync(tdir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(tdir, f), 'utf8')))
    : [];
  let sourceMeta = {};
  const metaPath = join(LIB, 'source-metadata.json');
  if (existsSync(metaPath)) sourceMeta = JSON.parse(readFileSync(metaPath, 'utf8'));
  cache = {
    interventions,
    interventionById: Object.fromEntries(interventions.map((i) => [i.id, i])),
    templates,
    templateById: Object.fromEntries(templates.map((t) => [t.id, t])),
    sourceMeta,
  };
  return cache;
}
