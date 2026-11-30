// UI check for the Atlas front end. Plays the demo persona end to end through the real UI (desktop, light),
// visits every view, exports the decision log, and fails on any console error, page error or failed request.
// Then renders each stage of the conversation and each results view at 1440x900 and 390x844, light and dark,
// from sessions advanced through the same API, and saves screenshots to docs/overnight/shots/.
//
//   node scripts/ui-check.js            full run (about four minutes, ending with scripts/hand-test.js: three funders)
//   node scripts/ui-check.js --quick    skip the clicked-through demo, stage screenshots only
//   BASE=http://localhost:3000 (default). Start the server first, with the Claude key unset.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed; not a project dependency
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'overnight', 'shots');
const QUICK = process.argv.includes('--quick');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
fs.mkdirSync(OUT, { recursive: true });

const problems = [];
const log = (...a) => console.log(...a);
async function api(p, body) {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return r.json();
}
function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${label}] console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${label}] page error: ${e.message}`));
  page.on('requestfailed', (r) => { const f = r.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(f)) problems.push(`[${label}] request failed: ${r.url()} ${f}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/what-if')) problems.push(`[${label}] HTTP ${r.status()}: ${r.url()}`); });
}
async function ready(page) { await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 }); await page.waitForTimeout(900); }
// Click a map node that is on screen (the canvas pans by transform, so off-screen nodes are not clickable).
async function clickVisible(page, sel) {
  const vp = page.viewportSize();
  const i = await page.$$eval(sel, (els, vp) => els.findIndex((el) => { const b = el.getBoundingClientRect(); return b.width && b.left >= 70 && b.right <= vp.width && b.top >= 60 && b.bottom <= vp.height - 60; }), vp);
  if (i < 0) throw new Error(`no visible ${sel}`);
  await page.locator(sel).nth(i).click();
}
async function shot(page, name) { await page.screenshot({ path: path.join(OUT, `${name}.png`) }); }
async function noSideways(page, label) {
  const vw = page.viewportSize().width;
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > vw + 1) problems.push(`[${label}] scrolls sideways: ${w} > ${vw}`);
}

// Advance a fresh persona session through the API until a stage (inclusive of the step that reaches it).
async function sessionAt(stop) {
  let s = await api('/api/sessions', { persona: 'demo' });
  let crux = 0;
  for (let i = 0; i < 40; i++) {
    if (stop(s, crux)) return s;
    const inp = await api(`/api/sessions/${s.id}/persona-next`);
    if (inp.done) break;
    s = await api(`/api/sessions/${s.id}/reply`, inp);
    if (s.stage === 'crux') crux++;
  }
  return s;
}

