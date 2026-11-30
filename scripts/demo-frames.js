#!/usr/bin/env node
// Plays the guided demo and saves one screenshot per beat, as the audience sees it.
//
//   node scripts/demo-frames.js                       # 1440x900 and 1280x720, light and dark, to docs/overnight/demo-frames/
//   node scripts/demo-frames.js --sizes=1440x900 --themes=light --out=/tmp/frames
//   node scripts/demo-frames.js --step                # Step mode, driven by the keyboard only (→ / Space)
//   BASE=http://localhost:3000 HTTP_PASSWORD=... node scripts/demo-frames.js
// Fails on any console error, page error, a beat that never shows, or a demo that does not reach "Your turn".
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, existsSync, symlinkSync, rmSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const SIZES = arg('sizes', '1440x900,1280x720').split(',').map((s) => s.split('x').map(Number));
const THEMES = arg('themes', 'light,dark').split(',');
const OUT = arg('out', join(ROOT, 'docs', 'overnight', 'demo-frames'));
const STEP = process.argv.includes('--step');
const SPEED = Number(process.env.DEMO_SPEED || 0.35);
const CREDS = process.env.HTTP_PASSWORD ? { httpCredentials: { username: 'alex', password: process.env.HTTP_PASSWORD } } : {};
const problems = [];
const log = (...a) => console.log(...a);
const fail = (m) => { problems.push(m); log(`  ✗ ${m}`); };

const freePort = () => new Promise((resolve) => { const s = createNetServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
async function startServer() {
  if (process.env.BASE) return { base: process.env.BASE.replace(/\/$/, ''), stop: () => {} };
  const port = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'thesismap-frames-'));
  if (existsSync(join(ROOT, 'data', 'cache'))) symlinkSync(join(ROOT, 'data', 'cache'), join(state, 'cache'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state };
  if (!process.env.CLAUDE) { delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY; }
  const child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/api/status`)).ok) return { base, stop: () => { child.kill(); rmSync(state, { recursive: true, force: true }); } }; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 150)); }
  child.kill(); throw new Error('server did not start');
}

export async function playGuided(page, { label, out = null, step = false, timeout = 240000 } = {}) {
  const t0 = Date.now();
  await page.click('#demo-btn');
  let last = 0, shots = 0;
  const seen = [];
  while (Date.now() - t0 < timeout) {
    const st = await page.evaluate(() => ({ beat: Number(document.documentElement.dataset.tourBeat || 0), lit: !!document.querySelector('.tour.is-lit'), end: !!document.querySelector('.tour.is-end'), active: !!document.querySelector('.tour'), cap: document.querySelector('.tour-cap-t')?.textContent || '' }));
    if (!st.active && last) { fail(`[${label}] the demo ended early after beat ${last}`); break; }
    if (st.beat !== last && (st.lit || st.end)) {
      last = st.beat;
      await page.waitForTimeout(450); // let the scroll and the spotlight settle
      seen.push(`${st.beat}: ${st.cap}`);
      if (out) { await page.screenshot({ path: join(out, `${label}-${String(st.beat).padStart(2, '0')}.png`) }); shots++; }
      if (st.end) break;
      if (step) { await page.waitForTimeout(300); await page.keyboard.press(st.beat % 2 ? 'ArrowRight' : 'Space'); }
    }
    await page.waitForTimeout(120);
  }
  return { seen, seconds: (Date.now() - t0) / 1000, shots, reachedEnd: await page.locator('.tour.is-end').count() > 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) (async () => {
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (f.endsWith('.png')) unlinkSync(join(OUT, f));
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    for (const [w, h] of SIZES) for (const theme of THEMES) {
      const label = `${w}x${h}-${theme}${STEP ? '-step' : ''}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, ...CREDS });
      await ctx.addInitScript(({ sp, step }) => { try { if (!sessionStorage.getItem('df')) { localStorage.clear(); sessionStorage.setItem('df', '1'); } localStorage.setItem('thesismap.demoSpeed', String(sp)); localStorage.setItem('thesismap.demoMode', step ? 'step' : 'auto'); } catch { /* storage */ } }, { sp: SPEED, step: STEP });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') fail(`[${label}] console error: ${m.text()}`); });
      page.on('pageerror', (e) => fail(`[${label}] page error: ${e.message}`));
      await page.goto(`${srv.base}/#/overview`); await page.waitForLoadState('networkidle');
      const r = await playGuided(page, { label, out: OUT, step: STEP });
      log(`${label}: ${r.seen.length} beats in ${r.seconds.toFixed(0)}s${r.reachedEnd ? ', ended on Your turn' : ''}`);
      r.seen.forEach((s) => log(`   ${s}`));
      if (!r.reachedEnd) fail(`[${label}] did not reach "Your turn"`);
      if (r.seen.length < 12) fail(`[${label}] only ${r.seen.length} of 12 beats shown`);
      await ctx.close();
    }
  } finally { await browser.close(); srv.stop(); }
  if (problems.length) { log(`\nDEMO FRAMES FAILED: ${problems.length} problem(s)`); process.exit(1); }
  log(`\nDEMO FRAMES PASSED (${OUT})`);
})();
