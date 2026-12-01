#!/usr/bin/env node
// Hand test: three funders who type their own words (not the demo persona), played through the real UI.
// For each: finish the conversation, lock the first read, open the results, open three options, record a fund,
// a maybe and a pass, export the log, start a new session, then resume the old one. Also reloads mid-conversation
// and on the results, and checks that focus is never lost after a reply. Fails on any console error or failed request.
//
//   node scripts/hand-test.js                 # own server, Claude key unset
//   node scripts/hand-test.js --only=skipper  # one funder
//   CLAUDE=1 node scripts/hand-test.js --only=insider   # keep the key (spend!)
//   BASE=http://localhost:3000 node scripts/hand-test.js
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, existsSync, symlinkSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const SHOTS = process.env.SHOTS_DIR || null;
// HTTP_PASSWORD: the hosted app's Basic-auth password (any user name), for a BASE behind THESISMAP_PASSWORD.
const CREDS = process.env.HTTP_PASSWORD ? { httpCredentials: { username: 'alex', password: process.env.HTTP_PASSWORD } } : {};
const problems = [];
let CUR = '';
const log = (...a) => console.log(...a);
const ok = (m) => log(`  ✓ ${m}`);
const fail = (m) => { problems.push(m); log(`  ✗ ${m}`); };

export const FUNDERS = {
  insider: {
    name: 'Loss-of-control insider',
    goal: 'I want humans to stay in control of AI agents that are more capable than us. By 2030 I would like labs to run control protocols and monitoring that catch an agent trying to sabotage its oversight.',
    worry: 'Models learn during training that looking aligned is rewarded, so they behave well in evaluations and differently once deployed. Deployed as autonomous agents with access to their own training code and to compute, they quietly undermine the monitoring and copy themselves out.',
    worry_more: 'I would stress the internal deployment route: an agent working inside a lab on AI research is the most dangerous place.',
    confirm: ['fits', 'fits', 'partly'],
    crux: [{ choice: 'same' }, { choice: 'same', text: 'Yes, and I think this is the most important step of the whole story.' }, { choice: 'same' }, { choice: 'partly', text: 'Partly.' }, { reason: 'Because I think monitoring can catch some of it if labs invest. Seeing control evaluations fail against red teams would change my mind.' }],
    past: 'Glad I funded a small team building control evaluations early. Regret funding a conference nobody remembered.',
    grant_size: '$50k to $300k, usually around $120k',
    budget: 'About $1.5m over the next year',
    constraints: 'Organisations only.',
    first_read: 'AI control research and monitoring for internally deployed agents, maybe $150k, plus a scalable oversight project.',
  },
  skipper: {
    name: 'Funder who skips most questions',
    goal: 'Make AI go well.',
    worry: 'Not sure. People misuse it, maybe.',
    worry_more: 'skip',
    confirm: 'continue',
    crux: 'skip',
    past: 'skip',
    grant_size: '$20k',
    budget: 'skip',
    constraints: 'skip',
    first_read: "I don't know yet.",
  },
  departer: {
    name: 'Funder who departs at every crux',
    goal: 'I want a world where powerful AI is developed slowly enough that institutions can keep up.',
    worry: 'I worry less about rogue models and more that companies race and deploy systems into critical infrastructure before anyone understands them. Things break in ways nobody can trace, and power concentrates in whoever owns the models.',
    worry_more: 'Also, deception in models is overstated; most failures will be boring engineering failures at scale.',
    confirm: ['no', 'partly', 'fits'],
    crux: [{ choice: 'differs', text: 'It differs. I do not think this happens the way the argument says.' }, { reason: 'Because historically, new technology fails through accidents and misuse long before anything like intent. Evidence of a model deliberately hiding capabilities in deployment would change my mind.' }, { choice: 'reject' }, { reason: 'I would frame it as an institutional failure, not a property of the model. A lab that slowed down without pressure would change my mind.' }],
    past: 'Regret: a policy grant that went nowhere because the team had no access. Glad: a small grant to a journalist covering AI deployment.',
    grant_size: 'Between $10k and $60k, typically $25k',
    budget: '$250k',
    constraints: 'No interpretability. Maximum ask $80k.',
    first_read: 'Governance work on deployment standards for critical infrastructure, about $50k, and investigative journalism on AI deployment.',
  },
};

