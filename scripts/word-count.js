#!/usr/bin/env node
// Word count: how many interface words each screen shows. Show, don't tell: this number should stay low.
//
//   node scripts/word-count.js            # starts its own server, prints a table
//   node scripts/word-count.js --json     # machine-readable
//   BASE=http://localhost:3000 node scripts/word-count.js
//
// Interface words = words in the page's visible text (document.body.innerText at 1440×900, light), leaving out
// content: the funder's own words and applicant text. Content is marked in the markup with [data-content], or is one
// of the long-standing content classes listed in CONTENT below. Only tokens with a letter in them count as words,
// so figures ($40k, 117) are not counted.
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JSON_OUT = process.argv.includes('--json');

// Content, not interface: the funder's words, applicant titles, summaries and claims, quotes from sources.
export const CONTENT = [
  '[data-content]', '.words', '.quote-inline', 'blockquote', '.op-c-text', '.op-what p', '.op-title',
  '.pl-title', '.title-cell', 'a[href^="#/pipeline/"]', '.pal-item',
].join(',');

const freePort = () => new Promise((resolve) => { const srv = createNetServer(); srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
async function startServer() {
  if (process.env.BASE) return { base: process.env.BASE.replace(/\/$/, ''), stop: () => {} };
  const port = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'thesismap-words-'));
  if (existsSync(join(ROOT, 'data', 'cache'))) symlinkSync(join(ROOT, 'data', 'cache'), join(state, 'cache'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${base}/api/status`)).ok) return { base, stop: () => { child.kill(); rmSync(state, { recursive: true, force: true }); } }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error('server did not start');
}

export async function countWords(page) {
  return page.evaluate((CONTENT) => {
    const hidden = [];
    for (const el of document.querySelectorAll(CONTENT)) { hidden.push([el, el.style.visibility]); el.style.visibility = 'hidden'; }
    // innerText leaves out display:none but not visibility:hidden, so take the text node by node instead.
    let words = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('script,style,noscript,template,[hidden],[aria-hidden="true"] svg')) continue;
      if (el.closest(CONTENT)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('details:not([open]) > :not(summary)')) continue;
      if (!el.getClientRects().length) continue;
      if (el.closest('.sr-only')) continue;
      words += (n.textContent.match(/\S+/g) || []).filter((w) => /\p{L}/u.test(w)).length;
    }
    for (const [el, v] of hidden) el.style.visibility = v;
    return words;
  }, CONTENT);
}

async function settle(page, ms = 400) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#view [aria-busy="true"]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

export const SCREENS = [
  ['welcome', '#/overview', 'none'], ['thesis-start', '#/thesis', 'fresh'], ['thesis', '#/thesis', 'persona'],
  ['overview', '#/overview', 'persona'], ['pipeline', '#/pipeline?view=shortlist', 'persona'], ['opportunity', null, 'persona'],
  ['map', '#/map', 'persona'], ['portfolio', '#/portfolio', 'persona'], ['gaps', '#/gaps', 'persona'],
  ['decisions', '#/decisions', 'persona'], ['evaluation', '#/evaluation', 'persona'], ['data', '#/data', 'persona'],
];

(async () => {
  const srv = await startServer();
  const browser = await chromium.launch();
  const out = {};
  try {
    const persona = (await (await fetch(`${srv.base}/api/persona`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).id;
    const fresh = (await (await fetch(`${srv.base}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).id;
    for (const [name, hash0, who] of SCREENS) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
      const sid = who === 'persona' ? persona : who === 'fresh' ? fresh : null;
      await ctx.addInitScript((id) => { try { localStorage.clear(); if (id) localStorage.setItem('thesismap.session', id); } catch { /* storage */ } }, sid);
      const page = await ctx.newPage();
      let hash = hash0;
      if (name === 'opportunity') {
        await page.goto(`${srv.base}/#/pipeline?view=shortlist`); await settle(page);
        hash = await page.evaluate(() => { const a = document.querySelectorAll('#view a[href^="#/pipeline/"]'); return (a[2] || a[0])?.getAttribute('href'); });
      }
      await page.goto(`${srv.base}/${hash}`);
      await settle(page, 600);
      out[name] = await countWords(page);
      await ctx.close();
    }
  } finally { await browser.close(); srv.stop(); }
  if (JSON_OUT) { console.log(JSON.stringify(out)); return; }
  const total = Object.values(out).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(out)) console.log(`${k.padEnd(14)} ${String(v).padStart(5)}`);
  console.log(`${'total'.padEnd(14)} ${String(total).padStart(5)}`);
})();
