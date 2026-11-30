// Hosted conditions, as Alex tests the preview: HTTP Basic auth on, an empty state directory, every file under
// data/ with modification time 0, a first visit with no sessions, then the demo persona and one hand-typed funder.
// Then a fault pass: each API call in turn answers 500, and the page must degrade (a message), never die
// (no uncaught error, the map still drawn where it can be).
//
//   node scripts/hosted-check.js            Claude off
//   CLAUDE=1 THESISMAP_SPEND_CAP_USD=1 node scripts/hosted-check.js   Claude on (uses THESISMAP_ANTHROPIC_API_KEY)
//
// Starts its own server on port 3011. Restores every file's modification time afterwards.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3011, BASE = `http://localhost:${PORT}`, PASSWORD = `hosted-${Math.random().toString(36).slice(2, 10)}`;
const problems = [];
const log = (...a) => console.log(...a);

// every file under data/ to mtime 0, remembering the old times
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(path.join(ROOT, 'data'));
const times = new Map(files.map((f) => { const s = fs.statSync(f); return [f, [s.atime, s.mtime]]; }));
const restore = () => { for (const [f, [a, m]] of times) { try { fs.utimesSync(f, a, m); } catch { /* gone */ } } };
process.on('SIGINT', () => { restore(); process.exit(130); });
for (const f of files) fs.utimesSync(f, 0, 0);

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-hosted-'));
const env = { ...process.env, PORT: String(PORT), THESISMAP_PASSWORD: PASSWORD, THESISMAP_STATE_DIR: state };
if (!process.env.CLAUDE) { delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY; }
const srv = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
srv.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

function watch(page, label, { allowHttp = false } = {}) {
  page.on('pageerror', (e) => problems.push(`[${label}] uncaught: ${e.message}`));
  if (!allowHttp) {
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${label}] console: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/what-if')) problems.push(`[${label}] HTTP ${r.status()} ${r.url()}`); });
  }
}
const ready = (page) => page.waitForSelector('body[data-ready="true"]', { timeout: 30000 });

try {
  await new Promise((res, rej) => { srv.stdout.on('data', (d) => /ThesisMap on/.test(String(d)) && res()); srv.on('exit', (c) => rej(new Error(`server exited ${c}`))); setTimeout(() => rej(new Error('server did not start')), 20000); });
  const st = await fetch(`${BASE}/api/status`);
  if (st.status !== 401) problems.push(`without a password /api/status answered ${st.status}, not 401`);
  const status = await (await fetch(`${BASE}/api/status`, { headers: { authorization: `Basic ${Buffer.from(`alex:${PASSWORD}`).toString('base64')}` } })).json();
  log(`server: ${status.data?.count} open asks, Claude ${status.llm?.enabled ? 'on' : 'off'}`);
  if (!status.data?.count) problems.push('no opportunities loaded under mtime 0');

  const browser = await chromium.launch();
  const auth = { httpCredentials: { username: 'alex', password: PASSWORD } };

  // first visit: nothing stored, nothing in the state directory
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...auth });
  const page = await ctx.newPage();
  watch(page, 'first visit');
  await page.goto(BASE);
  await ready(page);
  if ((await page.getAttribute('body', 'data-stage')) !== 'goal') problems.push('first visit does not open on the first question');
  await page.click('#btn-log');
  await page.waitForSelector('#railpanel[data-open="true"]');
  await page.keyboard.press('Escape');
  log('first visit: ok');

  // the demo persona through the UI
  const t0 = Date.now();
  await page.click('#btn-demo');
  await page.waitForSelector('body[data-demo="done"]', { timeout: 300000 });
  await page.waitForSelector('.node.option', { timeout: 60000 });
  log(`persona: results in ${Math.round((Date.now() - t0) / 1000)} s, ${await page.locator('.node.option').count()} options on the map`);
  const sid = await page.evaluate(() => window.__thesismap.session.id);
  await ctx.close();

  // one hand-typed funder (scripts/hand-test.js, funder 1) against the same hosted server
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'hand-test.js')], { env: { ...process.env, BASE, THESISMAP_PASSWORD: PASSWORD, ONLY: '1' }, encoding: 'utf8', timeout: 600000 });
  if (r.status !== 0) problems.push(`hand-typed funder failed:\n${(r.stdout + r.stderr).split('\n').slice(-10).join('\n')}`);
  else log('hand-typed funder: ok');

  // fault pass: one API call at a time answers 500
  const FAULTS = [
    ['status', /\/api\/status$/, null],
    ['library', /\/api\/library$/, null],
    ['live map', /\/live-map$/, null],
    ['results', /\/results$/, sid],
    ['session', /\/api\/sessions\/[^/]+$/, sid],
  ];
  for (const [name, re, at] of FAULTS) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...auth });
    const p = await c.newPage();
    watch(p, `fault: ${name}`, { allowHttp: true });
    await p.route(re, (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"injected failure"}' }) : route.continue()));
    await p.goto(at ? `${BASE}/?session=${at}` : BASE);
    await p.waitForTimeout(3500);
    const shown = await p.evaluate(() => ({
      ready: document.body.dataset.ready === 'true',
      text: [document.querySelector('#booting:not([hidden])')?.textContent, ...[...document.querySelectorAll('.toast')].map((t) => t.textContent)].filter(Boolean).join(' | '),
      nodes: document.querySelectorAll('#nodes .node').length,
      dock: !document.querySelector('#dock')?.hidden,
    }));
    log(`fault ${name}: ready=${shown.ready} nodes=${shown.nodes} dock=${shown.dock} message="${shown.text}"`);
    if (!shown.ready && !shown.text) problems.push(`fault ${name}: the page neither loads nor says what went wrong`);
    await c.close();
  }
  await browser.close();
} catch (e) {
  problems.push(`script: ${e.message.split('\n')[0]}`);
} finally {
  srv.kill();
  restore();
  fs.rmSync(state, { recursive: true, force: true });
}
if (problems.length) { console.error(`FAIL (${problems.length})\n${problems.join('\n')}`); process.exit(1); }
log('PASS: hosted conditions');
