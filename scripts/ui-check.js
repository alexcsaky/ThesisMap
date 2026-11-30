#!/usr/bin/env node
// End-to-end UI check: plays the demo funder through the real API, visits every view in four
// contexts (desktop/phone x light/dark), screenshots them to docs/overnight/shots/ and fails on any
// console error, page error, failed request, timeout, phone overflow or missing export.
//
//   node scripts/ui-check.js                     own server on :3123 (UI_CHECK_PORT), Claude keys removed
//   node scripts/ui-check.js --only desktop-light   one context, for quick cycles
//   node scripts/ui-check.js --url http://localhost:3000   use a running server instead
//   node scripts/ui-check.js --slow --video docs/overnight/walkthrough.webm   real pacing, recorded
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// Playwright is not a project dependency: require() resolves it from NODE_PATH or a global install.
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.error('ui-check needs Playwright with Chromium available (not installed by this project).'); process.exit(2); }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'docs', 'overnight', 'shots');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const SLOW = args.includes('--slow');
const VIDEO = opt('--video') && resolve(opt('--video'));
const PORT = Number(process.env.UI_CHECK_PORT || 3123);
let BASE = (opt('--url') || `http://localhost:${PORT}`).replace(/\/$/, '');
const DEMO_TIMEOUT = SLOW ? 120_000 : 45_000;
const PLACEHOLDER = 'This section is being written';

