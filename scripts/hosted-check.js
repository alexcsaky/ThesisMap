#!/usr/bin/env node
// Hosted conditions: the app as Alex tests it on the preview host.
//   - THESISMAP_PASSWORD set (every request needs HTTP Basic auth),
//   - THESISMAP_STATE_DIR an empty directory (no sessions yet),
//   - every file under data/ with a modification time of zero (as the host gives them; restored afterwards),
//   - first visit with no session, then the demo persona and one funder who types their own words,
//   - then every screen with /api/status and /api/library failing: each screen must degrade, never die.
// Fails on any page error, "Screen failed to load", or an HTTP 500 the check did not cause itself.
//
//   node scripts/hosted-check.js          # Claude off
//   CLAUDE=1 THESISMAP_SPEND_CAP_USD=5 node scripts/hosted-check.js   # Claude on, as on the host (spends a few cents)
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, readdirSync, statSync, utimesSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'hosted-check';
const SHOTS = process.env.SHOTS_DIR || null;
const problems = [];
const log = (...a) => console.log(...a);
const ok = (m) => log(`  ✓ ${m}`);
const fail = (m) => { problems.push(m); log(`  ✗ ${m}`); };

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (!['cache', 'local'].includes(e.name)) walk(p, out); } else out.push(p);
  }
  return out;
}
const freePort = () => new Promise((resolve) => { const s = createNetServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const files = walk(join(ROOT, 'data'));
  const saved = files.map((f) => { const s = statSync(f); return [f, s.atime, s.mtime]; });
  const state = mkdtempSync(join(tmpdir(), 'thesismap-hosted-'));
  let child = null, browser = null;
  const t0 = Date.now();
  try {
    for (const f of files) utimesSync(f, 0, 0);
    log(`\nhosted conditions: password on, empty state, ${files.length} data files at mtime 0, Claude ${process.env.CLAUDE ? 'on' : 'off'}`);
    const port = await freePort();
    const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state, THESISMAP_PASSWORD: PASSWORD };
    if (!process.env.CLAUDE) { delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY; }
    child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; child.stderr.on('data', (d) => { err += d; });
    const base = `http://localhost:${port}`;
    const auth = { authorization: `Basic ${Buffer.from(`alex:${PASSWORD}`).toString('base64')}` };
    let up = false;
    for (let i = 0; i < 80 && !up; i++) { try { const r = await fetch(`${base}/api/status`, { headers: auth }); up = r.status > 0; if (up && r.status !== 200) fail(`/api/status answered ${r.status}`); } catch { await new Promise((r) => setTimeout(r, 150)); } }
    if (!up) throw new Error(`server did not start ${err}`);
    const noAuth = await fetch(`${base}/api/status`);
    if (noAuth.status === 401) ok('requests without the password are refused (401)'); else fail(`request without the password answered ${noAuth.status}`);

    browser = await chromium.launch();
    const creds = { httpCredentials: { username: 'alex', password: PASSWORD } };
    const watch = (page, label, allow500 = false) => {
      page.on('pageerror', (e) => fail(`[${label}] page error: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error' && !(allow500 && /status of 50\d/.test(m.text()))) fail(`[${label}] console error: ${m.text()}`); });
      page.on('response', (r) => { if (r.status() >= 500 && !allow500) fail(`[${label}] HTTP ${r.status()} ${r.url()}`); });
    };
    const dead = (page) => page.evaluate(() => /Screen failed to load|Server unreachable/.test(document.body.innerText));

    // First visit with no sessions, then the demo persona.
    {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...creds });
      await ctx.addInitScript(() => { try { localStorage.setItem('thesismap.demoSpeed', '0.3'); localStorage.setItem('thesismap.demoMode', 'auto'); } catch { /* storage */ } });
      const page = await ctx.newPage(); watch(page, 'first visit');
      await page.goto(`${base}/`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600);
      if (await dead(page)) fail('first visit: the welcome screen failed to load');
      else if (await page.locator('.ov-hero').count()) ok('first visit shows the welcome screen');
      else fail('first visit: no welcome screen');
      const figs = await page.locator('.ov-hf .n').allInnerTexts();
      if (figs[0] && /\d/.test(figs[0])) ok(`welcome shows real figures (${figs.slice(0, 3).join(', ')})`); else fail(`welcome figures missing (${figs.join(', ')})`);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, 'hosted-welcome.png') });
      // The guided demo: every beat must wait for its region (slow replies with Claude on), never run ahead.
      const { playGuided } = await import('./demo-frames.js');
      const g = await playGuided(page, { label: 'hosted', out: SHOTS, timeout: 300000 });
      if (g.reachedEnd && g.seen.length >= 12) ok(`guided demo: ${g.seen.length} beats in ${g.seconds.toFixed(0)}s, ends on "Your turn"`);
      else fail(`guided demo stopped after ${g.seen.length} beats (${g.seen.at(-1) || 'none'})`);
      // Each beat's region was on screen when its caption showed (demo-frames waits for the light, not a timer).
      await page.click('.tour-cap button:has-text("Explore this one")').catch(() => fail('no "Explore this one" at the end'));
      await page.goto(`${base}/#/overview`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500);
      if (await page.locator('.ov-funnel').count()) ok('the demo thesis opens on the Overview with the funnel'); else fail('no funnel after the demo persona');
      if (SHOTS) await page.screenshot({ path: join(SHOTS, 'hosted-overview.png') });
      await ctx.close();
    }

    // One funder who types their own words (scripts/hand-test.js, the insider), through the password.
    {
      log('  hand-typed funder:');
      const r = await new Promise((resolve) => {
        const c = spawn(process.execPath, [join(ROOT, 'scripts', 'hand-test.js'), '--only=insider'], { env: { ...process.env, BASE: base, HTTP_PASSWORD: PASSWORD }, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
        c.on('close', (status) => resolve({ status, out }));
      });
      r.out.split('\n').filter((l) => /^\s+[✓✗]/.test(l)).forEach((l) => log(`  ${l}`));
      if (r.status !== 0) fail('hand-typed funder failed under hosted conditions');
    }

    // Every screen with /api/status and /api/library failing: degrade, never die.
    {
      const sessions = await (await fetch(`${base}/api/sessions`, { headers: auth })).json();
      const sid = sessions.find((s) => s.stage === 'results')?.id;
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...creds });
      await ctx.addInitScript((id) => { try { if (id) localStorage.setItem('thesismap.session', id); } catch { /* storage */ } }, sid);
      await ctx.route(/\/api\/(status|library)$/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"forced by hosted-check"}' }));
      const page = await ctx.newPage(); watch(page, 'status down', true);
      const routes = ['#/overview', '#/thesis', '#/pipeline?view=shortlist', 'OPP', '#/map', '#/portfolio', '#/gaps', '#/decisions', '#/evaluation', '#/data'];
      let opp = null; const died = [];
      for (const r0 of routes) {
        const r = r0 === 'OPP' ? opp : r0;
        if (!r) continue;
        await page.goto(`${base}/${r}`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(500);
        if (r0.startsWith('#/pipeline')) opp = await page.evaluate(() => { const a = document.querySelectorAll('#view a[href^="#/pipeline/"]'); return (a[2] || a[0])?.getAttribute('href') || null; });
        if (await dead(page)) died.push(r);
      }
      if (died.length) fail(`with status and library failing, these screens died: ${died.join(', ')}`);
      else ok('with /api/status and /api/library failing, all 10 screens still render');
      if (SHOTS) await page.screenshot({ path: join(SHOTS, 'hosted-data-status-down.png') });
      await ctx.close();
    }
  } catch (e) {
    fail(`run aborted: ${e.message.split('\n')[0]}`);
  } finally {
    if (browser) await browser.close();
    if (child) child.kill();
    for (const [f, a, m] of saved) { try { utimesSync(f, a, m); } catch { /* file gone */ } }
    rmSync(state, { recursive: true, force: true });
  }
  log(`\n${((Date.now() - t0) / 1000).toFixed(0)}s; data file times restored`);
  if (problems.length) { log(`\nHOSTED CHECK FAILED: ${problems.length} problem(s)`); process.exit(1); }
  log('\nHOSTED CHECK PASSED');
})();