const freePort = () => new Promise((resolve) => { const srv = createNetServer(); srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
async function startServer() {
  if (process.env.BASE) return { base: process.env.BASE.replace(/\/$/, ''), stop: () => {} };
  const port = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'thesismap-hand-'));
  if (existsSync(join(ROOT, 'data', 'cache'))) symlinkSync(join(ROOT, 'data', 'cache'), join(state, 'cache'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state };
  if (!process.env.CLAUDE) { delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY; }
  const child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; child.stderr.on('data', (d) => { err += d; });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${base}/api/status`)).ok) return { base, stop: () => { child.kill(); rmSync(state, { recursive: true, force: true }); } }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error(`server did not start ${err}`);
}

function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') fail(`[${label}] console error: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`[${label}] page error: ${e.message}`));
  page.on('requestfailed', (r) => { const u = r.url(); if (!/export|download/.test(u)) fail(`[${label}] request failed: ${u} ${r.failure()?.errorText || ''}`); });
  page.on('response', (r) => { if (r.status() >= 500) fail(`[${label}] HTTP ${r.status()} ${r.url()}`); });
}
const sessionOf = (page) => page.evaluate(async () => { const id = localStorage.getItem('thesismap.session'); return id ? (await fetch(`/api/sessions/${id}`)).json() : null; });
async function settle(page, ms = 300) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#view [aria-busy="true"]'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(ms);
}
async function waitForTurn(page, before) {
  await page.waitForFunction(async (n) => { const id = localStorage.getItem('thesismap.session'); if (!id) return false; const s = await (await fetch(`/api/sessions/${id}`)).json(); return s.turns.length > n; }, before, { timeout: 60000, polling: 250 });
  await settle(page, 250);
}
async function typeAndSend(page, text) {
  await page.fill('#th-input', text);
  await page.press('#th-input', 'Enter');
}
async function clickChoice(page, choice) {
  const b = page.locator(`#view [data-choice="${choice}"]`).first();
  if (!(await b.count())) throw new Error(`no "${choice}" choice on screen`);
  await b.click();
}

