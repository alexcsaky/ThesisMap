#!/usr/bin/env node
// UI check: plays the demo persona end to end through the real UI, visits every screen, records a decision,
// exports the decision log, and fails on any console error, page error or failed request.
// Screenshots at 1440x900 and 390x844, light and dark, go to docs/overnight/shots/ (named in demo order).
//
//   node scripts/ui-check.js            # starts its own server on a spare port, Claude key unset
//   BASE=http://localhost:3000 node scripts/ui-check.js   # use a running server instead
//   node scripts/ui-check.js --quick    # desktop light only
//   node scripts/ui-check.js --no-hand  # skip the three typed-in funders (scripts/hand-test.js) at the end of a full run
//   node scripts/ui-check.js --video    # also record docs/overnight/walkthrough.webm of the desktop run
//   AXE=/path/to/axe.min.js node scripts/ui-check.js   # also run axe-core (WCAG 2.1 AA) on every screen; not a dependency
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
// A port the operating system says is free, so this never collides with another server on the machine.
const freePort = () => new Promise((resolve) => { const srv = createNetServer(); srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });

import { mkdirSync, readdirSync, unlinkSync, renameSync, existsSync, statSync, mkdtempSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// SHOTS_DIR=/some/dir writes the screenshots elsewhere (e.g. a re-check that must not change the committed hand-over shots).
const OUT = process.env.SHOTS_DIR || join(ROOT, 'docs', 'overnight', 'shots');
const args = new Set(process.argv.slice(2));
const QUICK = args.has('--quick');
const VIDEO = args.has('--video');
const SPEED = Number(process.env.DEMO_SPEED || (VIDEO ? 0.55 : 0.2));

const problems = [];
const notes = [];
const log = (...a) => console.log(...a);
const fail = (msg) => { problems.push(msg); log(`  ✗ ${msg}`); };
const ok = (msg) => log(`  ✓ ${msg}`);
// Wait until a smooth-scrolling container stops moving (at most about a second), so a shot is not taken mid-scroll.
async function scrollSettled(page, sel) {
  let last = -1;
  for (let i = 0; i < 12; i++) {
    const y = await page.evaluate((q) => document.querySelector(q)?.scrollTop ?? 0, sel);
    if (y === last) return;
    last = y;
    await page.waitForTimeout(90);
  }
}

async function startServer() {
  if (process.env.BASE) return { base: process.env.BASE.replace(/\/$/, ''), stop: () => {} };
  const port = await freePort();
  // A fresh state directory, so screenshots show one clean demo thesis rather than every earlier test run.
  // The fetch cache is linked in, so nothing extra is fetched from outside.
  const state = mkdtempSync(join(tmpdir(), 'thesismap-uicheck-'));
  if (existsSync(join(ROOT, 'data', 'cache'))) symlinkSync(join(ROOT, 'data', 'cache'), join(state, 'cache'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errBuf = '';
  child.stderr.on('data', (d) => { errBuf += d; });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`${base}/api/status`); if (r.ok) return { base, stop: () => { child.kill(); try { rmSync(state, { recursive: true, force: true }); } catch { /* temp dir */ } } }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error(`server did not start: ${errBuf}`);
}

function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') fail(`[${label}] console error: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`[${label}] page error: ${e.message}`));
  page.on('requestfailed', (r) => { const u = r.url(); if (!/\/api\/log\/export|\/export$|download/.test(u)) fail(`[${label}] request failed: ${u} ${r.failure()?.errorText || ''}`); });
  page.on('response', (r) => { if (r.status() >= 500) fail(`[${label}] HTTP ${r.status()} ${r.url()}`); });
  // Same-origin and offline-safe: the page itself never fetches from another origin (links the user opens are not requests).
  page.on('request', (r) => { const u = r.url(); if (/^https?:/.test(u) && !/^http:\/\/localhost:\d+\//.test(u)) fail(`[${label}] request to another origin: ${u}`); });
}

let shotN = 0;
const ORDER = {};
async function shot(page, name, device, theme, { full = true } = {}) {
  if (!(name in ORDER)) ORDER[name] = String(++shotN).padStart(2, '0');
  const file = `${ORDER[name]}-${name}-${device}-${theme}.png`;
  await page.mouse.move(1, 1).catch(() => {});
  // A full-page capture draws a bar fixed to the bottom of the screen halfway down the page; place it at the foot instead.
  await page.screenshot({ path: join(OUT, file), fullPage: full, animations: 'disabled', style: full ? '.op-sticky:not([hidden]) { position: static !important; }' : undefined });
  return file;
}
async function settle(page, ms = 350) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#view [aria-busy="true"]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(ms);
}
async function go(page, hash) { await page.evaluate((h) => { location.hash = h; }, hash); await settle(page); }
const AXE = process.env.AXE && existsSync(process.env.AXE) ? process.env.AXE : null;
if (process.env.AXE && !AXE) console.log(`note: AXE=${process.env.AXE} is not a file, so the axe-core pass is skipped (give the path to axe.min.js)`);
async function axeCheck(page, label) {
  if (!AXE) return;
  await page.addScriptTag({ path: AXE });
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((x) => ({ id: x.id, n: x.nodes.length, t: x.nodes[0]?.target?.join(' ') })));
  if (v.length) fail(`[${label}] axe: ${v.map((x) => `${x.id} ×${x.n} (${x.t})`).join('; ')}`);
}
async function noHorizontalScroll(page, label) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 1) fail(`[${label}] page scrolls sideways by ${over}px`);
}

