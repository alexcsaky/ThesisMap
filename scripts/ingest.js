// Ingest open funding opportunities from Manifund and grantmaking.ai into one record shape.
// Output: data/opportunities.json (committed: public data, summaries and links only).
// Usage: node scripts/ingest.js        (uses cache younger than 12h)
//        THESISMAP_OFFLINE=1 node scripts/ingest.js   (cache only)
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../src/cache.js';
import { sourcesConfig } from '../src/config.js';
import { ingestManifund } from '../src/ingest/manifund.js';
import { ingestGrantmaking } from '../src/ingest/grantmaking.js';
import { normTitle } from '../src/records.js';

const cfg = sourcesConfig();
const started = Date.now();
let manifund = [], gm = [];
if (cfg.manifund.enabled) manifund = await ingestManifund(cfg.manifund);
if (cfg.grantmaking_ai.enabled) gm = await ingestGrantmaking(cfg.grantmaking_ai);

// Merge duplicates: a grantmaking.ai record linking to a Manifund project, or with the same normalised title.
const byUrl = new Map(manifund.map((m) => [m.source_url, m]));
const byTitle = new Map(manifund.map((m) => [normTitle(m.title), m]));
const merged = [];
const absorbed = new Set();
for (const g of gm) {
  const twin = (g.links?.manifund && byUrl.get(g.links.manifund)) || byTitle.get(normTitle(g.title));
  if (twin) {
    absorbed.add(twin.id);
    g.also_listed = [{ source: 'Manifund', url: twin.source_url }];
    g.signals.platform_funding.push(...twin.signals.platform_funding);
    g.platform_tags = [...new Set([...(g.platform_tags || []), ...(twin.platform_tags || [])])];
  }
  merged.push(g);
}
for (const m of manifund) if (!absorbed.has(m.id)) merged.push(m);

const out = {
  generated_at: new Date().toISOString(),
  sources: {
    manifund: { count: manifund.length, api: cfg.manifund.api, docs: 'https://manifund.org/docs' },
    grantmaking_ai: { count: gm.length, api: cfg.grantmaking_ai.api, docs: 'https://app.grantmaking.ai/resources/api' },
  },
  merged_duplicates: absorbed.size,
  opportunities: merged,
};
await writeFile(join(ROOT, 'data', 'opportunities.json'), JSON.stringify(out, null, 1));
console.log(`Wrote ${merged.length} opportunities (${manifund.length} Manifund, ${gm.length} grantmaking.ai, ${absorbed.size} merged) in ${Math.round((Date.now() - started) / 1000)}s`);
