// Loads config/ranking.json fresh on each call, so gate/fit tuning takes effect without a restart.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './cache.js';

export function rankingConfig() {
  return JSON.parse(readFileSync(join(ROOT, 'config', 'ranking.json'), 'utf8'));
}
export function sourcesConfig() {
  return JSON.parse(readFileSync(join(ROOT, 'config', 'sources.json'), 'utf8'));
}