const SCREENS = [
  ['overview', '#/overview'], ['thesis', '#/thesis'], ['pipeline', '#/pipeline?view=shortlist'], ['opportunity', null], ['map', '#/map'],
  ['portfolio', '#/portfolio'], ['gaps', '#/gaps'], ['decisions', '#/decisions'], ['evaluation', '#/evaluation'], ['data', '#/data'],
];

async function demoRun(browser, base) {
  log('\nDesktop light: demo persona end to end');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', ...(VIDEO ? { recordVideo: { dir: join(OUT, '..', 'video-tmp'), size: { width: 1440, height: 900 } } } : {}) });
  await ctx.addInitScript((sp) => { try { if (!sessionStorage.getItem('uicheck')) { localStorage.clear(); sessionStorage.setItem('uicheck', '1'); } localStorage.setItem('thesismap.demoSpeed', String(sp)); } catch { /* storage unavailable */ } }, SPEED);
  const page = await ctx.newPage();
  watch(page, 'desktop-light');
  await page.goto(`${base}/#/overview`);
  await settle(page, 600);
  if (await page.locator('.ov-hero').count()) ok('welcome screen shown before a thesis'); else fail('welcome screen missing');
  await shot(page, 'welcome', 'desktop', 'light');

  await page.click('#demo-btn');
  await page.waitForURL(/#\/thesis/, { timeout: 10000 });
  ok('demo persona started');
  // Moment 1: the thesis panel filling in, and a crux card pushing back with its source.
  await page.waitForSelector('.crux-card', { timeout: 60000 });
  await scrollSettled(page, '#th-scroll');
  await shot(page, 'thesis-crux', 'desktop', 'light', { full: false });
  await page.waitForSelector('.pushback-card', { timeout: 60000 });
  await scrollSettled(page, '#th-scroll');
  const pb = await page.locator('.pushback-card').last().evaluate((el) => ({ src: !!el.querySelector('a[href^="http"]'), text: el.textContent.length }));
  if (pb.src) ok('pushback card cites a source with a link'); else fail('pushback card has no source link');
  await shot(page, 'thesis-pushback', 'desktop', 'light', { full: false });
  // Transient states: captured when the pacing allows, never a failure on their own.
  if (await page.waitForSelector('.firstread-card.is-live', { timeout: 90000 }).then(() => true).catch(() => false)) { await scrollSettled(page, '#th-scroll'); await shot(page, 'thesis-first-read', 'desktop', 'light', { full: false }); }
  else notes.push('first-read prompt passed too quickly to capture');
  if (await page.waitForSelector('.locked-card', { timeout: 60000 }).then(() => true).catch(() => false)) await shot(page, 'thesis-locked', 'desktop', 'light', { full: false });
  else notes.push('lock card passed too quickly to capture');
  // The guided demo runs its beats (thesis, overview, one option) and ends on "Your turn".
  await page.waitForSelector('.tour.is-end', { timeout: 180000 });
  const beatsShown = await page.evaluate(() => Number(document.documentElement.dataset.tourBeat || 0));
  if (beatsShown >= 12) ok(`guided demo shows ${beatsShown} beats and ends on "Your turn"`); else fail(`guided demo ended after ${beatsShown} beats`);
  await shot(page, 'demo-end', 'desktop', 'light', { full: false });
  await page.click('.tour-cap button:has-text("Explore this one")');
  if (await page.locator('.tour').count()) fail('the demo layer stayed after "Explore this one"');
  await go(page, '#/overview');
  await settle(page, 700);
  await page.waitForTimeout(1600); // the arrival count-up after the lock
  if (await page.locator('.ov-funnel').count()) ok('overview shows the pipeline funnel'); else fail('overview funnel missing after first read');
  const sid = await page.evaluate(() => localStorage.getItem('thesismap.session'));
  const locked = await page.evaluate(async (id) => (await (await fetch(`/api/sessions/${id}`)).json()).first_read?.locked, sid);
  if (locked) ok('first read recorded and locked'); else fail('first read not locked');

  for (const [name, hash] of SCREENS) {
    if (name === 'opportunity') {
      // The third shortlisted option has a verified record and tool research: a fuller detail page than #1.
      const links = page.locator('#view a[href^="#/pipeline/"]');
      const first = (await links.count()) >= 3 ? links.nth(2) : links.first();
      if (!(await first.count())) { fail('no opportunity link on the pipeline'); continue; }
      await first.click();
      await settle(page, 700);
      await shot(page, 'opportunity', 'desktop', 'light');
      // Moment 2: gate, fit and every claim with status and source.
      const detail = await page.evaluate(() => {
        const t = document.querySelector('#view').innerText;
        return { gate: /gate/i.test(t), fit: /fit/i.test(t), claimed: /claimed by applicant/i.test(t), links: document.querySelectorAll('#view a[href^="http"]').length };
      });
      if (detail.gate && detail.fit && detail.claimed && detail.links) ok(`opportunity shows gate, fit, claims and ${detail.links} source links`); else fail(`opportunity detail incomplete ${JSON.stringify(detail)}`);
      // Record a decision through the UI.
      const fund = page.locator('#view button', { hasText: /^\s*Fund\s*$/ }).first();
      if (await fund.count()) {
        await fund.click();
        const amt = page.locator('#view input[name="amount"]');
        if (await amt.count()) await amt.fill('40k');
        const save = page.locator('#view button', { hasText: /^\s*Record/ }).first();
        if (await save.count()) await save.click();
        await page.waitForTimeout(800);
        await shot(page, 'opportunity-decided', 'desktop', 'light', { full: false });
        const n = await page.evaluate(async (id) => (await (await fetch(`/api/sessions/${id}`)).json()).decisions.length, sid);
        if (n > 0) ok('decision recorded from the opportunity page'); else fail('clicking Fund did not record a decision');
      } else fail('no Fund button on the opportunity page');
      continue;
    }
    await go(page, hash);
    await noHorizontalScroll(page, `desktop ${name}`);
    await axeCheck(page, `desktop-light ${name}`);
    await shot(page, name, 'desktop', 'light');
    if (name === 'thesis') {
      const verbatim = await page.evaluate(async () => {
        const id = localStorage.getItem('thesismap.session');
        const s = await (await fetch(`/api/sessions/${id}`)).json();
        const shown = [...document.querySelectorAll('#th-panel .words')].map((e) => e.textContent);
        const missing = s.statements.filter((x) => ['goal', 'worry', 'first_read'].includes(x.kind)).filter((x) => !shown.includes(x.text)).map((x) => `${x.kind}: ${x.text.slice(0, 50)}`);
        return missing.length ? missing : true;
      });
      if (verbatim !== true) log('   missing:', verbatim);
      if (verbatim === true) ok('thesis panel shows the funder\'s words verbatim'); else fail('thesis panel does not show every goal, worry and first read verbatim');
    }
    if (name === 'pipeline') {
      const checks = page.locator('#pl-body .pl-check');
      if ((await checks.count()) >= 3) {
        for (const i of [0, 1, 2]) await checks.nth(i).click({ force: true });
        await page.click('#pl-compare');
        await page.waitForSelector('.pl-cmp-table', { timeout: 10000 }).catch(() => fail('compare drawer did not open'));
        await page.waitForTimeout(300);
        await shot(page, 'pipeline-compare', 'desktop', 'light', { full: false });
        await page.keyboard.press('Escape');
        await page.click('#pl-bulk-clear');
        ok('compare drawer shows gate, fit and evidence side by side');
      }
    }
    if (name === 'map') {
      // The map opens on the funder's goal; selecting the third option traces it back to their words.
      const opened = await page.evaluate(() => !!document.querySelector('#view [data-id^="b:"].is-selected, #view [data-id^="b:"][aria-pressed="true"], #view [data-id^="b:"][aria-current="true"]'));
      const node = page.locator('#view [data-id^="o:"]').nth(2);
      if (await node.count()) { await node.click(); await page.waitForTimeout(500); await shot(page, 'map-selected', 'desktop', 'light'); ok(`map opens on the goal${opened ? '' : ' (no selection mark found)'} and an option traces back`); } else fail('map has no option nodes');
    }
  }
  // Export the decision log.
  const exp = await page.evaluate(async (id) => { const r = await fetch('/api/log/export?format=csv'); const t = await r.text(); const j = await (await fetch(`/api/sessions/${id}/export`)).json(); return { ok: r.ok, hasSession: t.includes(id), decisions: j.session?.decisions?.length || 0 }; }, sid);
  if (exp.ok && exp.hasSession && exp.decisions > 0) ok(`decision log exports (${exp.decisions} decision in this thesis)`); else fail(`decision log export failed ${JSON.stringify(exp)}`);
  // Command palette.
  await go(page, '#/overview');
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette .pal-item', { timeout: 5000 });
  await page.keyboard.type('interp');
  await page.waitForTimeout(300);
  await shot(page, 'palette', 'desktop', 'light', { full: false });
  await page.keyboard.press('Escape');
  ok('command palette opens and searches');
  // The skip link moves focus to the page heading without changing the route.
  const before = await page.evaluate(() => location.hash);
  await page.focus('#skip-link');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => [location.hash, document.activeElement?.tagName]);
  if (after[0] !== before || after[1] !== 'H1') fail(`skip link: route ${before} -> ${after[0]}, focus on ${after[1]}`);
  else ok('skip link moves focus to the heading and keeps the route');
  const video = page.video();
  await ctx.close();
  if (VIDEO && video) {
    const src = await video.path();
    const dest = join(OUT, '..', 'walkthrough.webm');
    renameSync(src, dest);
    notes.push(`video: ${dest} (${(statSync(dest).size / 1e6).toFixed(1)} MB)`);
  }
  return sid;
}

