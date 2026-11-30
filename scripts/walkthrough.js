#!/usr/bin/env node
// Records docs/overnight/walkthrough.webm: the demo persona end to end at 1440x900, paced for a viewer.
// Starts its own server on a clean temporary state directory with the Claude key unset.
//   node scripts/walkthrough.js
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
// A port the operating system says is free, so this never collides with another server on the machine.
const freePort = () => new Promise((resolve) => { const srv = createNetServer(); srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });

import { mkdtempSync, symlinkSync, existsSync, renameSync, rmSync, statSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'overnight');
const SPEED = Number(process.env.DEMO_SPEED || 0.6);

async function server() {
  const port = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'thesismap-walk-'));
  if (existsSync(join(ROOT, 'data', 'cache'))) symlinkSync(join(ROOT, 'data', 'cache'), join(state, 'cache'));
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: state };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/api/status`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 150)); }
  return { base, stop: () => { child.kill(); rmSync(state, { recursive: true, force: true }); } };
}

const wait = (page, ms) => page.waitForTimeout(ms);
async function glide(page, to, ms = 1600) {
  // Smooth scroll for the camera.
  await page.evaluate(async ({ to, ms }) => {
    const from = window.scrollY; const t0 = performance.now();
    await new Promise((res) => { const step = (t) => { const k = Math.min(1, (t - t0) / ms); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; window.scrollTo(0, from + (to - from) * e); if (k < 1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
  }, { to, ms });
}
async function glideTo(page, sel, offset = 80, ms = 1400) {
  const y = await page.evaluate(({ sel, offset }) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect().top + window.scrollY - offset : null; }, { sel, offset });
  if (y != null) await glide(page, Math.max(0, y), ms);
}

(async () => {
  const srv = await server();
  const browser = await chromium.launch();
  const vdir = mkdtempSync(join(tmpdir(), 'thesismap-video-'));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: vdir, size: { width: 1440, height: 900 } } });
  await ctx.addInitScript((sp) => { try { localStorage.setItem('thesismap.demoSpeed', String(sp)); } catch { /* storage */ } }, SPEED);
  const page = await ctx.newPage();
  try {
    await page.goto(`${srv.base}/#/overview`);
    await wait(page, 2500);
    await page.click('#demo-btn');
    await page.waitForSelector('.pushback-card', { timeout: 120000 });
    await wait(page, 3500);
    await page.waitForURL(/#\/overview/, { timeout: 240000 });
    await wait(page, 3500);
    await glideTo(page, '.ov-split', 90); await wait(page, 2500);
    await glideTo(page, '.ov-cmp', 90); await wait(page, 2500);
    await glide(page, 0, 900);
    // Pipeline and moment two.
    await page.click('.ov-step.is-hero');
    await wait(page, 2500);
    await page.locator('#view a[href^="#/pipeline/"]').nth(2).click();
    await wait(page, 2500);
    await glideTo(page, '.op-gate', 90); await wait(page, 3000);
    await glideTo(page, '.op-fit', 90); await wait(page, 2500);
    await glideTo(page, '.op-claims, #op-claims, [aria-labelledby="op-claims-h"]', 90); await wait(page, 3000);
    await glide(page, 0, 900);
    await page.locator('#view button[data-d="fund"]').first().click();
    await page.locator('#view input[name="amount"]').fill('40k');
    await wait(page, 700);
    await page.locator('#view button', { hasText: /^\s*Record/ }).first().click();
    await wait(page, 2200);
    // Palette to a Claude-researched option.
    await page.keyboard.press('Control+k'); await wait(page, 600);
    await page.keyboard.type('ActionLens', { delay: 90 }); await wait(page, 900);
    await page.keyboard.press('Enter'); await wait(page, 2200);
    await glideTo(page, '.op-research, #op-research', 90); await wait(page, 3500);
    // Map traces it back.
    await glide(page, 0, 700);
    await page.click('.op-mapbtn'); await wait(page, 4000);
    for (const [hash, pause] of [['#/portfolio', 3500], ['#/gaps', 3500], ['#/decisions', 3500], ['#/data', 2500]]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await wait(page, pause);
    }
    const send = page.locator('#view button', { hasText: 'Send request' }).nth(1);
    if (await send.count()) { await send.scrollIntoViewIfNeeded(); await wait(page, 800); await send.click(); await wait(page, 3000); }
  } finally {
    const v = page.video();
    await ctx.close();
    await browser.close();
    srv.stop();
    if (v) {
      const dest = join(OUT, 'walkthrough.webm');
      renameSync(await v.path(), dest);
      console.log(`walkthrough: ${dest} (${(statSync(dest).size / 1e6).toFixed(1)} MB)`);
    }
    for (const f of readdirSync(vdir)) rmSync(join(vdir, f), { force: true });
  }
})();
