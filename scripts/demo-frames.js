#!/usr/bin/env node
// Plays the guided demo and saves one screenshot per beat, as the audience sees it.
//
//   node scripts/demo-frames.js                       # 1440x900 and 1280x720, light and dark, to docs/overnight/demo-frames/
//   node scripts/demo-frames.js --sizes=1440x900 --themes=light --out=/tmp/frames
//   node scripts/demo-frames.js --step                # Step mode, driven by the keyboard only (→ / Space)
//   node scripts/demo-frames.js --keys                # Step mode: ← and → pressed the instant each beat arrives
//   SLOW_MS=4000 node scripts/demo-frames.js          # every reply held 4 s, as with a slow Claude: beats must wait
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

// What each beat names: these must be inside the viewport and not covered (by the caption, the top bar or the bar).
const MUST = {
  goal: ['#th-scroll .turn.funder .bubble'],
  words: ['#th-panel [data-sec="change"] h3', '#th-panel [data-sec="change"] .words'],
  models: ['.confirm-card .tm-opt'],
  crux: ['.crux-card:not(.is-past) a[href^="http"]'],
  pushback: ['.pushback-card .pb-label', '.pushback-card a[href^="http"]'],
  lock: ['.locked-card .lk-title'],
  funnel: ['.ov-funnel .kpi .label'],
  compare: ['.ov-cmp h2'],
  gate: ['#op-det-gate summary', '#op-det-gate .gate-list > li'],
  fit: ['.op-blk-fit'],
  claims: ['#op-det-claims summary', '#op-det-claims .badge'],
};
/** Geometry of the lit beat: the caption never overlaps the hole, the hole never takes in the top bar or the control
 *  bar, and what the beat names is on screen and uncovered. Returns a list of problems (empty when right). */
export async function beatGeometry(page) {
  return page.evaluate((MUST) => {
    const out = [];
    const R = (el) => el?.getBoundingClientRect();
    const hit = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const hole = R(document.querySelector('.tour-hole')), cap = R(document.querySelector('.tour-cap')), bar = R(document.querySelector('.tour-bar')), top = R(document.querySelector('.topbar'));
    const id = document.documentElement.dataset.tourId;
    if (hit(cap, hole)) out.push(`caption overlaps the lit region (${id})`);
    if (top && top.height && hit(top, hole)) out.push(`the lit region takes in the top bar (${id})`);
    if (hit(bar, hole)) out.push(`the lit region runs under the control bar (${id})`);
    for (const sel of MUST[id] || []) {
      const el = [...document.querySelectorAll(sel)].filter((x) => x.getClientRects().length).at(sel.includes('turn.funder') ? -1 : 0);
      if (!el) { out.push(`${id}: ${sel} not on the page`); continue; }
      const r = el.getBoundingClientRect();
      const cx = Math.min(Math.max(r.left + 6, 0), innerWidth - 1), cy = Math.min(Math.max(r.top + Math.min(r.height / 2, 10), 0), innerHeight - 1);
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) { out.push(`${id}: ${sel} is off screen`); continue; }
      const at = document.elementFromPoint(cx, cy);
      if (!at || !(el.contains(at) || at.contains(el))) out.push(`${id}: ${sel} is covered by ${at ? at.className || at.tagName : 'nothing'}`);
      if (hole && !(cx >= hole.left && cx <= hole.right && cy >= hole.top && cy <= hole.bottom)) out.push(`${id}: ${sel} is outside the lit region`);
    }
    return out;
  }, MUST);
}