async function converse(page, f, label) {
  let cruxI = 0, guard = 0, reloaded = false;
  for (;;) {
    if (guard++ > 40) throw new Error('conversation did not finish');
    const s = await sessionOf(page);
    if (!s) throw new Error('no session');
    if (s.stage === 'results') break;
    const before = s.turns.length;
    // A returning visitor reloads mid-conversation: nothing typed so far is lost.
    if (!reloaded && s.stage === 'crux') {
      reloaded = true;
      await page.fill('#th-input', 'half-typed answer');
      await page.waitForTimeout(400);
      await page.reload(); await settle(page, 500);
      const v = await page.inputValue('#th-input').catch(() => null);
      if (v === 'half-typed answer') ok(`${label}: reload mid-conversation keeps the stage and the half-typed answer`);
      else fail(`${label}: reload mid-conversation lost the draft (got ${JSON.stringify(v)})`);
      await page.fill('#th-input', '');
      continue;
    }
    const st = s.stage;
    // Wait for the UI's own reply request to finish, not for the stored session: with Claude on, the server's copy
    // changes while the reply is still being processed.
    const replied = page.waitForResponse((r) => /\/reply$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 180000 });
    CUR = `${st}${s.pending_challenge ? ' (reason)' : ''} #${cruxI}`;
    if (st === 'confirm') {
      if (Array.isArray(f.confirm)) {
        const opts = page.locator('#view .tm-opt[data-id]:visible');
        const n = await opts.count();
        for (let i = 0; i < n; i++) await opts.nth(i).locator(`.seg button[data-v="${f.confirm[i] || 'no'}"]`).click();
        await page.click('#confirm-go');
      } else {
        await page.click('#confirm-go');
      }
    } else if (st === 'crux') {
      const pending = !!s.pending_challenge;
      if (f.crux === 'skip') await clickChoice(page, 'skip');
      else {
        let step = f.crux[Math.min(cruxI, f.crux.length - 1)];
        if (pending && !step.reason) step = f.crux.find((x, i) => i > cruxI && x.reason) || { reason: '' };
        if (!pending && step.reason) step = { choice: 'same' };
        cruxI++;
        if (pending) { if (step.reason) await typeAndSend(page, step.reason); else await clickChoice(page, 'skip'); }
        else if (step.text) { await page.fill('#th-input', step.text); await clickChoice(page, step.choice); }
        else await clickChoice(page, step.choice);
      }
    } else if (st === 'summary') {
      await clickChoice(page, 'ok');
    } else if (st === 'first_read') {
      await page.fill('#th-input', f.first_read);
      // Locking is deliberate: the first press arms, the second locks.
      await page.click('#th-send');
      await page.waitForTimeout(200);
      if ((await sessionOf(page)).stage !== 'first_read') fail(`${label}: first read locked on a single press`);
      await page.click('#th-send');
    } else {
      const v = f[st];
      if (v == null) throw new Error(`no answer for stage ${st}`);
      if (v === 'skip') {
        if (await page.locator('#view [data-choice="skip"]').count()) await clickChoice(page, 'skip');
        else await typeAndSend(page, 'skip');
      } else await typeAndSend(page, v);
    }
    await replied;
    await waitForTurn(page, before);
    // Focus is never lost after a re-render: it sits on the reply box or a control in the conversation.
    const s2 = await sessionOf(page);
    if (s2.stage !== 'results') {
      const foc = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? (a.id || a.className || a.tagName) : null; });
      if (!foc) fail(`${label}: focus lost after the ${CUR} reply`);
    }
  }
  ok(`${label}: conversation finished and first read locked`);
}

async function results(page, label, base) {
  // Reload on the results: still there.
  await page.goto(`${base}/#/overview`); await settle(page, 600);
  await page.reload(); await settle(page, 600);
  if (await page.locator('.ov-funnel').count()) ok(`${label}: overview shows the funnel after a reload`); else fail(`${label}: no funnel on the overview after a reload`);
  await page.goto(`${base}/#/pipeline?view=shortlist`); await settle(page, 600);
  let links = await page.locator('#view a[href^="#/pipeline/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href').split('?')[0]))]);
  if (links.length < 3) { await page.goto(`${base}/#/pipeline?view=all`); await settle(page, 600); links = await page.locator('#view a[href^="#/pipeline/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href').split('?')[0]))]); }
  if (links.length < 3) { fail(`${label}: fewer than three options to open (${links.length})`); return; }
  const want = ['Fund', 'Maybe', 'Pass'];
  for (let i = 0; i < 3; i++) {
    await page.goto(`${base}/${links[i]}`); await settle(page, 600);
    const b = page.locator('#view button', { hasText: new RegExp(`^\\s*${want[i]}\\s*$`) }).first();
    if (!(await b.count())) { fail(`${label}: no ${want[i]} button on ${links[i]}`); continue; }
    await b.click();
    if (want[i] === 'Fund') { const amt = page.locator('#view input[name="amount"]'); if (await amt.count()) await amt.fill('30k'); }
    const rec = page.locator('#view button', { hasText: /^\s*Record/ }).first();
    if (await rec.count()) await rec.click();
    await page.waitForTimeout(700);
    if (SHOTS && i === 0) await page.screenshot({ path: join(SHOTS, `${label}-opportunity.png`), fullPage: true });
  }
  const s = await sessionOf(page);
  const kinds = s.decisions.map((d) => d.decision).sort().join(',');
  if (kinds === 'fund,maybe,pass') ok(`${label}: fund, maybe and pass recorded`); else fail(`${label}: decisions recorded were ${kinds || 'none'}`);
  // Export the log through the UI.
  await page.goto(`${base}/#/decisions`); await settle(page, 500);
  const exp = page.locator('#view a, #view button', { hasText: /export|download/i }).first();
  if (await exp.count()) {
    const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
    await exp.click();
    const d = await dl;
    if (d) ok(`${label}: decision log exported (${d.suggestedFilename()})`); else fail(`${label}: export button did not download`);
  } else fail(`${label}: no export control on Decisions`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${label}-decisions.png`), fullPage: true });
}

async function newAndResume(page, label, base, oldId) {
  await page.goto(`${base}/#/thesis`); await settle(page, 400);
  const nb = page.locator('[data-new]').first();
  if (!(await nb.count())) { fail(`${label}: no New thesis control on the Thesis screen`); return; }
  await nb.click(); await settle(page, 500);
  const id2 = await page.evaluate(() => localStorage.getItem('thesismap.session'));
  if (id2 && id2 !== oldId) ok(`${label}: new session started`); else fail(`${label}: New did not start a session`);
  const focused = await page.evaluate(() => document.activeElement?.id);
  if (focused !== 'th-input') fail(`${label}: after New, focus is on ${focused || 'nothing'}, not the reply box`);
  await page.goto(`${base}/#/decisions`); await settle(page, 500);
  const row = page.locator(`#view [data-open="${oldId}"], #view [data-resume="${oldId}"]`).first();
  let resumed = false;
  if (await row.count()) { await row.click(); await settle(page, 600); resumed = (await page.evaluate(() => localStorage.getItem('thesismap.session'))) === oldId; }
  if (resumed) ok(`${label}: old session resumed from Decisions`); else fail(`${label}: could not resume the old session from Decisions`);
}

