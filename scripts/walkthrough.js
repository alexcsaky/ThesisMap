// Records docs/overnight/walkthrough.webm: the demo persona at 1440x900, then the three moments revisited
// (option sheet, crux flip, lenses). Start the server first, with the Claude key unset.
//   node scripts/walkthrough.js
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed; not a project dependency
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'overnight');
const TMP = path.join(OUT, '.video-tmp');
fs.mkdirSync(TMP, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', recordVideo: { dir: TMP, size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const rest = () => page.mouse.move(720, 30); // park the pointer on the top bar so nothing on the map stays highlighted
const pause = async (ms) => { await rest(); await page.waitForTimeout(ms); };
async function clickVisible(sel) {
  const i = await page.$$eval(sel, (els) => els.findIndex((el) => { const b = el.getBoundingClientRect(); return b.width && b.left >= 70 && b.right <= innerWidth - (document.querySelector('#panel[data-open="true"]') ? 480 : 0) && b.top >= 60 && b.bottom <= innerHeight - 40; }));
  if (i < 0) return false;
  await page.locator(sel).nth(i).click();
  return true;
}

await page.goto(BASE);
await page.evaluate(() => localStorage.clear());
await page.goto(BASE);
await page.waitForSelector('body[data-ready="true"]');
await pause(2500);
await page.click('#intro-demo');
await page.waitForSelector('body[data-demo="done"]', { timeout: 180000 });
await page.waitForSelector('.node.option');
await pause(4000);
// open the top option, decide
if (await clickVisible('.node.option.pass:not(:has(.tag-lpr))')) {
  await page.waitForSelector('.opt-sheet');
  await pause(3000);
  await page.locator('#pn-scroll').evaluate((el) => el.scrollBy({ top: 520, behavior: 'smooth' }));
  await pause(2500);
  await page.fill('.opt-sheet .amt', '40k');
  await page.fill('.opt-sheet .note', 'Small, concrete and checkable.');
  await page.click('[data-decide="fund"]');
  await pause(2000);
  await page.keyboard.press('Escape');
}
// flip a crux
await page.click('.zoom [data-z="fit"]');
await pause(1000);
if (await clickVisible('.node.step.disputed')) {
  await page.waitForSelector('#flip-btn');
  await pause(1800);
  await page.click('#flip-btn');
  await page.waitForSelector('#whatif:not([hidden])');
  await pause(4500);
  await page.click('#wi-off');
  await pause(1500);
  await page.keyboard.press('Escape');
}
for (const lens of ['money', 'evidence', 'gaps']) {
  await page.click(`.lens-btn[data-lens="${lens}"]`);
  await pause(2600);
}
await page.click('.lens-btn[data-lens="routes"]');
await page.keyboard.press('Escape');
await page.click('#btn-log');
await pause(2500);
await page.keyboard.press('Escape');
await pause(1000);
const video = page.video();
await ctx.close();
await browser.close();
const src = await video.path();
const dest = path.join(OUT, 'walkthrough.webm');
fs.copyFileSync(src, dest);
fs.rmSync(TMP, { recursive: true, force: true });
const mb = fs.statSync(dest).size / 1e6;
console.log(`walkthrough.webm: ${mb.toFixed(1)} MB${errors.length ? `; page errors: ${errors.join('; ')}` : ''}`);
if (errors.length) process.exit(1);