export async function playGuided(page, { label, out = null, step = false, timeout = 240000 } = {}) {
  const t0 = Date.now();
  // Step mode is driven by the keyboard only: Enter on the demo button, then → and Space.
  if (step) { await page.focus('#demo-btn'); await page.keyboard.press('Enter'); } else await page.click('#demo-btn');
  let last = 0, shots = 0;
  const seen = [];
  while (Date.now() - t0 < timeout) {
    const st = await page.evaluate(() => ({ beat: Number(document.documentElement.dataset.tourBeat || 0), lit: !!document.querySelector('.tour.is-lit'), end: !!document.querySelector('.tour.is-end'), active: !!document.querySelector('.tour'), cap: document.querySelector('.tour-cap-t')?.textContent || '' }));
    if (!st.active && last) { fail(`[${label}] the demo ended early after beat ${last}`); break; }
    if (st.beat !== last && (st.lit || st.end)) {
      last = st.beat;
      // Let the scroll and the spotlight settle: the hole has the same box twice in a row.
      let prev = '';
      for (let i = 0; i < 30; i++) { await page.waitForTimeout(120); const box = await page.evaluate(() => { const r = document.querySelector('.tour-hole')?.getBoundingClientRect(); const c = document.querySelector('.tour-cap')?.getBoundingClientRect(); return r ? [r.top, r.left, r.width, r.height, c?.top, c?.left].map(Math.round).join() : ''; }); if (box === prev) break; prev = box; }
      seen.push(`${st.beat}: ${st.cap}`);
      if (st.lit) for (const g of await beatGeometry(page)) fail(`[${label}] beat ${st.beat}: ${g}`);
      if (out) { await page.screenshot({ path: join(out, `${label}-${String(st.beat).padStart(2, '0')}.png`) }); shots++; }
      if (st.end) break;
      if (step) { await page.waitForTimeout(300); await page.keyboard.press(st.beat % 2 ? 'ArrowRight' : 'Space'); }
    }
    await page.waitForTimeout(120);
  }
  return { seen, seconds: (Date.now() - t0) / 1000, shots, reachedEnd: await page.locator('.tour.is-end').count() > 0 };
}

/** Keyboard on arrival: in Step mode, the instant each beat appears press ← (must show the previous beat), then →
 *  (back to it), then → twice at once (each press acts: it moves a beat, or the waiting mark answers it). Returns problems. */
export async function keysOnArrival(page, label) {
  const out = [];
  const beatNo = () => page.evaluate(() => Number(document.documentElement.dataset.tourBeat || 0));
  const waitBeat = (n, ms = 2500) => page.waitForFunction((k) => Number(document.documentElement.dataset.tourBeat) === k, n, { timeout: ms }).then(() => true).catch(() => false);
  await page.focus('#demo-btn'); await page.keyboard.press('Enter');
  let n = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const ok = await page.waitForFunction((k) => Number(document.documentElement.dataset.tourBeat || 0) > k, n, { timeout: 120000 }).then(() => true).catch(() => false);
    if (!ok) { out.push(`[${label}] no beat after ${n} (at ${await page.evaluate(() => `${location.hash} · ${document.querySelector('.tour-cap-t')?.textContent} · lit ${!!document.querySelector('.tour.is-lit')}`)})`); break; }
    n = await beatNo();
    if (await page.locator('.tour.is-end').count()) break;
    if (n >= 2) {
      await page.keyboard.press('ArrowLeft');
      if (!(await waitBeat(n - 1))) out.push(`[${label}] ← pressed on arrival at beat ${n} was not acted on`);
      await page.keyboard.press('ArrowRight');
      if (!(await waitBeat(n))) out.push(`[${label}] → back to beat ${n} was not acted on`);
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const answered = await page.evaluate(() => { const w = document.querySelector('.tour-wait'); return !!w && (!w.hidden || w.classList.contains('nudge')); });
    const now = await beatNo();
    // Two presses may move two beats when no reply sits between them (beats on one page); never more.
    if (now > n + 2) out.push(`[${label}] two → at beat ${n} moved ${now - n} beats`);
    else if (now === n && !answered) out.push(`[${label}] a second → at beat ${n} was swallowed (no waiting mark)`);
  }
  if (!(await page.locator('.tour.is-end').count())) out.push(`[${label}] did not reach Your turn (last beat ${n})`);
  return out;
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
      await ctx.addInitScript(({ sp, step }) => { try { if (!sessionStorage.getItem('df')) { localStorage.clear(); sessionStorage.setItem('df', '1'); } localStorage.setItem('thesismap.demoSpeed', String(sp)); localStorage.setItem('thesismap.demoMode', step ? 'step' : 'auto'); } catch { /* storage */ } }, { sp: SPEED, step: STEP || process.argv.includes('--keys') });
      // SLOW_MS: hold every conversation reply that long, as a slow Claude would; the beats must wait, not run ahead.
      if (process.env.SLOW_MS) await ctx.route(/\/reply$/, async (route) => { await new Promise((r) => setTimeout(r, Number(process.env.SLOW_MS))); await route.continue(); });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') fail(`[${label}] console error: ${m.text()}`); });
      page.on('pageerror', (e) => fail(`[${label}] page error: ${e.message}`));
      await page.goto(`${srv.base}/#/overview`); await page.waitForLoadState('networkidle');
      if (process.argv.includes('--keys')) {
        const probs = await keysOnArrival(page, label);
        probs.forEach(fail);
        log(`${label}: arrows on arrival at every beat: ${probs.length ? `${probs.length} problem(s)` : 'every press acted on'}`);
        await ctx.close();
        continue;
      }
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