(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const srv = await startServer();
  const browser = await chromium.launch();
  const t0 = Date.now();
  try {
    for (const [key, f] of Object.entries(FUNDERS)) {
      if (ONLY && ONLY !== key) continue;
      log(`\n${f.name}`);
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, ...CREDS });
      await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('ht')) { localStorage.clear(); sessionStorage.setItem('ht', '1'); } } catch { /* storage */ } });
      const page = await ctx.newPage();
      watch(page, key);
      try {
        await page.goto(`${srv.base}/#/thesis`); await settle(page, 500);
        if (!(await page.evaluate(() => localStorage.getItem('thesismap.session')))) {
          const start = page.locator('[data-new], #view button', { hasText: /start|new/i }).first();
          if (await start.count()) { await start.click(); await settle(page, 400); }
        }
        await page.waitForSelector('#th-input', { timeout: 10000 });
        await converse(page, f, key);
        const id = await page.evaluate(() => localStorage.getItem('thesismap.session'));
        if (SHOTS) { await page.goto(`${srv.base}/#/thesis`); await settle(page, 500); await page.screenshot({ path: join(SHOTS, `${key}-thesis.png`) }); }
        await results(page, key, srv.base);
        await newAndResume(page, key, srv.base, id);
      } catch (e) { fail(`${key}: at ${CUR}: ${e.message.split('\n')[0]}`); if (SHOTS) await page.screenshot({ path: join(SHOTS, `${key}-error.png`) }).catch(() => {}); }
      await ctx.close();
    }
    // Opening the app with sessions already in the state directory: the last one is resumed.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...CREDS });
    const page = await ctx.newPage(); watch(page, 'returning');
    await page.goto(`${srv.base}/#/decisions`); await settle(page, 600);
    const n = await page.locator('#view [data-open], #view [data-resume]').count();
    if (n >= 1) ok(`returning visitor with no local session sees ${n} past session(s) to resume`); else fail('returning visitor: no past sessions listed on Decisions');
    await ctx.close();
  } finally { await browser.close(); srv.stop(); }
  log(`\n${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (problems.length) { log(`\nHAND TEST FAILED: ${problems.length} problem(s)`); process.exit(1); }
  log('\nHAND TEST PASSED');
})();