const ALL_CTX = [
  { name: 'desktop-light', viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
  { name: 'desktop-dark', viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
  { name: 'phone-light', viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true },
  { name: 'laptop-light', viewport: { width: 1024, height: 768 }, colorScheme: 'light' },
];
const CTX = opt('--only') ? ALL_CTX.filter((c) => c.name === opt('--only')) : ALL_CTX;
if (!CTX.length) { console.error(`--only must be one of ${ALL_CTX.map((c) => c.name).join(', ')}`); process.exit(2); }
const ROWS = [['01', 'mandate'], ['02', 'precommit'], ['03', 'pipeline'], ['03b', 'pipeline-map'], ['04', 'paper'], ['04c', 'compare'], ['05', 'allocation'],
  ['05b', 'allocation-scenario'], ['06', 'unfilled'], ['07', 'minutes'], ['07', 'export'], ['08', 'record'], ['09', 'custody'], ['10', 'pack']];
const table = new Map(ROWS.map(([, v]) => [v, {}])); // view -> { ctx: { status, reasons[] } }
const mark = (ctx, view, status, reason) => {
  const c = (table.get(view)[ctx] ||= { status: 'ok', reasons: [] });
  if (status === 'FAIL') { c.status = 'FAIL'; if (reason) c.reasons.push(reason); }
  else if (c.status !== 'FAIL') c.status = status;
};

let server = null; let browser = null; let serverLog = '';
async function cleanup() {
  try { await browser?.close(); } catch { /* already closed */ }
  if (server && server.exitCode === null) server.kill('SIGTERM');
}
process.on('exit', () => { if (server && server.exitCode === null) server.kill('SIGKILL'); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { console.error(`\n${sig}: stopping`); await cleanup(); process.exit(130); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function statusOk() { try { return (await fetch(`${BASE}/api/status`)).ok; } catch { return false; } }

async function startServer() {
  if (await statusOk()) throw new Error(`port ${PORT} is already serving ThesisMap; stop it, set UI_CHECK_PORT, or pass --url`);
  const env = { ...process.env, PORT: String(PORT) };
  for (const k of ['THESISMAP_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY', 'THESISMAP_PASSWORD']) delete env[k];
  server = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`server exited (${server.exitCode}):\n${serverLog}`);
    if (await statusOk()) return;
    await sleep(200);
  }
  throw new Error(`server did not answer /api/status within 20 s:\n${serverLog}`);
}

const firstLine = (e) => String(e?.message || e).split('\n')[0].slice(0, 160);
const isResults409 = (url, status) => status === 409 && /\/api\/sessions\/[^/]+\/results(\?|$)/.test(new URL(url).pathname);

// Opens a page with error capture attributed to whichever view is current, and an in-flight counter for idle waits.
async function openPage(ctx, ctxName) {
  const page = await ctx.newPage();
  const cur = { view: 'mandate' }; let inflight = 0;
  const fail = (why) => mark(ctxName, cur.view, 'FAIL', why);
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url || '';
    if (/status of 409/.test(m.text()) && loc && isResults409(loc, 409)) return;
    fail(`console: ${m.text().slice(0, 140)}`);
  });
  page.on('pageerror', (e) => fail(`pageerror: ${firstLine(e)}`));
  page.on('request', () => { inflight++; });
  page.on('requestfinished', () => { inflight--; });
  page.on('requestfailed', (r) => { inflight--; fail(`request failed: ${r.method()} ${r.url().replace(BASE, '')} ${r.failure()?.errorText || ''}`); });
  page.on('response', (r) => {
    if (r.status() < 400 || !r.url().startsWith(BASE) || isResults409(r.url(), r.status())) return;
    fail(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`);
  });
  page.idle = async () => { // network idle (300 ms quiet, 10 s cap), then no busy skeleton in #view (8 s cap)
    const t0 = Date.now(); let quiet = 0;
    while (Date.now() - t0 < 10_000 && quiet < 300) { await sleep(50); quiet = inflight > 0 ? 0 : quiet + 50; }
    if (quiet < 300) fail('network not idle after 10 s');
    await page.waitForFunction(() => !document.querySelector('#view .skeleton[aria-busy]'), null, { timeout: 8000, polling: 100 })
      .catch(() => fail('still showing a loading skeleton after 8 s'));
    await page.evaluate(() => document.fonts?.ready);
  };
  return { page, cur };
}

async function shoot(page, ctxName, n, view) {
  const base = join(SHOTS, `${n}-${view}-${ctxName}`);
  await page.screenshot({ path: `${base}.png` });
  if (ctxName === 'desktop-light') await page.screenshot({ path: `${base}-full.png`, fullPage: true });
}

async function checkOverflow(page, ctxName, view) {
  if (!ctxName.startsWith('phone') && !ctxName.startsWith('laptop')) return;
  // Compare against the configured viewport: with mobile emulation the layout viewport (innerWidth) grows to fit
  // overflowing content, so it cannot be the yardstick.
  const r = await page.evaluate((W) => {
    // Also catch content clipped by an overflow:hidden ancestor: any visible element past the right edge,
    // except inside containers that scroll sideways on purpose (.table-wrap, .map-box, .tabs).
    let worst = null; let right = W + 1;
    for (const el of document.querySelectorAll('body *')) {
      if (getComputedStyle(el).position === 'fixed') continue;
      if (el.closest('.table-wrap, .map-box, .tabs, .rail-body, .sr')) continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const rr = b.right;
      if (rr >= right) { right = rr; worst = el; }
    }
    if (!worst && document.documentElement.scrollWidth <= W + 1) return null;
    const sel = worst ? worst.tagName.toLowerCase() + (worst.id ? `#${worst.id}` : '') + [...worst.classList].map((c) => `.${c}`).join('') : '?';
    return `scrollWidth ${document.documentElement.scrollWidth} > ${W}; widest ${sel} (right ${Math.round(right)})`;
  }, page.viewportSize().width);
  if (r) mark(ctxName, view, 'FAIL', `horizontal overflow: ${r}`);
}

// Visits one view; returns true when it is a placeholder (so dependent steps are skipped).
async function visit(page, cur, ctxName, n, view, hash) {
  cur.view = view;
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.idle();
  const placeholder = await page.locator('#view').innerText().then((t) => t.includes(PLACEHOLDER));
  mark(ctxName, view, placeholder ? 'PLACEHOLDER' : 'ok');
  await shoot(page, ctxName, n, view);
  await checkOverflow(page, ctxName, view);
  if (ctxName.startsWith('desktop') && await page.locator('#rail-toggle').isVisible()) mark(ctxName, view, 'FAIL', 'phone menu toggle visible on desktop');
  return placeholder;
}

// Clicks an optional control (map tab, scenario picker) and screenshots the result as its own row.
async function optionalClick(page, cur, ctxName, n, view, selector, parentPlaceholder) {
  cur.view = view;
  if (parentPlaceholder) return mark(ctxName, view, 'PLACEHOLDER');
  const el = page.locator(selector).first();
  if (!(await el.count())) return mark(ctxName, view, 'absent');
  await el.click();
  await page.idle();
  mark(ctxName, view, 'ok');
  await shoot(page, ctxName, n, view);
  await checkOverflow(page, ctxName, view);
  if (ctxName.startsWith('desktop') && await page.locator('#rail-toggle').isVisible()) mark(ctxName, view, 'FAIL', 'phone menu toggle visible on desktop');
}

async function runViews(page, cur, ctxName, first, sessionId) {
  const step = async (view, fn) => { try { await fn(); } catch (e) { mark(ctxName, view, 'FAIL', firstLine(e)); } };
  let ph = {};
  await step('precommit', async () => { await visit(page, cur, ctxName, '02', 'precommit', '#/precommit'); });
  await step('pipeline', async () => { ph.pipeline = await visit(page, cur, ctxName, '03', 'pipeline', '#/pipeline'); });
  await step('pipeline-map', () => optionalClick(page, cur, ctxName, '03b', 'pipeline-map', '[data-tab="map"]', ph.pipeline));
  await step('paper', async () => {
    // The demo script's paper: the best-evidenced opportunity (most verified records, no small-ask waiver).
    const id = await page.evaluate(() => {
      const v = (o) => ['prior_grants', 'platform_funding', 'endorsements'].flatMap((k) => o.signals?.[k] || []).filter((x) => x.status === 'verified' && x.kind !== 'origin').length;
      const waived = (g) => g.checks.some((c) => c.id === 'track' && c.result === 'pass' && !(g.verified_signals || []).length);
      const list = window.thesismap.state.results?.shortlist || [];
      return ([...list].filter((x) => x.gate.passed && !waived(x.gate)).sort((a, b) => v(b.opportunity) - v(a.opportunity))[0] || list[0])?.id;
    });
    if (!id) throw new Error('no shortlist item to open');
    ph.paper = await visit(page, cur, ctxName, '04', 'paper', `#/paper/${encodeURIComponent(id)}`);
    if (!first || ph.paper) return;
    for (const s of ['#dec-amount', '#dec-note', '[data-decide="fund"]']) if (!(await page.locator(s).count())) throw new Error(`decision form: ${s} missing`);
    await page.fill('#dec-amount', '18k');
    await page.fill('#dec-note', 'Verified record and two named endorsements; fits the interpretability step.');
    await page.click('[data-decide="fund"]');
    if (await page.locator('#dec-confirm').count()) await page.click('#dec-confirm'); // above the small-ask waiver ceiling
    await page.waitForFunction(() => window.thesismap.state.session.decisions.length >= 1, null, { timeout: 10_000 });
    await page.idle();
    await page.waitForTimeout(3400); // let the confirmation toast clear
    await shoot(page, ctxName, '04b', 'paper-decision');
    // The one-page summary must stay on one A4 page (print.css, body.print-brief); saved beside the screenshots.
    await page.evaluate(() => document.body.classList.add('print-brief'));
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ path: join(SHOTS, '04d-paper-one-page.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
    await page.emulateMedia({ media: null });
    await page.evaluate(() => document.body.classList.remove('print-brief'));
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    if (pages !== 1) throw new Error(`one-page summary prints on ${pages} pages`);
  });
  await step('compare', async () => {
    const ids = await page.evaluate(() => window.thesismap.state.results.shortlist.slice(0, 3).map((x) => encodeURIComponent(x.id)).join(','));
    await visit(page, cur, ctxName, '04c', 'compare', `#/compare/${ids}`);
  });
  await step('allocation', async () => { ph.allocation = await visit(page, cur, ctxName, '05', 'allocation', '#/allocation'); });
  await step('allocation-scenario', () => optionalClick(page, cur, ctxName, '05b', 'allocation-scenario', '.scen-picker button', ph.allocation));
  await step('unfilled', async () => { await visit(page, cur, ctxName, '06', 'unfilled', '#/unfilled'); });
  await step('minutes', async () => { ph.minutes = await visit(page, cur, ctxName, '07', 'minutes', '#/minutes'); });
  if (first) await step('export', async () => {
    cur.view = 'export';
    if (ph.minutes) return mark(ctxName, 'export', 'PLACEHOLDER');
    const href = await page.locator('a[data-export="session-json"]').first().getAttribute('href', { timeout: 2000 }).catch(() => null);
    if (!href) throw new Error('missing export link a[data-export="session-json"]');
    const res = await page.request.get(new URL(href, page.url()).href);
    if (res.status() !== 200) throw new Error(`export HTTP ${res.status()}`);
    const j = await res.json();
    if (j.session?.id !== sessionId) throw new Error('export is for a different session');
    if (ph.paper) return mark(ctxName, 'export', 'PLACEHOLDER'); // link and JSON fine, but no decision could be recorded yet
    if (!(j.session.decisions?.length >= 1)) throw new Error(`export has ${j.session.decisions?.length ?? 'no'} decisions`);
    mark(ctxName, 'export', 'ok');
  });
  await step('record', async () => { await visit(page, cur, ctxName, '08', 'record', '#/record'); });
  await step('custody', async () => { await visit(page, cur, ctxName, '09', 'custody', '#/custody'); });
  await step('pack', async () => { await visit(page, cur, ctxName, '10', 'pack', '#/pack'); });
}

const ctxOptions = (c, extra = {}) => ({ viewport: c.viewport, colorScheme: c.colorScheme, deviceScaleFactor: 1, isMobile: !!c.isMobile, hasTouch: !!c.hasTouch, ...extra });

async function firstContext(c, videoDir) {
  const ctx = await browser.newContext(ctxOptions(c, videoDir ? { recordVideo: { dir: videoDir, size: c.viewport } } : {}));
  if (!SLOW) await ctx.addInitScript(() => { window.__THESISMAP_FAST = 1; });
  const { page, cur } = await openPage(ctx, c.name);
  let sessionId = null;
  try {
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => window.thesismap?.state?.session, null, { timeout: 15_000 });
    await page.idle();
    if (c.isMobile) await page.evaluate(() => document.querySelector('#btn-demo').click()); // the rail is collapsed on phones
    else await page.click('#btn-demo');
    await page.waitForFunction(() => window.thesismap.state.session?.stage === 'results' && window.thesismap.state.results, null, { timeout: DEMO_TIMEOUT, polling: 250 })
      .catch((e) => { throw new Error(`demo did not reach results in ${DEMO_TIMEOUT / 1000} s (${firstLine(e)})`); });
    sessionId = await page.evaluate(() => window.thesismap.state.session.id);
    await visit(page, cur, c.name, '01', 'mandate', '#/mandate');
    // The signed mandate must print as the document (at A4 width the narrow-screen pane switch once hid it).
    const vp = page.viewportSize();
    await page.setViewportSize({ width: 680, height: vp.height }); // the printable width of an A4 page
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => Math.round(document.querySelector('.mandate-doc')?.getBoundingClientRect().height || 0));
    await page.emulateMedia({ media: null });
    await page.setViewportSize(vp);
    if (printed < 400) throw new Error(`the mandate prints almost empty (${printed}px tall)`);
  } catch (e) { mark(c.name, 'mandate', 'FAIL', firstLine(e)); }
  if (sessionId) await runViews(page, cur, c.name, true, sessionId);
  await ctx.close();
  if (videoDir) { await page.video().saveAs(VIDEO); rmSync(videoDir, { recursive: true, force: true }); }
  return sessionId;
}

async function reuseContext(c, sessionId) {
  const ctx = await browser.newContext(ctxOptions(c));
  await ctx.addInitScript((id) => { try { localStorage.setItem('thesismap.session', id); } catch { /* ignore */ } }, sessionId);
  const { page, cur } = await openPage(ctx, c.name);
  try {
    await page.goto(`${BASE}/#/mandate`);
    await page.waitForFunction((id) => window.thesismap?.state?.session?.id === id && window.thesismap.state.results, sessionId, { timeout: 20_000, polling: 100 });
    await visit(page, cur, c.name, '01', 'mandate', '#/mandate');
    await runViews(page, cur, c.name, false, sessionId);
  } catch (e) { mark(c.name, cur.view, 'FAIL', firstLine(e)); }
  await ctx.close();
}

function report(t0, sessionId, fatal) {
  const names = CTX.map((c) => c.name);
  const w0 = 24; const w = 15;
  const lines = [`${'view'.padEnd(w0)}${names.map((n) => n.padEnd(w)).join('')}`];
  const reasons = []; let ok = !fatal;
  for (const [n, v] of ROWS) {
    const cells = names.map((c) => {
      const x = table.get(v)[c];
      if (!x) { if (v !== 'export' || c === names[0]) ok = false; return (v === 'export' && c !== names[0] ? '' : 'not run').padEnd(w); }
      if (x.status === 'FAIL') { ok = false; x.reasons.forEach((r) => reasons.push(`  ${n} ${v} [${c}]: ${r}`)); }
      return x.status.padEnd(w);
    });
    lines.push(`${`${n} ${v}`.padEnd(w0)}${cells.join('')}`);
  }
  console.log(`\n${lines.join('\n')}`);
  if (reasons.length) console.log(`\nFailures:\n${[...new Set(reasons)].join('\n')}`);
  if (fatal) console.log(`\nFatal: ${fatal}`);
  console.log(`\n${ok ? 'PASS' : 'FAIL'} · ${((Date.now() - t0) / 1000).toFixed(1)} s · session ${sessionId || '—'} · ${BASE}${VIDEO ? ` · video ${VIDEO}` : ''}`);
  console.log(`Screenshots: ${SHOTS}`);
  return ok;
}

async function main() {
  const t0 = Date.now(); let sessionId = null; let fatal = null;
  try {
    mkdirSync(SHOTS, { recursive: true });
    for (const f of readdirSync(SHOTS)) if (f.endsWith('.png') && CTX.some((c) => f.includes(`-${c.name}`))) unlinkSync(join(SHOTS, f));
    if (!opt('--url')) await startServer();
    else if (!(await statusOk())) throw new Error(`no ThesisMap at ${BASE}`);
    browser = await chromium.launch();
    const videoDir = VIDEO ? mkdtempSync(join(tmpdir(), 'ui-check-video-')) : null;
    if (VIDEO) mkdirSync(dirname(VIDEO), { recursive: true });
    sessionId = await firstContext(CTX[0], videoDir);
    if (!sessionId) throw new Error('no session from the demo run; later contexts skipped');
    await Promise.all(CTX.slice(1).map((c) => reuseContext(c, sessionId)));
  } catch (e) { fatal = firstLine(e); }
  await cleanup();
  const ok = report(t0, sessionId, fatal);
  if (!ok && serverLog.includes('Error')) console.log(`\nServer log (tail):\n${serverLog.split('\n').slice(-15).join('\n')}`);
  process.exit(ok ? 0 : 1);
}

main();
