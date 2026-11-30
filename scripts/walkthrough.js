#!/usr/bin/env node
// Records docs/overnight/walkthrough.webm: the guided demo (Play demo persona) end to end at 1440x900, in Auto at
// presentation pace, ending on "Your turn".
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
const SPEED = Number(process.env.DEMO_SPEED || 1);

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

(async () => {
  const srv = await server();
  const browser = await chromium.launch();
  const vdir = mkdtempSync(join(tmpdir(), 'thesismap-video-'));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: vdir, size: { width: 1440, height: 900 } } });
  // The guided demo in Auto at presentation pace, from a clean browser.
  await ctx.addInitScript((sp) => { try { if (!sessionStorage.getItem('walk')) { localStorage.clear(); sessionStorage.setItem('walk', '1'); } localStorage.setItem('thesismap.demoSpeed', String(sp)); localStorage.setItem('thesismap.demoMode', 'auto'); } catch { /* storage */ } }, SPEED);
  const page = await ctx.newPage();
  try {
    await page.goto(`${srv.base}/#/overview`);
    await wait(page, 2000);
    const { playGuided } = await import('./demo-frames.js');
    const r = await playGuided(page, { label: 'walkthrough', timeout: 300000 });
    console.log(`guided demo: ${r.seen.length} beats in ${r.seconds.toFixed(0)}s${r.reachedEnd ? ', ended on Your turn' : ''}`);
    await wait(page, 3000);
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