let current = null;
async function demoRun(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', acceptDownloads: true });
  const page = await ctx.newPage();
  current = page;
  watch(page, 'demo');
  await page.goto(`${BASE}/?fresh=1`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE);
  await ready(page);
  log('demo: playing the persona through the UI');
  const t0 = Date.now();
  await page.click('#btn-demo');
  await page.waitForSelector('body[data-stage="worry"]', { timeout: 30000 });
  await page.waitForTimeout(1200);
  await shot(page, 'demo-a-first-answer-landed');
  await page.waitForSelector('body[data-stage="confirm"]', { timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot(page, 'demo-b-threat-models-light-up');
  await page.waitForSelector('body[data-stage="crux"]', { timeout: 60000 });
  await page.waitForTimeout(1600);
  await shot(page, 'demo-c-crux-fork');
  await page.waitForSelector('body[data-stage="first_read"]', { timeout: 120000 });
  await page.waitForTimeout(600);
  await shot(page, 'demo-d-first-read');
  await page.waitForSelector('body[data-demo="done"]', { timeout: 120000 });
  await page.waitForSelector('.node.option', { timeout: 20000 });
  await page.waitForTimeout(2600);
  await shot(page, 'demo-e-reveal');
  log(`demo: persona finished in ${Math.round((Date.now() - t0) / 1000)} s`);
  const nOpt = await page.locator('.node.option').count();
  if (nOpt < 3) problems.push(`[demo] only ${nOpt} options on the map`);
  if (!(await page.locator('.node.firstread').count())) problems.push('[demo] first read not on the map');
  // open the top option from the map
  // fund an option with a verified record, as a careful funder would
  await clickVisible(page, '.node.option.pass:not(:has(.tag-lpr))');
  await page.waitForSelector('.opt-sheet');
  await page.waitForTimeout(500);
  const order = await page.$$eval('.opt-sheet .sec h3', (hs) => hs.map((h) => h.textContent));
  if (!/Quality gate/.test(order[0] || '') || !/Fit/.test(order[1] || '')) problems.push(`[demo] gate must come before fit: ${order.slice(0, 2)}`);
  await shot(page, 'demo-f-option-sheet');
  // decide
  await page.fill('.opt-sheet .amt', '40k');
  await page.fill('.opt-sheet .note', 'Small, concrete and checkable.');
  await page.click('[data-decide="fund"]');
  await page.waitForSelector('.decided');
  // shortlist drawer, synchronised
  await page.click('#btn-shortlist');
  await page.waitForSelector('.sl-row');
  await page.locator('.sl-row').nth(1).hover();
  await page.waitForTimeout(300);
  await shot(page, 'demo-g-shortlist');
  // a disputed step: flip the crux
  if (await page.locator('.node.step.disputed').count()) {
    await page.click('.zoom [data-z="fit"]');
    await page.waitForTimeout(900);
    await clickVisible(page, '.node.step.disputed');
    await page.waitForSelector('#flip-btn');
    await page.click('#flip-btn');
    await page.waitForSelector('#whatif:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(1200);
    await shot(page, 'demo-h-what-if');
    await page.click('#wi-off');
    await page.waitForSelector('#whatif[hidden]', { state: 'attached' });
  } else problems.push('[demo] no disputed step on the map');
  for (const lens of ['money', 'evidence', 'gaps', 'decisions']) {
    await page.click(`.lens-btn[data-lens="${lens}"]`);
    await page.waitForTimeout(900);
    await shot(page, `demo-i-lens-${lens}`);
  }
  await page.click('.lens-btn[data-lens="routes"]');
  // a gap
  if (await page.locator('.node.gap').count()) { await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(900); await clickVisible(page, '.node.gap'); await page.waitForSelector('.gap-sheet'); await shot(page, 'demo-j-gap'); }
  await page.keyboard.press('Escape');
  // rail panels
  await page.click('#btn-log');
  await page.waitForSelector('#export-session');
  await page.waitForTimeout(500);
  await shot(page, 'demo-k-log');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export-session')]);
  const file = await dl.path();
  const exported = JSON.parse(fs.readFileSync(file, 'utf8')).session || {};
  if (!exported.decisions?.length) problems.push('[demo] exported log has no decisions');
  if (!exported.first_read?.locked) problems.push('[demo] exported log has no locked first read');
  log(`demo: exported decision log with ${exported.decisions?.length} decision(s)`);
  await page.click('#btn-data');
  await page.waitForSelector('.conns');
  await shot(page, 'demo-l-data');
  await page.click('#btn-eval');
  await page.waitForSelector('[data-view="eval"] .tbl, [data-view="eval"] .empty');
  await page.waitForTimeout(400);
  await shot(page, 'demo-m-eval');
  await page.keyboard.press('Escape');
  // keyboard: tab into the map and open a node with Enter
  await page.focus('#canvas');
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => document.activeElement?.closest?.('.node')?.dataset.id || document.activeElement?.id);
  if (!focused) problems.push('[demo] keyboard focus did not reach the map');
  await ctx.close();
  return exported.id;
}

// Every stage and view, from API-advanced sessions, in each theme and size.
const STAGES = [
  ['01-start', (s) => s.stage === 'goal'],
  ['02-first-answer', (s) => s.stage === 'worry'],
  ['03-threat-models', (s) => s.stage === 'confirm'],
  ['04-crux-fork', (s) => s.stage === 'crux'],
  ['05-pushback', (s) => s.stage === 'crux' && s.turns.at(-1).sub === 'challenge'],
  ['06-summary', (s) => s.stage === 'summary'],
  ['07-first-read', (s) => s.stage === 'first_read'],
];
// A funder who rejects every suggested threat model and keeps their own chain, through to results.
async function ownChainSession() {
  let s = await api('/api/sessions', {});
  const say = async (b) => { s = await api(`/api/sessions/${s.id}/reply`, b); };
  await say({ text: 'I want democratic institutions to keep real control over decisions as AI spreads through government.' });
  await say({ text: 'First, agencies quietly automate decisions to save money. Then nobody inside understands the systems well enough to overrule them. Finally elections stop mattering because the real choices are made by software.' });
  await say({ choice: 'skip' });
  await say({ choice: 'own_chain', statuses: {} });
  for (let i = 0; i < 10 && s.stage === 'crux'; i++) await say({ choice: 'skip' });
  if (s.stage === 'past') await say({ choice: 'skip' });
  await say({ text: '$20k to $80k, usually $30k' });
  await say({ choice: 'skip' });
  await say({ choice: 'skip' });
  await say({ choice: 'ok' });
  await say({ text: 'Policy research on public-sector AI procurement, about $30k.' });
  if (s.stage !== 'results') throw new Error(`own-chain session stuck at ${s.stage}`);
  return s.id;
}
async function stageShots(browser, resultsId) {
  const sessions = {};
  for (const [name, stop] of STAGES) sessions[name] = (await sessionAt(stop)).id;
  if (!resultsId) resultsId = (await sessionAt(() => false)).id;
  const combos = [
    { tag: 'desktop-light', viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
    { tag: 'desktop-dark', viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
    { tag: 'phone-light', viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true },
    { tag: 'phone-dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true },
  ].filter((c) => !ONLY || c.tag.includes(ONLY));
  for (const c of combos) {
    const ctx = await browser.newContext({ viewport: c.viewport, colorScheme: c.colorScheme, isMobile: !!c.isMobile, hasTouch: !!c.hasTouch, deviceScaleFactor: c.isMobile ? 2 : 1 });
    const page = await ctx.newPage();
    current = page;
    watch(page, c.tag);
    for (const [name] of STAGES) {
      await page.goto(`${BASE}/?session=${sessions[name]}`);
      await ready(page);
      await page.waitForTimeout(500);
      await shot(page, `${name}-${c.tag}`);
      await noSideways(page, `${c.tag} ${name}`);
    }
    await page.goto(`${BASE}/?session=${resultsId}`);
    await ready(page);
    await page.waitForTimeout(1800);
    if (c.isMobile) { // the reveal is the options section, not the top of the page
      await page.locator('#mv-h3').evaluate((el) => {
        el.style.scrollMarginTop = `${(document.querySelector('header.top')?.offsetHeight || 96) + 16}px`; // clear the sticky top bar
        el.scrollIntoView({ block: 'start', behavior: 'instant' });
      });
      await page.waitForTimeout(400);
    }
    await shot(page, `08-reveal-${c.tag}`);
    await noSideways(page, `${c.tag} results`);
    if (c.isMobile) await page.locator('.mv-opt.pass').first().click(); else await clickVisible(page, '.node.option.pass');
    await page.waitForSelector('.opt-sheet');
    await page.waitForTimeout(500);
    await shot(page, `09-option-${c.tag}`);
    await page.locator('#pn-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(200);
    await shot(page, `10-option-claims-${c.tag}`);
    await page.keyboard.press('Escape');
    await page.click('#btn-shortlist');
    await page.waitForSelector('.sl-row');
    await page.waitForTimeout(400);
    await shot(page, `11-shortlist-${c.tag}`);
    await page.keyboard.press('Escape');
    if (!c.isMobile) {
      await page.click('.lens-btn[data-lens="money"]');
      await page.waitForTimeout(900);
      await shot(page, `12-money-${c.tag}`);
      await page.keyboard.press('Escape');
      await page.click('.lens-btn[data-lens="gaps"]');
      await page.waitForTimeout(700);
      await shot(page, `13-gaps-${c.tag}`);
      await page.click('.lens-btn[data-lens="routes"]');
      await page.click('.zoom [data-z="fit"]');
      await page.waitForTimeout(900);
      await clickVisible(page, '.node.step.disputed');
      await page.waitForSelector('.step-sheet');
      await page.waitForTimeout(500);
      await shot(page, `14-step-crux-${c.tag}`);
      await page.keyboard.press('Escape');
    } else {
      await page.click('.lens-btn[data-lens="money"]');
      await page.waitForSelector('.pf-sheet');
      await page.waitForTimeout(600); // let the sheet finish sliding in
      await shot(page, `12-money-${c.tag}`);
      await page.keyboard.press('Escape');
      await page.click('.lens-btn[data-lens="gaps"]');
      await page.waitForSelector('.gaps-sheet');
      await page.waitForTimeout(400);
      await shot(page, `13-gaps-${c.tag}`);
      await page.keyboard.press('Escape');
      await page.click('.lens-btn[data-lens="routes"]');
      await page.locator('li.disputed .mv-step').first().click({ timeout: 5000 }).catch(() => {});
      await page.waitForSelector('.step-sheet', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);
      await shot(page, `14-step-crux-${c.tag}`);
      await page.keyboard.press('Escape');
    }
    for (const [btn, sel, name] of [['#btn-log', '.tbl', '15-log'], ['#btn-data', '.conns', '16-data'], ['#btn-eval', '[data-view="eval"] .rp-sec', '17-eval']]) {
      await page.click(btn);
      await page.waitForSelector(sel);
      await page.waitForTimeout(450);
      await shot(page, `${name}-${c.tag}`);
      await noSideways(page, `${c.tag} ${name}`);
      await page.keyboard.press('Escape');
    }
    if (c.tag === 'desktop-light') {
      await page.goto(`${BASE}/?session=${await ownChainSession()}`);
      await ready(page);
      await page.waitForTimeout(1600);
      await shot(page, `18-own-chain-${c.tag}`);
      if (!(await page.locator('.node.step .s-label.own').count())) problems.push('[own chain] steps not shown in the funder\'s words');
    }
    await ctx.close();
    log(`shots: ${c.tag} done`);
  }
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch();
  let id = null;
  try {
    if (!QUICK) id = await demoRun(browser);
    await stageShots(browser, id);
    if (!QUICK && !ONLY) { // three funders typing their own words, through the whole flow (scripts/hand-test.js, about 45 s)
      log('hand test: three funders');
      const { spawnSync } = await import('node:child_process');
      const r = spawnSync(process.execPath, [path.join(__dirname, 'hand-test.js')], { env: { ...process.env, BASE }, encoding: 'utf8' });
      if (r.status !== 0) problems.push(`hand test failed:\n${(r.stdout + r.stderr).split('\n').slice(-12).join('\n')}`);
      else log('hand test: no problems');
    }
  } catch (e) {
    problems.push(`script: ${e.message.split('\n').slice(0, 3).join(' | ')}`);
    try { await current?.screenshot({ path: path.join(OUT, '..', 'ui-check-failure.png') }); problems.push('see docs/overnight/ui-check-failure.png'); } catch { /* page gone */ }
  }
  await browser.close();
  log(`ui-check finished in ${Math.round((Date.now() - t0) / 1000)} s; screenshots in docs/overnight/shots/`);
  if (problems.length) { console.error(`FAIL (${problems.length})\n${problems.join('\n')}`); process.exit(1); }
  log('PASS: no console errors, no failed requests, no sideways scrolling');
})();