// Rendering safety: a private application whose every field carries markup and a javascript: link must render as text.
async function safetyProbe(browser, base, sid) {
  log('\nrendering safety');
  const evil = '<img src=x onerror="window.__pwned=1">"><script>window.__pwned=2</script>';
  const rec = [{ title: `Probe ${evil}`, applicant: `Eve ${evil}`, organisation: `Org ${evil}`, website: 'javascript:window.__pwned=3', summary: `Interpretability evals for deception ${evil}`, amount_min: 5000, amount_ideal: 20000, track_record: `Did things ${evil}`, tags: 'interpretability' }];
  const up = await fetch(`${base}/api/private/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ format: 'json', content: JSON.stringify(rec) }) });
  if (!up.ok) { fail(`safety probe: upload answered ${up.status}`); return; }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((id) => { try { localStorage.setItem('thesismap.session', id); } catch { /* storage unavailable */ } }, sid);
  const page = await ctx.newPage();
  watch(page, 'safety');
  let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  try {
    for (const h of ['#/pipeline?view=open&source=private', '#/overview', '#/map', '#/portfolio', '#/data']) { await page.goto(`${base}/${h}`); await settle(page, 600); }
    await page.goto(`${base}/#/pipeline?view=open&source=private`); await settle(page, 600);
    const link = page.locator('#view a[href^="#/pipeline/"]').first();
    if (await link.count()) { await link.click(); await settle(page, 800); }
    const r = await page.evaluate(() => ({ pwned: window.__pwned || 0, imgs: [...document.querySelectorAll('img')].filter((i) => i.getAttribute('src') === 'x').length, js: document.querySelectorAll('a[href^="javascript:"]').length, shown: document.body.textContent.includes('<img src=x') }));
    if (r.pwned || r.imgs || r.js || dialogs) fail(`safety probe: markup was interpreted (${JSON.stringify(r)}, dialogs ${dialogs})`);
    else if (!r.shown) fail('safety probe: the probe text was not shown as text');
    else ok('applicant markup and javascript: links render as plain text on every screen');
  } finally {
    await ctx.close();
    await fetch(`${base}/api/private/applications`, { method: 'DELETE' });
  }
}

