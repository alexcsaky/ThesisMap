#!/usr/bin/env node
// Records the demo as a video: the demo funder through the real API at real pace, then each screen in demo
// order with time to read it (the committee paper, a scenario, the board pack). Starts its own server with the
// Claude keys removed (spend zero) unless --url is given.
//
//   node scripts/walkthrough.js                              writes docs/overnight/walkthrough.webm
//   node scripts/walkthrough.js --out /tmp/walk.webm --url http://localhost:3000
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.error('walkthrough needs Playwright with Chromium available (not installed by this project).'); process.exit(2); }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const OUT = resolve(opt('--out') || join(ROOT, 'docs', 'overnight', 'walkthrough.webm'));
const PORT = Number(process.env.WALKTHROUGH_PORT || 3124);
const BASE = (opt('--url') || `http://localhost:${PORT}`).replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server = null;
async function up() { try { return (await fetch(`${BASE}/api/status`)).ok; } catch { return false; } }
async function startServer() {
  const env = { ...process.env, PORT: String(PORT) };
  for (const k of ['THESISMAP_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY', 'THESISMAP_PASSWORD']) delete env[k];
  server = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { if (await up()) return; await sleep(200); }
  throw new Error('server did not start');
}
const stop = () => { if (server && server.exitCode === null) server.kill(); };
process.on('SIGINT', () => { stop(); process.exit(130); });

async function main() {
  if (!opt('--url')) await startServer();
  const dir = mkdtempSync(join(tmpdir(), 'walk-'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', recordVideo: { dir, size: { width: 1440, height: 900 } } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch { /* none */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const go = async (hash, dwell = 3500) => { await page.evaluate((h) => { location.hash = h; }, hash); await sleep(dwell); };
  const scrollBy = async (y, dwell = 2200) => { await page.mouse.wheel(0, y); await sleep(dwell); };

  await page.goto(`${BASE}/`);
  await sleep(3000);
  await page.click('#btn-demo');
  await page.waitForFunction(() => window.thesismap?.state?.session?.stage === 'results' && window.thesismap.state.results, null, { timeout: 180_000 });
  await sleep(3000);
  await go('#/precommit', 4000);
  await go('#/pipeline', 3500);
  await scrollBy(500, 2500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('[data-tab="map"]');
  await sleep(3500);
  // Minute the demo decision on the best-evidenced opportunity: most verified records, no waived checks.
  const id = await page.evaluate(() => {
    const v = (o) => ['prior_grants', 'platform_funding', 'endorsements'].flatMap((k) => o.signals?.[k] || []).filter((x) => x.status === 'verified' && x.kind !== 'origin').length;
    const waived = (g) => g.checks.some((c) => c.id === 'track' && c.result === 'pass' && !(g.verified_signals || []).length);
    const list = window.thesismap.state.results.shortlist;
    return ([...list].filter((x) => x.gate.passed && !waived(x.gate)).sort((a, b) => v(b.opportunity) - v(a.opportunity))[0] || list[0]).id;
  });
  await go(`#/paper/${encodeURIComponent(id)}`, 4000);
  for (let i = 0; i < 5; i++) await scrollBy(650, 2000);
  await page.fill('#dec-amount', '18k');
  await page.fill('#dec-note', 'Verified record and two named endorsements; fits the interpretability step.');
  await sleep(800);
  await page.click('[data-decide="fund"]');
  await sleep(2500);
  // What "One-page summary (A4)" prints: the same paper in print layout, shown for a few seconds (a print dialog
  // cannot be recorded).
  await page.evaluate(() => {
    document.body.classList.add('print-brief');
    const st = document.createElement('style'); st.id = 'walk-sheet'; // an A4 sheet on a grey desk, for the video only
    st.textContent = 'html{background:#6b6b6b!important} body{width:794px;min-height:1123px;margin:24px auto!important;padding:40px 48px!important;background:#fff!important;box-shadow:0 4px 30px rgba(0,0,0,.4);box-sizing:border-box}';
    document.head.append(st); window.scrollTo(0, 0);
  });
  await page.emulateMedia({ media: 'print' });
  await sleep(4000);
  await scrollBy(500, 3000);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => { document.body.classList.remove('print-brief'); document.getElementById('walk-sheet')?.remove(); });
  await go('#/allocation', 3000);
  await page.click('.scen-picker button');
  await sleep(4500);
  await scrollBy(600, 2500);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (await page.locator('[data-cap="0"]').count()) { await page.click('[data-cap="0"]'); await sleep(3500); await page.click('[data-cap="1"]'); await sleep(800); }
  const cmp = await page.evaluate(() => window.thesismap.state.results.shortlist.slice(0, 3).map((x) => encodeURIComponent(x.id)).join(','));
  await go(`#/compare/${cmp}`, 4000);
  await go('#/unfilled', 3500);
  await go('#/minutes', 3500);
  await go('#/record', 3000);
  await go('#/custody', 3000);
  await go('#/pack', 3500);
  await scrollBy(900, 2000);
  const video = page.video();
  await ctx.close();
  await browser.close();
  stop();
  const src = video ? await video.path() : join(dir, readdirSync(dir)[0]);
  renameSync(src, OUT);
  rmSync(dir, { recursive: true, force: true });
  if (errors.length) { console.error('Errors during the walkthrough:\n' + errors.join('\n')); process.exit(1); }
  console.log(`Walkthrough saved: ${OUT}`);
}
main().catch((e) => { stop(); console.error(e); process.exit(1); });
