// Interface word count per screen, for the "show, not tell" polish.
// Counts the words a person sees on each screen of the demo-funder flow at 1440x900 (light), leaving out
// content: the funder's own words and applicant text (titles, descriptions, claims). Rendered text only:
// anything hidden, collapsed, screen-reader-only or zero-sized is not counted.
//
//   node scripts/word-count.js            prints a table and writes data/eval/word-count.json
//   node scripts/word-count.js --label=after   (stored under that label; default "current")
//   BASE=http://localhost:3000 (default). Start the server first, with the Claude key unset.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://localhost:3000';
const LABEL = (process.argv.find((a) => a.startsWith('--label=')) || '--label=current').slice(8);
const OUT = path.join(__dirname, '..', 'data', 'eval', 'word-count.json');

// Content, not interface: the funder's words and applicant text.
export const CONTENT = [
  '.w-t', '.said', '.fr-t', '.tx-f .tx-t', '.rs-words', '.mk-ph q', '.sum blockquote', 'q', 'blockquote.said',
  '.o-title', '.rs-opt', '.sl-title', '.opt-sheet .sh-title', '.opt-sheet .what', '.claims', '.mv-o-title', '.mv-word',
  '[data-content]',
].join(',');

async function api(p, body) {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return r.json();
}
async function sessionAt(stop) {
  let s = await api('/api/sessions', { persona: 'demo' });
  for (let i = 0; i < 40; i++) {
    if (stop(s)) return s;
    const inp = await api(`/api/sessions/${s.id}/persona-next`);
    if (inp.done) break;
    s = await api(`/api/sessions/${s.id}/reply`, inp);
  }
  return s;
}
async function count(page) {
  return page.evaluate((CONTENT) => {
    const vis = (el) => {
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        if (e.classList.contains('sr') || e.hidden) return false;
        if (e.tagName === 'DETAILS' && !e.open && e !== el.closest('summary')?.parentElement) {
          // inside a closed <details>, only its summary shows
          if (!el.closest('summary')) return false;
        }
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n = 0;
    const sample = [];
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const el = t.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'TITLE', 'OPTION'].includes(el.tagName)) continue;
      if (el.closest('dialog:not([open])') || el.closest(CONTENT)) continue;
      const words = t.textContent.split(/\s+/).filter((x) => /[A-Za-z]{2,}/.test(x));
      if (!words.length || !vis(el)) continue;
      n += words.length;
      if (sample.length < 400) sample.push(t.textContent.trim());
    }
    return { n, sample };
  }, CONTENT);
}

const SCREENS = [];
(async () => {
  const stages = [
    ['01 start', (s) => s.stage === 'goal'],
    ['02 first answer', (s) => s.stage === 'worry'],
    ['03 threat models', (s) => s.stage === 'confirm'],
    ['04 crux', (s) => s.stage === 'crux'],
    ['05 pushback', (s) => s.stage === 'crux' && s.turns.at(-1).sub === 'challenge'],
    ['06 summary', (s) => s.stage === 'summary'],
    ['07 first read', (s) => s.stage === 'first_read'],
  ];
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  const ready = async () => { await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 }); await page.waitForTimeout(900); };
  const res = {};
  const keep = {};
  const rec = async (name) => { const c = await count(page); res[name] = c.n; keep[name] = c.sample; };
  for (const [name, stop] of stages) {
    const s = await sessionAt(stop);
    await page.goto(`${BASE}/?session=${s.id}`);
    await ready();
    await rec(name);
  }
  const r = await sessionAt(() => false);
  await page.goto(`${BASE}/?session=${r.id}`);
  await ready();
  await page.waitForTimeout(1200);
  await rec('08 results map');
  const vp = page.viewportSize();
  const clickVisible = async (sel) => {
    const i = await page.$$eval(sel, (els, vp) => els.findIndex((el) => { const b = el.getBoundingClientRect(); return b.width && b.left >= 70 && b.right <= vp.width && b.top >= 60 && b.bottom <= vp.height - 60; }), vp);
    if (i < 0) throw new Error(`no visible ${sel}`);
    await page.locator(sel).nth(i).click();
  };
  await clickVisible('.node.option.pass');
  await page.waitForSelector('.opt-sheet');
  await page.waitForTimeout(500);
  await rec('09 option sheet');
  await page.keyboard.press('Escape');
  await page.click('#btn-shortlist');
  await page.waitForSelector('.sl-row');
  await page.waitForTimeout(400);
  await rec('11 shortlist');
  await page.keyboard.press('Escape');
  for (const [lens, name] of [['money', '12 money'], ['evidence', '12b evidence'], ['gaps', '13 gaps'], ['decisions', '13b decisions']]) {
    await page.click(`.lens-btn[data-lens="${lens}"]`);
    await page.waitForTimeout(900);
    await rec(name);
  }
  await page.click('.lens-btn[data-lens="routes"]');
  await page.keyboard.press('Escape');
  await page.click('.zoom [data-z="fit"]');
  await page.waitForTimeout(900);
  await clickVisible('.node.step.disputed');
  await page.waitForSelector('.step-sheet');
  await page.waitForTimeout(400);
  await rec('14 step (crux)');
  await page.keyboard.press('Escape');
  for (const [btn, sel, name] of [['#btn-log', '.tbl', '15 log'], ['#btn-data', '.conns', '16 data'], ['#btn-eval', '[data-view="eval"] .rp-sec', '17 evaluate']]) {
    await page.click(btn);
    await page.waitForSelector(sel);
    await page.waitForTimeout(450);
    await rec(name);
    await page.keyboard.press('Escape');
  }
  await browser.close();
  let all = {};
  try { all = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
  all[LABEL] = { at: new Date().toISOString(), words: res };
  fs.writeFileSync(OUT, `${JSON.stringify(all, null, 2)}\n`);
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'eval', `word-sample-${LABEL}.json`), `${JSON.stringify(keep, null, 1)}\n`);
  const base = all.before?.words;
  console.log(`screen                 ${base ? 'before  ' : ''}${LABEL}`);
  for (const [k, v] of Object.entries(res)) console.log(`${k.padEnd(22)} ${base ? String(base[k] ?? '').padStart(6) + '  ' : ''}${String(v).padStart(6)}${base?.[k] ? `  (${Math.round((100 * v) / base[k])}%)` : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