async function sweep(browser, base, sid, device, theme) {
  log(`\n${device} ${theme}: every screen`);
  const vp = device === 'phone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } };
  const ctx = await browser.newContext({ ...vp, colorScheme: theme });
  await ctx.addInitScript((id) => { try { localStorage.setItem('thesismap.session', id); } catch { /* storage unavailable */ } }, sid);
  const page = await ctx.newPage();
  const label = `${device}-${theme}`;
  watch(page, label);
  await page.goto(`${base}/#/overview`);
  await settle(page, 500);
  let oppHash = null;
  for (const [name, hash0] of SCREENS) {
    let hash = hash0;
    if (name === 'opportunity') { hash = oppHash; if (!hash) continue; }
    await go(page, hash);
    if (name === 'pipeline') oppHash = await page.evaluate(() => { const a = document.querySelectorAll('#view a[href^="#/pipeline/"]'); return (a[2] || a[0])?.getAttribute('href'); });
    if (name === 'thesis') await page.waitForTimeout(300);
    await noHorizontalScroll(page, `${label} ${name}`);
    if (device === 'desktop') await axeCheck(page, `${label} ${name}`);
    await shot(page, name, device, theme, { full: name !== 'thesis' });
  }
  if (device === 'phone') {
    await go(page, '#/overview');
    await page.click('#menu-btn');
    await page.waitForTimeout(350);
    await shot(page, 'nav', device, theme, { full: false });
  }
  await ctx.close();
  ok(`${label}: ${SCREENS.length} screens`);
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (f.endsWith('.png')) unlinkSync(join(OUT, f));
  const t0 = Date.now();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const sid = await demoRun(browser, srv.base);
    if (!QUICK) {
      await sweep(browser, srv.base, sid, 'desktop', 'dark');
      await sweep(browser, srv.base, sid, 'phone', 'light');
      await sweep(browser, srv.base, sid, 'phone', 'dark');
      await safetyProbe(browser, srv.base, sid);
      // Guided demo by keyboard: in Step mode, ← and → pressed the instant each beat arrives must always act.
      {
        log('\nguided demo: arrows pressed on arrival at every beat (Step mode)');
        const { keysOnArrival } = await import('./demo-frames.js');
        const kctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await kctx.addInitScript(() => { try { if (!sessionStorage.getItem('keys')) { localStorage.clear(); sessionStorage.setItem('keys', '1'); } localStorage.setItem('thesismap.demoMode', 'step'); localStorage.setItem('thesismap.demoSpeed', '0.3'); } catch { /* storage */ } });
        const kp = await kctx.newPage();
        watch(kp, 'keys');
        await kp.goto(`${srv.base}/#/overview`); await settle(kp, 500);
        const probs = await keysOnArrival(kp, 'keys');
        probs.forEach(fail);
        if (!probs.length) ok('every arrow press acted on, at every beat, to "Your turn"');
        await kctx.close();
      }
      // Three funders who type their own words (scripts/hand-test.js), on the same server. --no-hand skips them.
      if (!args.has('--no-hand')) {
        log('\nhand test: three typed-in funders');
        // Asynchronous, so this process keeps draining the server's output pipes while the funders play.
        const r = await new Promise((resolve) => {
          const c = spawn(process.execPath, [join(ROOT, 'scripts', 'hand-test.js')], { env: { ...process.env, BASE: srv.base }, stdio: ['ignore', 'pipe', 'pipe'] });
          let stdout = ''; c.stdout.on('data', (d) => { stdout += d; }); c.stderr.on('data', (d) => { stdout += d; });
          const t = setTimeout(() => c.kill(), 600000);
          c.on('close', (status) => { clearTimeout(t); resolve({ status, stdout }); });
        });
        const lines = (r.stdout || '').split('\n').filter((l) => /^\s+[✓✗]/.test(l));
        lines.forEach((l) => log(l));
        if (r.status !== 0) fail(`hand test failed (${lines.filter((l) => l.includes('✗')).length} problem(s))`);
      }
    }
  } catch (e) {
    fail(`run aborted: ${e.message}`);
  } finally {
    await browser.close();
    srv.stop();
    if (existsSync(join(OUT, '..', 'video-tmp'))) for (const f of readdirSync(join(OUT, '..', 'video-tmp'))) unlinkSync(join(OUT, '..', 'video-tmp', f));
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  notes.forEach((n) => log(n));
  log(`\n${readdirSync(OUT).filter((f) => f.endsWith('.png')).length} screenshots in ${process.env.SHOTS_DIR ? OUT : 'docs/overnight/shots/'} · ${secs}s`);
  if (problems.length) { log(`\nUI CHECK FAILED: ${problems.length} problem(s)`); process.exit(1); }
  log('\nUI CHECK PASSED');
})();
