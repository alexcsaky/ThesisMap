// UI check for Version C2 ("The Brief"). Plays the demo persona end to end through the real interface, visits
// every view, fails on any console error or failed request, and saves screenshots (1440×900 and 390×844, light
// and dark) to docs/overnight/shots/, plus a PDF of the brief (docs/overnight/brief.pdf) rendered to page images.
//
//   node scripts/ui-check.js            # starts its own server on port 3199 with the Claude key unset
//   node scripts/ui-check.js --quick    # desktop light only
//   UI_CHECK_URL=http://localhost:3000 node scripts/ui-check.js
//   node scripts/ui-check.js --video    # also records docs/overnight/walkthrough.webm (normal pacing)
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync, unlinkSync, renameSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'docs', 'overnight', 'shots');
const args = new Set(process.argv.slice(2));
const QUICK = args.has('--quick');
const VIDEO = args.has('--video');
const PORT = 3199;
let BASE = process.env.UI_CHECK_URL || `http://localhost:${PORT}`;
const problems = [];
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

let STATE = null;
async function startServer() {
  if (process.env.UI_CHECK_URL) return null;
  const env = { ...process.env, PORT: String(PORT) };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  // A fresh state directory for each run, so screenshots show only what this run made (the shelf especially),
  // never sessions left by earlier runs or by hand.
  if (!process.env.UI_CHECK_KEEP_STATE) { STATE = mkdtempSync(join(tmpdir(), 'thesismap-ui-check-')); env.THESISMAP_STATE_DIR = STATE; }
  const srv = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stderr.on('data', (d) => { const s = String(d); if (/error/i.test(s)) problems.push(`server: ${s.trim().slice(0, 300)}`); });
  for (let i = 0; i < 50; i++) { try { const r = await fetch(`${BASE}/api/status`); if (r.ok) return srv; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('server did not start');
}

function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${label} console: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => problems.push(`${label} page error: ${e.message.slice(0, 300)}`));
  page.on('requestfailed', (r) => { const f = r.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(f)) problems.push(`${label} request failed: ${r.url()} ${f}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${label} HTTP ${r.status()}: ${r.url()}`); });
}

async function api(path, body) {
  const r = await fetch(`${BASE}${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error(`${path} HTTP ${r.status}`);
  return r.json();
}
// Drive a persona session through the API to a stage, for deterministic interview screenshots.
async function personaTo(stage) {
  let s = await api('/api/sessions', { persona: 'demo' });
  for (let k = 0; k < 40 && s.stage !== stage && s.stage !== 'results'; k++) {
    const inp = await api(`/api/sessions/${s.id}/persona-next`);
    if (inp.done) break;
    s = await api(`/api/sessions/${s.id}/reply`, inp);
  }
  return s;
}

// Advance until the latest tool turn satisfies a test (for the crux pushback, which has no stage of its own).
async function personaUntil(test) {
  let s = await api('/api/sessions', { persona: 'demo' });
  for (let k = 0; k < 40 && s.stage !== 'results'; k++) {
    const last = [...s.turns].reverse().find((t) => t.role === 'tool');
    if (test(last, s)) break;
    const inp = await api(`/api/sessions/${s.id}/persona-next`);
    if (inp.done) break;
    s = await api(`/api/sessions/${s.id}/reply`, inp);
  }
  return s;
}

async function shot(page, name, opts = {}) {
  const file = join(SHOTS, `${name}.png`);
  if (opts.el) { const el = await page.$(opts.el); if (el) { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: file }); return; } problems.push(`missing element for shot ${name}: ${opts.el}`); }
  await page.screenshot({ path: file, fullPage: !!opts.full });
}
async function scrollTo(page, sel, offset = -70) {
  await page.evaluate(([s, o]) => { const el = document.querySelector(s); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + o); }, [sel, offset]);
  await page.waitForTimeout(250);
}
// Accessibility: axe-core (vendored in scripts/vendor, test tooling only) on the screen as it stands.
const AXE = join(ROOT, 'scripts', 'vendor', 'axe.min.js');
async function axeCheck(page, label) {
  if (!existsSync(AXE)) return;
  await page.addScriptTag({ path: AXE });
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] }, resultTypes: ['violations'] })).violations.map((x) => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target?.join(' ')}`));
  for (const x of v) problems.push(`${label} axe: ${x}`);
}
async function noSideways(page, label) {
  const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  if (w.sw > w.cw + 1) problems.push(`${label}: page scrolls sideways (${w.sw} > ${w.cw})`);
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  for (const f of readdirSync(SHOTS)) if (f.endsWith('.png')) unlinkSync(join(SHOTS, f));
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    // ---------- 1. The full demo through the UI (desktop, light) ----------
    const vidDir = join(ROOT, 'docs', 'overnight', '.video');
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', ...(VIDEO ? { recordVideo: { dir: vidDir, size: { width: 1440, height: 900 } } } : {}) });
    const page = await ctx.newPage();
    watch(page, 'demo');
    await page.goto(`${BASE}/${VIDEO ? '' : '?fast=1'}`);
    await page.waitForSelector('#iv-current .iv-qbig');
    log('first screen up');
    await page.click('#btn-demo');
    await page.waitForURL(/\/brief\//, { timeout: VIDEO ? 240000 : 60000 });
    await page.waitForSelector('body[data-brief-ready="true"]', { timeout: 30000 });
    const briefUrl = page.url().split('#')[0];
    const briefId = briefUrl.split('/brief/')[1];
    log('demo persona reached the brief', briefId);
    // The walkthrough follows the demo script: title page, summary, the funder's words, departures.
    const glide = async (sel, ms) => { if (!VIDEO) return; await page.evaluate((q) => document.querySelector(q)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), sel); await page.waitForTimeout(ms); };
    if (VIDEO) await page.waitForTimeout(3500);
    await glide('#twomin', 4000);
    await glide('#s1', 2500);
    await glide('#s3', 3500);

    // Interact as the demo script does: trace a disputed step on the map, then open the evidence and decide
    // on the first profile with a verified record.
    await scrollTo(page, '#s4');
    await page.click(await page.$('.map-svg .node.step.st-depart') ? '.map-svg .node.step.st-depart' : '.map-svg .node.belief');
    await page.waitForSelector('#map-trace .trace-list, #map-trace p');
    await scrollTo(page, '#fig-1', -80);
    await shot(page, '09b-brief-4-map-traced-desktop-light');
    if (VIDEO) await page.waitForTimeout(2500);
    const P = `#${await page.evaluate(() => ([...document.querySelectorAll('.profile')].find((x) => x.querySelector('.claim-list .m-verified')) || document.querySelector('.profile')).id)}`;
    await scrollTo(page, P);
    await page.click(`${P} .pr-block.claims .fn-ref`);
    await page.waitForSelector(`${P} .evidence-card`);
    if (VIDEO) await page.waitForTimeout(2500);
    await page.fill(`${P} .dec-amt`, '40k');
    await page.fill(`${P} .dec-why`, 'Small, concrete and close to what I care about.');
    await page.click(`${P} [data-decide="fund"]`);
    await page.waitForSelector(`${P} .dec-now`);
    if (!(await page.evaluate(() => document.activeElement?.classList.contains('dec-now')))) problems.push('focus not placed on the recorded decision');
    // Keyboard: Escape closes the evidence card and returns focus to its note number.
    await page.focus(`${P} .fn-ref`);
    await page.keyboard.press('Enter');
    await page.waitForSelector(`${P} .evidence-card`);
    await page.keyboard.press('Escape');
    if (await page.$(`${P} .evidence-card`)) problems.push('Escape did not close the evidence card');
    if (!(await page.evaluate(() => document.activeElement?.classList.contains('fn-ref')))) problems.push('focus not returned to the note number');
    const second = await page.$$('.profile');
    if (second[1]) { await second[1].scrollIntoViewIfNeeded(); await (await second[1].$('[data-decide="maybe"]')).click(); await page.waitForSelector(`#${await second[1].getAttribute('id')} .dec-now`); }
    // The research waiting state. The research endpoints are intercepted in this test only, so the check never
    // spends money or rewrites the committed data/research files; the waiting UI itself is the real one.
    if (!VIDEO) {
      await page.route('**/api/research/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(route.request().method() === 'POST' ? { state: 'queued' } : { state: 'running' }) }));
      await scrollTo(page, '.profile', -70);
      await page.click('.profile .run-research');
      await page.waitForSelector('.profile .research-wait');
      await page.waitForTimeout(3600);
      await shot(page, '12b-brief-research-waiting-desktop-light', { el: '.profile .m-sticky' });
      await page.unroute('**/api/research/**');
    }
    await scrollTo(page, '#s7');
    if (VIDEO) await page.waitForTimeout(2500);
    await glide('#fig-3', 3000);
    await glide('#s8', 2500);
    await glide('#appendix', 2500);
    // Contents links and back navigation must scroll, not rebuild the document.
    await page.evaluate(() => { document.querySelector('#doc').dataset.keep = '1'; });
    await page.click('.rail-toc a[data-sec="s2"]');
    await page.waitForTimeout(300);
    await page.goBack();
    await page.waitForTimeout(300);
    if (!(await page.evaluate(() => document.querySelector('#doc')?.dataset.keep === '1'))) problems.push('following a contents link rebuilt the brief');
    const appendixRows = await page.$$eval('#appendix table.data tbody tr', (r) => r.length);
    if (appendixRows < 2) problems.push(`appendix shows ${appendixRows} decision rows, expected 2`);
    const railText = await page.textContent('#rail-decisions');
    if (!/1<\/b>|1 fund|\b1\b/.test(railText || '')) problems.push('rail decisions note did not update');
    // Export the decision log.
    const exp = await page.evaluate(async (id) => (await fetch(`/api/sessions/${id}/export`)).json(), briefId);
    if (exp.format !== 'thesismap-decision-log/v1' || exp.session.decisions.length < 2) problems.push('decision log export incomplete');
    log('interactions done; decisions exported', exp.session.decisions.length);
    // PDF of the brief.
    await page.emulateMedia({ media: 'print' });
    // Print layout guard: no text squeezed into a sliver (a collapsed grid cell or column).
    const slivers = await page.evaluate(() => [...document.querySelectorAll('#brief p, #brief li, #brief span, #brief cite, #brief td, #brief dd')]
      .filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== 'inline' && r.width > 0 && r.width < 80 && e.innerText.trim().length > 30; })
      .slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} "${e.textContent.trim().slice(0, 40)}"`));
    if (slivers.length) problems.push(`print: text squeezed into a narrow column: ${slivers.join('; ')}`);
    const pdf = join(ROOT, 'docs', 'overnight', 'brief.pdf');
    await page.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
    await page.emulateMedia({ media: 'screen' });
    try {
      const pdfDir = join(SHOTS, 'pdf');
      mkdirSync(pdfDir, { recursive: true });
      for (const f of readdirSync(pdfDir)) unlinkSync(join(pdfDir, f));
      execFileSync('pdftoppm', ['-png', '-r', '60', '-l', '120', pdf, join(pdfDir, 'page')]);
      log('PDF', `${Math.round(statSync(pdf).size / 1024)} KB`, `${readdirSync(pdfDir).length} pages rendered`);
    } catch (e) { log('PDF rendered to file; page images skipped:', e.message); }
    await ctx.close();
    if (VIDEO) {
      const vids = readdirSync(vidDir).filter((f) => f.endsWith('.webm'));
      if (vids[0]) { renameSync(join(vidDir, vids[0]), join(ROOT, 'docs', 'overnight', 'walkthrough.webm')); log('video saved'); }
    }

    // ---------- 1b. Hostile data: every untrusted string in the results becomes an injection attempt ----------
    {
      const hc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const hp = await hc.newPage();
      const PAY = '"><img src=x onerror="window.__xss=1">\'<svg onload=window.__xss=1>';
      const poison = (v, k) => {
        if (typeof v === 'string') return /url$|^url$/i.test(k || '') ? 'javascript:window.__xss=1' : /^(id|kind|state|status|result|template|step|intervention|verdict|level|decision|role|field|method)$/.test(k || '') ? v : v + PAY;
        if (Array.isArray(v)) return v.map((x) => poison(x, k));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, poison(vv, kk)]));
        return v;
      };
      // Numbers are interpolated too, so outside a few computed fields they are poisoned as well as strings.
      const poisonAll = (v, k) => (typeof v === 'number' && !/^(score|mean|step|of|n|col|weight|fit)$/.test(k || '') ? `${v}${PAY}` : Array.isArray(v) ? v.map((x) => poisonAll(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, poisonAll(vv, kk)])) : poison(v, k));
      await hp.route('**/results', async (route) => { const res = await route.fetch(); route.fulfill({ response: res, json: poisonAll(await res.json()) }); });
      await hp.route(/\/api\/sessions\/[^/?#]+$/, async (route) => { if (route.request().method() !== 'GET') return route.continue(); const res = await route.fetch(); route.fulfill({ response: res, json: poison(await res.json()) }); });
      await hp.route('**/api/persona', async (route) => { const res = await route.fetch(); route.fulfill({ response: res, json: poison(await res.json()) }); });
      await hp.route(/\/api\/(status|sessions|config|library|eval(\/[a-z-]+)?)(\?.*)?$/, async (route) => { if (route.request().method() !== 'GET') return route.continue(); const res = await route.fetch(); route.fulfill({ response: res, json: poisonAll(await res.json()) }); });
      hp.on('pageerror', (e) => problems.push(`hostile data: page error ${e.message.slice(0, 200)}`));
      await hp.goto(`${BASE}/brief/${briefId}`);
      await hp.waitForSelector('body[data-brief-ready="true"]', { timeout: 30000 });
      await hp.click('.profile .fn-ref', { timeout: 5000 }).catch(() => log('hostile: no note to click'));
      await hp.click('.map-svg .node.step', { timeout: 5000 }).catch(() => log('hostile: no map step to click'));
      await hp.waitForTimeout(800);
      const injected = () => hp.evaluate(() => ({ xss: !!window.__xss, img: document.querySelectorAll('img[src="x"]').length, svg: document.querySelectorAll('svg[onload]').length, js: [...document.querySelectorAll('a[href]')].filter((a) => /^javascript:/i.test(a.getAttribute('href'))).length }));
      const isBad = (b) => b.xss || b.img || b.svg || b.js;
      const bad = await injected();
      if (isBad(bad)) problems.push(`hostile data was rendered as markup on the brief: ${JSON.stringify(bad)}`);
      for (const path of ['/shelf', '/data', '/evaluation']) {
        await hp.goto(`${BASE}${path}`); await hp.waitForSelector('main h1', { timeout: 30000 }); await hp.waitForTimeout(500);
        const b = await injected();
        if (isBad(b)) problems.push(`hostile data was rendered as markup on ${path}: ${JSON.stringify(b)}`);
      }
      if (!problems.some((x) => x.startsWith('hostile data'))) log('hostile-data check passed: nothing injected');
      await hc.close();
    }

    // ---------- 2. Screens in demo order, every size and theme ----------
    const confirm = await personaTo('confirm');
    const crux = await personaTo('crux');
    const pushback = await personaUntil((t) => t?.sub === 'challenge');
    const summary = await personaTo('summary');
    const sealed = await personaTo('first_read');
    const combos = QUICK ? [['desktop', 'light']] : [['desktop', 'light'], ['desktop', 'dark'], ['phone', 'light'], ['phone', 'dark']];
    for (const [dev, theme] of combos) {
      const c = await browser.newContext({ viewport: dev === 'desktop' ? { width: 1440, height: 900 } : { width: 390, height: 844 }, colorScheme: theme, deviceScaleFactor: 1, ...(dev === 'phone' ? { isMobile: true, hasTouch: true } : {}) });
      // The interview stages are persona sessions driven through the API; in a real demo the "let them carry on"
      // offer is never shown while the persona plays, so mark them as in hand for the screenshots.
      await c.addInitScript((ids) => { try { ids.forEach((id) => localStorage.setItem(`thesismap.manual.${id}`, '1')); } catch { /* no storage */ } }, [confirm.id, crux.id, pushback.id, summary.id, sealed.id]);
      const p = await c.newPage();
      const tag = `${dev}-${theme}`;
      watch(p, tag);
      const go = async (path) => { await p.goto(`${BASE}${path}`); await p.waitForLoadState('networkidle'); };
      const fresh = await api('/api/sessions', {});
      await go(`/interview/${fresh.id}`); await p.waitForSelector('.iv-qbig');
      await shot(p, `01-interview-start-${tag}`); await noSideways(p, `interview ${tag}`); await axeCheck(p, `interview ${tag}`);
      await go(`/interview/${confirm.id}`); await p.waitForSelector('.tm-confirm');
      await p.waitForTimeout(300);
      await shot(p, `02a-interview-threat-models-${tag}`); await noSideways(p, `confirm ${tag}`); await axeCheck(p, `confirm ${tag}`);
      await go(`/interview/${crux.id}`); await p.waitForSelector('.crux.live');
      await p.waitForTimeout(300);
      await shot(p, `02b-interview-crux-${tag}`); await noSideways(p, `crux ${tag}`);
      await go(`/interview/${pushback.id}`); await p.waitForSelector('.crux.depart');
      await p.waitForTimeout(300);
      await shot(p, `02c-interview-pushback-${tag}`); await noSideways(p, `pushback ${tag}`);
      await go(`/interview/${summary.id}`); await p.waitForSelector('.readback');
      await p.waitForTimeout(300);
      await shot(p, `02d-interview-read-back-${tag}`);
      await go(`/interview/${sealed.id}`); await p.waitForSelector('.sealed.is-open');
      await p.waitForTimeout(300);
      await shot(p, `03-interview-sealed-note-${tag}`);
      await go(`/brief/${briefId}`); await p.waitForSelector('body[data-brief-ready="true"]');
      await p.waitForTimeout(300);
      await shot(p, `04-brief-title-page-${tag}`); await noSideways(p, `brief ${tag}`); await axeCheck(p, `brief ${tag}`);
      const secs = [['#twomin', '05-brief-two-minutes'], ['#s1', '06-brief-1-your-words'], ['#s2', '07-brief-2-threat-models'], ['#s3', '08-brief-3-departures'], ['#s4', '09-brief-4-map'], ['#s5', '10-brief-5-first-read'], ['#s6', '11-brief-6-shortlist'], ['.profile', '12-brief-6-profile'], ['#s7', '13-brief-7-allocation'], ['#fig-3', '14-brief-7-stress-test'], ['#s8', '15-brief-8-gaps'], ['#s9', '16-brief-9-method'], ['#appendix', '17-brief-appendix']];
      for (const [sel, name] of secs) { await scrollTo(p, sel); await shot(p, `${name}-${tag}`); }
      // The evidence moment: open the note on a verified record (the demo uses the first profile that has one).
      const pid = await p.evaluate(() => ([...document.querySelectorAll('.profile')].find((x) => x.querySelector('.claim-list .m-verified')) || document.querySelector('.profile')).id);
      await scrollTo(p, `#${pid}`, -70);
      await p.click(`#${pid} .pr-block.claims .fn-ref`);
      await p.waitForSelector(`#${pid} .evidence-card`);
      await scrollTo(p, `#${pid} .pr-block.claims`, -120);
      await p.waitForTimeout(600);
      await shot(p, `18-brief-evidence-in-margin-${tag}`);
      for (const [path, name, wait] of [['/shelf', '19-shelf', '.shelf-list'], ['/data', '20-data-and-connections', '.endpoints'], ['/evaluation', '21-evaluation', '.doc-sec']]) {
        await go(path); await p.waitForSelector(wait); await p.waitForTimeout(200);
        await shot(p, `${name}-${tag}`); await noSideways(p, `${name} ${tag}`); await axeCheck(p, `${name} ${tag}`);
        if (path === '/data') {
          await p.fill('#try-text', 'Labs will deploy models that only pretend to be aligned, and nobody can check them.');
          await p.click('#try-form button');
          await p.waitForSelector('#try-out .try-list, #try-out p');
          await scrollTo(p, '.tryit', -90);
          await shot(p, `20b-data-try-the-api-${tag}`); await noSideways(p, `try-it ${tag}`);
        }
      }
      await c.close();
      log('screens done', tag);
    }
    // ---------- 3. Regressions found by exploratory testing and review (after the screens, so the sessions they create never appear in a screenshot) ----------
    {
      const rc = await browser.newContext({ viewport: { width: 1280, height: 860 } });
      const rp = await rc.newPage();
      watch(rp, 'regressions');
      // Back during the demo must not post the persona's answers into the reader's own interview.
      await rp.goto(`${BASE}/?fast=1`); await rp.waitForSelector('#iv-input');
      await rp.click('#btn-new'); await rp.waitForSelector('#iv-input');
      await rp.fill('#iv-input', 'My own goal, typed by hand.'); await rp.keyboard.press('Enter');
      await rp.waitForSelector('.iv-entry');
      const mine = rp.url().split('/interview/')[1];
      const before = (await api(`/api/sessions/${mine}`)).turns.length;
      await rp.click('#btn-demo');
      await rp.waitForURL((u) => !u.pathname.endsWith(mine));
      await rp.waitForTimeout(600);
      await rp.goBack();
      await rp.waitForTimeout(2500);
      const after = (await api(`/api/sessions/${mine}`)).turns.length;
      if (after !== before || !rp.url().includes(mine)) problems.push(`demo kept running after Back: ${before} → ${after} turns on the reader's interview`);
      // Text in the box is never dropped by a "Nothing to add" click, and a skip is recorded plainly, not as a quotation.
      await rp.waitForSelector('#iv-input');
      await rp.fill('#iv-input', 'Models deceive their overseers.'); await rp.keyboard.press('Enter');
      await rp.waitForSelector('.chip[data-choice="skip"]');
      await rp.fill('#iv-input', 'A second route, typed but not sent.');
      const t0 = (await api(`/api/sessions/${mine}`)).turns.length;
      await rp.click('.chip[data-choice="skip"]'); await rp.waitForTimeout(500);
      if ((await api(`/api/sessions/${mine}`)).turns.length !== t0 || (await rp.inputValue('#iv-input')) !== 'A second route, typed but not sent.') problems.push('a quick-answer click dropped the text in the box');
      await rp.fill('#iv-input', ''); await rp.click('.chip[data-choice="skip"]'); await rp.waitForSelector('.tm-opt');
      if (await rp.$('#iv-pages blockquote.pull >> text=nothing to add')) problems.push('a skip was shown as a quotation of the funder');
      // A request that fails during the demo (the persona's next answer, or the reply itself) must stop the demo at once
      // and leave the reader's interview usable.
      for (const [pattern, failAt] of [['**/persona-next', 3], ['**/reply', 2]]) {
        const fp = await rc.newPage();
        let calls = 0;
        await fp.route(pattern, (r) => (++calls === failAt ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"test failure"}' }) : r.continue()));
        fp.on('pageerror', (e) => problems.push(`demo failure: page error ${e.message.slice(0, 120)}`));
        await fp.goto(`${BASE}/shelf?fast=1`); await fp.waitForSelector('#btn-demo');
        await fp.click('#btn-demo');
        await fp.waitForFunction(() => !document.body.classList.contains('demo-running') && location.pathname.startsWith('/interview/'), null, { timeout: 30000 });
        await fp.waitForTimeout(400);
        if (await fp.$eval('#iv-input', (e) => e.readOnly).catch(() => true)) problems.push(`a failed ${pattern} during the demo left the answer box locked`);
        if (calls > failAt) problems.push(`the demo kept going after a failed ${pattern} (${calls} calls)`);
        await fp.close();
      }
      // Typed words are quoted verbatim, even when they look like a skip or a button label.
      {
        const ts = await (await fetch(`${BASE}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
        for (const text of ['(not sure yet, honestly)', 'Models deceive their overseers.', 'Nothing']) await fetch(`${BASE}/api/sessions/${ts.id}/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
        await rp.goto(`${BASE}/interview/${ts.id}`); await rp.waitForSelector('#iv-pages .iv-entry');
        const quoted = await rp.$$eval('#iv-pages blockquote.pull p', (els) => els.map((e) => e.textContent));
        for (const t of ['(not sure yet, honestly)', 'Nothing']) if (!quoted.some((x) => x.includes(t))) problems.push(`typed words "${t}" were not quoted verbatim`);
      }
      // Laptop, projector and tablet sizes: no sideways scrolling on the interview or the brief.
      for (const [w, h] of [[1280, 720], [1366, 768], [1024, 768]]) {
        const lc = await browser.newContext({ viewport: { width: w, height: h } });
        const lp = await lc.newPage();
        watch(lp, `${w}x${h}`);
        await lp.goto(`${BASE}/interview/${briefId}`); await lp.waitForSelector('#iv-pages');
        await noSideways(lp, `interview ${w}x${h}`);
        await lp.goto(`${BASE}/brief/${briefId}`); await lp.waitForSelector('body[data-brief-ready="true"]');
        await noSideways(lp, `brief ${w}x${h}`);
        await lc.close();
      }
      // A finished interview says so (it once read "Question 12 of 11").
      await rp.goto(`${BASE}/interview/${briefId}`); await rp.waitForSelector('#iv-pages');
      if (!/Interview complete/.test(await rp.textContent('.iv-progress').catch(() => ''))) problems.push('a finished interview did not say it is complete');
      // An amount the tool cannot read is refused, not guessed.
      await rp.goto(`${BASE}/brief/${briefId}`); await rp.waitForSelector('body[data-brief-ready="true"]');
      const n0 = (await api(`/api/sessions/${briefId}`)).decisions.length;
      await rp.fill('.profile .dec-amt', '30k-50k');
      await rp.click('.profile [data-decide="fund"]');
      await rp.waitForTimeout(500);
      const n1 = (await api(`/api/sessions/${briefId}`)).decisions.length;
      if (n1 !== n0) problems.push('an unreadable amount was recorded as a decision');
      // Unknown paths say so.
      await rp.goto(`${BASE}/no-such-page`); await rp.waitForSelector('.doc-title');
      if (!/no page here/i.test(await rp.textContent('.doc-title'))) problems.push('unknown path did not show a not-found page');
      await rc.close();
      log('regression checks done');
    }
  } finally {
    await browser.close();
    srv?.kill();
    if (STATE && STATE.includes('thesismap-ui-check-')) rmSync(STATE, { recursive: true, force: true });
  }
  const uniq = [...new Set(problems)];
  if (uniq.length) { console.error(`\nUI CHECK FAILED (${uniq.length} problems):\n- ${uniq.join('\n- ')}`); process.exit(1); }
  console.log(`\nUI CHECK PASSED in ${((Date.now() - t0) / 1000).toFixed(0)}s. Screenshots in docs/overnight/shots/.`);
}
main().catch((e) => { console.error('UI CHECK ERROR', e); process.exit(1); });
void existsSync;
