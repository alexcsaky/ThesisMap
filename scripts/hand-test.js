// Hand test for the Atlas front end: three funders type their own words through the real UI in Chromium,
// seal a first read, decide on three options, export the log, start a new session and resume the old one.
// Funder one also exercises reloads, keyboard use, every visible control and the map's fit button.
//
//   node scripts/hand-test.js          BASE=http://localhost:3000 (default); start the server first
//   HEADED=1 node scripts/hand-test.js to watch it
//
// Exits 1 on any console error, page error, failed request, HTTP >= 400 (except /what-if), dead end,
// lost input or failed assertion. Warnings (product gaps worth a look, not breakages) are printed but do not fail.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed; not a project dependency

const BASE = (process.env.BASE || 'http://localhost:3000').replace(/\/$/, '');
const problems = [];
const warnings = [];
const results = {}; // funder -> step -> 'pass' | 'FAIL' | 'warn'
const log = (...a) => console.log(...a);

function mark(f, step, ok, msg) {
  results[f] ??= {};
  if (ok === 'warn') { if (results[f][step] !== 'FAIL') results[f][step] = 'warn'; warnings.push(`[${f}] ${step}: ${msg}`); return; }
  if (ok) { results[f][step] ??= 'pass'; return; }
  results[f][step] = 'FAIL';
  problems.push(`[${f}] ${step}: ${msg}`);
}
function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${label}] console error: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${label}] page error: ${e.message}`));
  page.on('requestfailed', (r) => { const f = r.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(f)) problems.push(`[${label}] request failed: ${r.url()} ${f}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/what-if')) problems.push(`[${label}] HTTP ${r.status()}: ${r.request().method()} ${r.url()}`); });
}

// ------------------------------------------------------------------ page helpers
const S = (page) => page.evaluate(() => {
  const s = window.__thesismap?.session;
  return s ? { id: s.id, stage: s.stage, turns: s.turns.length, statements: s.statements.map((x) => x.text), decisions: (s.decisions || []).length } : null;
});
async function ready(page) { await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 }); await page.waitForTimeout(300); }
async function idle(page, prevTurns, timeout = 15000) {
  await page.waitForFunction((n) => !document.body.hasAttribute('data-busy') && (window.__thesismap?.session?.turns?.length || 0) > n, prevTurns, { timeout });
  // the client loads the live map or the results after the reply lands
  await page.waitForFunction(() => !document.body.hasAttribute('data-busy') && document.body.dataset.stage === window.__thesismap.session.stage, null, { timeout });
  await page.waitForTimeout(250);
}
const active = (page) => page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return 'body'; return a.id ? `#${a.id}` : `${a.tagName.toLowerCase()}${a.className && typeof a.className === 'string' ? '.' + a.className.split(' ').filter(Boolean).join('.') : ''}${a.dataset?.id ? `[${a.dataset.id}]` : ''}`; });
async function dockInfo(page) {
  return page.evaluate(() => ({
    stage: document.body.dataset.stage,
    lead: document.querySelector('#dock .q-lead')?.textContent?.trim() || '',
    crux: !!document.querySelector('#dock .fork-card'),
    push: !!document.querySelector('#dock .push'),
    marks: [...document.querySelectorAll('#dock .mark')].map((m) => m.dataset.id),
    chips: [...document.querySelectorAll('#dock .chip')].map((c) => ({ choice: c.dataset.choice, label: c.textContent.trim() })),
    input: !!document.querySelector('#input'),
    remind: document.querySelector('#dock .remind')?.textContent || '',
  }));
}
async function clickVisible(page, sel, skip = 0) {
  const vp = page.viewportSize();
  const idx = await page.$$eval(sel, (els, vp) => els.map((el, i) => { const b = el.getBoundingClientRect(); return b.width && b.left >= 70 && b.right <= vp.width - 10 && b.top >= 60 && b.bottom <= vp.height - 60 ? i : -1; }).filter((i) => i >= 0), vp);
  if (idx.length <= skip) return false;
  await page.locator(sel).nth(idx[skip]).click();
  return true;
}
// How much of the map's nodes are on screen inside the canvas.
const onScreen = (page) => page.evaluate(() => {
  const c = document.querySelector('#canvas').getBoundingClientRect();
  const ns = [...document.querySelectorAll('#canvas .node')];
  const vis = ns.filter((n) => { const b = n.getBoundingClientRect(); return b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom; });
  return { total: ns.length, visible: vis.length, transform: document.querySelector('#canvas svg g[transform]')?.getAttribute('transform') };
});

// Type an answer and send it, as a person would; check nothing they typed is lost.
async function sendText(page, f, step, text, { enter = false } = {}) {
  const before = await S(page);
  await page.click('#input');
  await page.fill('#input', text);
  if (enter) await page.press('#input', 'Enter'); else await page.click('#send');
  try { await idle(page, before.turns); } catch { mark(f, step, false, `no reply after sending “${text.slice(0, 40)}…” (stage ${before.stage})`); return false; }
  const after = await S(page);
  if (!after.statements.includes(text)) mark(f, step, false, `lost input: “${text.slice(0, 50)}…” is not stored verbatim (stage ${before.stage})`);
  if (await page.$('#input') && (await page.inputValue('#input')) !== '') mark(f, step, false, 'the textarea still holds the sent text');
  return true;
}
async function clickChip(page, f, step, choice) {
  const before = await S(page);
  await page.click(`#dock .chip[data-choice="${choice}"]`);
  try { await idle(page, before.turns); } catch { mark(f, step, false, `chip “${choice}” did nothing at stage ${before.stage}`); return false; }
  return true;
}

// ------------------------------------------------------------------ the three funders
const FUNDERS = [
  {
    name: 'F1 loss of control',
    goal: 'I want humans to keep meaningful oversight of frontier AI systems, and to be able to tell when a model is deceptively aligned or scheming against its developers.',
    worry: 'A model learns to fake alignment during training, behaves well while it is being evaluated, then pursues its own goals once deployed, and we lose the ability to oversee or correct it before anyone notices.',
    more: 'Losing control is worse if labs hand oversight to other AI systems that are themselves scheming.',
    marks: (ids) => Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 'fits' : 'partly'])),
    crux: (n) => (n === 0 ? { chip: 'same' } : { text: 'I agree with the standard view on this step; the evidence from alignment-faking experiments points the same way.' }),
    pushback: 'Fair challenge. I still lean towards the standard view, because situational awareness is already visible in current models.',
    past: 'Glad: early interpretability tooling that others built on. Regret: a big lab-adjacent grant with no outputs.',
    size: '$20k to $100k, usually $50k',
    budget: 'About $600k over the next year',
    constraints: 'No grants to for-profit companies.',
    firstRead: 'Interpretability work on detecting deception in frontier models, about $50k.',
  },
  {
    name: 'F2 skipper',
    goal: 'Fewer AI catastrophes.',
    skipper: true,
    half: 'maybe misuse by',
    worry: 'Not sure.',
    size: 'not sure, maybe $30k',
    firstRead: 'Evals, $30k.',
  },
  {
    name: 'F3 dissenter',
    goal: 'I want AI developers to stop racing each other, and governments to keep real authority over how powerful systems are deployed.',
    worry: 'Labs race to deploy ever more capable systems, cutting safety corners. AI automates AI research so progress speeds up beyond anyone’s ability to check it. Power-seeking systems then gradually take decisions from humans until we are disempowered.',
    more: 'Also, models may misgeneralise their goals in situations nobody tested.',
    marks: (ids) => Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 'no' : 'fits'])),
    crux: () => ({ text: 'I disagree with the standard view here. This step is much less likely than argued, because competitive pressure is weaker than assumed and regulators can and do slow things down.' }),
    pushback: 'I have read that position and it is close to mine, but I would add that public pressure on labs has already changed their behaviour, so coordination is more achievable than the race story says.',
    past: 'Glad: funding policy researchers early. Regret: paying for a benchmark nobody used.',
    size: '$10k to $80k, usually $25k',
    budget: '$250k',
    constraints: 'Only organisations, no individuals; policy work welcome.',
    firstRead: 'Compute governance and coordination research, roughly $25k each to two groups.',
  },
];

async function converse(page, F, extras) {
  const f = F.name;
  let cruxN = 0, pushN = 0, lastKey = '', same = 0;
  for (let guard = 0; guard < 40; guard++) {
    const d = await dockInfo(page);
    if (d.stage === 'results') break;
    const key = `${d.stage}|${d.lead}`;
    same = key === lastKey ? same + 1 : 0;
    lastKey = key;
    if (same >= 2) { mark(f, 'conversation', false, `dead end: stage ${d.stage} repeats “${d.lead.slice(0, 80)}” ${d.remind ? `(reminder: ${d.remind})` : ''}`); return false; }
    if (extras?.beforeStage) await extras.beforeStage(d);
    const skip = d.chips.find((c) => c.choice === 'skip');
    if (d.stage === 'goal') { await sendText(page, f, 'conversation', F.goal, { enter: !!extras }); if (extras?.afterGoal) await extras.afterGoal(); continue; }
    if (F.skipper && skip) {
      const half = F.half && !F.halfDone ? F.half : '';
      if (half) {
        // with text in the box, Skip (which would throw the text away) must not be on offer
        F.halfDone = true;
        await page.fill('#input', half);
        if (await page.locator('#dock .chip[data-choice="skip"]').isVisible()) mark(f, 'conversation', false, `“${skip.label}” is still offered with text in the box at stage ${d.stage}: pressing it would lose “${half}”`);
        await page.fill('#input', '');
      }
      await clickChip(page, f, 'conversation', 'skip');
      continue;
    }
    if (F.skipper && d.input && !['first_read', 'summary', 'confirm'].includes(d.stage)) mark(f, 'conversation', 'warn', `no Skip offered at stage ${d.stage} (“${d.lead.slice(0, 60)}…”); typed a brief answer`);
    if (d.stage === 'confirm') {
      if (!d.marks.length) { mark(f, 'threat models', false, 'confirm stage shows no threat models'); return false; }
      // Continue asks for at least one mark; a hurried person marks them all "Partly"
      const want = F.skipper ? Object.fromEntries(d.marks.map((id) => [id, 'partly'])) : F.marks(d.marks);
      for (const [id, v] of Object.entries(want)) await page.click(`#dock .mark[data-id="${id}"] .seg button[data-v="${v}"]`);
      if (Object.values(want).includes('no')) mark(f, 'rejected a threat model', true);
      const before = await S(page);
      await page.click('#confirm-go');
      try { await idle(page, before.turns); } catch { mark(f, 'threat models', false, 'Continue did nothing'); return false; }
      const after = await dockInfo(page);
      if (after.stage === 'confirm') { // nothing marked: say they all partly fit, as a hurried person would
        mark(f, 'threat models', 'warn', `Continue with nothing marked does not move on: “${after.remind || after.lead}”`);
        for (const id of after.marks) await page.click(`#dock .mark[data-id="${id}"] .seg button[data-v="partly"]`);
        const b2 = await S(page); await page.click('#confirm-go'); await idle(page, b2.turns);
      }
      mark(f, 'threat models', true);
      continue;
    }
    if (d.stage === 'crux' && d.push) {
      const src = await page.$$eval('#dock .push-q footer a[href]', (as) => as.map((a) => a.href));
      if (!src.length) mark(f, 'pushback', 'warn', `pushback has no source link: footer says “${await page.$eval('#dock .push-q footer', (e) => e.textContent.trim()).catch(() => 'no footer')}” for “${d.lead.slice(0, 60)}…”`);
      else mark(f, 'pushback', true);
      pushN++;
      await sendText(page, f, 'pushback', F.pushback);
      continue;
    }
    if (d.stage === 'crux' && d.crux) {
      const srcLink = await page.$('#dock .fork-card .fc-src a[href]');
      if (!srcLink) mark(f, 'crux', 'warn', `crux card has no source link for the standard view (“${d.lead.slice(0, 60)}…”)`);
      const a = F.crux(cruxN++);
      if (a.chip) await clickChip(page, f, 'crux', a.chip); else await sendText(page, f, 'crux', a.text);
      mark(f, 'crux', true);
      continue;
    }
    if (d.stage === 'summary') {
      const quoted = await page.$$eval('#dock .sum blockquote.said', (q) => q.map((x) => x.textContent));
      if (F.goal && !quoted.includes(F.goal)) mark(f, 'summary', false, 'the summary does not quote the aim verbatim');
      if (!d.chips.some((c) => c.choice === 'ok')) { mark(f, 'summary', false, 'no “Looks right” chip'); return false; }
      await clickChip(page, f, 'summary', 'ok'); mark(f, 'summary', true); continue;
    }
    if (d.stage === 'first_read') {
      if (extras?.atFirstRead) await extras.atFirstRead();
      const before = await S(page);
      await page.fill('#input', F.firstRead);
      await page.click('#send');
      try { await page.waitForFunction(() => document.body.dataset.stage === 'results' && window.__thesismap.results && !document.body.hasAttribute('data-busy'), null, { timeout: 20000 }); await page.waitForTimeout(1200); }
      catch { mark(f, 'seal first read', false, `sealing did not reach the results (stage ${(await S(page)).stage})`); return false; }
      const s = await page.evaluate(() => window.__thesismap.session.first_read);
      mark(f, 'seal first read', s?.locked && s.text === F.firstRead, `first read not locked verbatim: ${JSON.stringify(s)}`);
      void before;
      break;
    }
    const text = { worry: F.worry, worry_more: F.more, past: F.past, grant_size: F.size, budget: F.budget, constraints: F.constraints }[d.stage];
    if (text) { await sendText(page, f, 'conversation', text); continue; }
    if (skip) { await clickChip(page, f, 'conversation', 'skip'); continue; }
    if (d.input) { mark(f, 'conversation', 'warn', `no scripted answer for stage ${d.stage}; typed a short one`); await sendText(page, f, 'conversation', 'Not sure.'); continue; }
    mark(f, 'conversation', false, `dead end at stage ${d.stage}: no input, no chips`);
    return false;
  }
  if (F.skipper || F.name.startsWith('F3')) mark(f, 'conversation', true);
  if (F.name.startsWith('F3')) mark(f, 'pushback', pushN > 0, 'no pushback shown although the funder disagreed at every crux');
  if (F.name.startsWith('F1')) mark(f, 'conversation', true);
  return true;
}

async function openOptionN(page, f, n) {
  // first from the map, the rest from the Shortlist list
  if (n === 0) {
    await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(500);
    if (!(await clickVisible(page, '#canvas .node.option'))) { mark(f, 'open 3 options', false, 'no option node is on screen after fit'); return null; }
  } else {
    if ((await page.getAttribute('#btn-shortlist', 'aria-expanded')) !== 'true' || !(await page.$('.sl-row'))) {
      if (await page.$('#pn-back')) await page.click('#pn-back'); else await page.click('#btn-shortlist');
    }
    await page.waitForSelector('.sl-row', { timeout: 5000 });
    // the gate-failed close matches sit in a closed “Failed (n)” list under the shortlist
    const done0 = await page.evaluate(() => Object.keys(window.__thesismap.decisions));
    const visibleIds = async () => { const out = []; for (const r of await page.locator('.sl-row').all()) if (await r.isVisible()) out.push(await r.getAttribute('data-oid')); return out; };
    const open = (await visibleIds()).filter((id) => !done0.includes(id)).length;
    if (!open && await page.$('details.sl-failed summary')) {
      for (let k = 0; k < 4; k++) {
        if (await page.$('details.sl-failed[open]')) break;
        await page.click('details.sl-failed summary');
        await page.waitForTimeout(600);
      }
    }
    const ids = await visibleIds();
    const done = await page.evaluate(() => Object.keys(window.__thesismap.decisions));
    const pick = ids.find((id) => !done.includes(id));
    if (!pick) { mark(f, 'open 3 options', false, 'the shortlist has fewer than three options'); return null; }
    await page.click(`.sl-row[data-oid="${pick}"]`);
  }
  try { await page.waitForSelector('#panel .opt-sheet', { timeout: 5000 }); } catch { mark(f, 'open 3 options', false, `option ${n + 1} did not open a sheet`); return null; }
  await page.waitForTimeout(250);
  const order = await page.$$eval('.opt-sheet .sec h3', (hs) => hs.map((h) => h.textContent));
  if (!/Quality gate/i.test(order[0] || '') || !/Fit/.test(order[1] || '')) mark(f, 'open 3 options', false, `gate must come before fit, sheet sections are: ${order.slice(0, 3).join(' | ')}`);
  mark(f, 'open 3 options', true);
  return page.evaluate(() => window.__thesismap.panel?.id);
}
async function decide(page, f, kind, amount) {
  const id = await page.evaluate(() => window.__thesismap.panel?.id);
  if (amount) await page.fill('.opt-sheet .amt', amount);
  await page.click(`.opt-sheet [data-decide="${kind}"]`);
  try { await page.waitForFunction(([id, kind]) => window.__thesismap.decisions[id]?.decision === kind, [id, kind], { timeout: 5000 }); }
  catch { mark(f, 'fund / maybe / pass', false, `${kind} was not recorded`); return; }
  await page.waitForTimeout(250);
  const shown = await page.$eval('.opt-sheet .decided', (e) => e.textContent).catch(() => '');
  if (!shown.includes(kind)) mark(f, 'fund / maybe / pass', false, `sheet does not show the ${kind} decision (got “${shown}”)`);
  const act = await active(page);
  if (act === 'body') mark(f, 'keyboard', false, `focus lost to <body> after recording ${kind}`);
  mark(f, 'fund / maybe / pass', true);
  return id;
}

async function exportLog(page, f, expectN, firstRead) {
  await page.click('#btn-log');
  await page.waitForSelector('#export-session', { timeout: 8000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#export-session')]);
  const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const s = j.session || j;
  const kinds = (s.decisions || []).map((d) => d.decision).sort().join(',');
  const want = ['fund', 'maybe', 'pass'].slice(0, expectN).sort().join(',');
  mark(f, 'export log', kinds === want, `exported decisions are [${kinds}], expected [${want}]`);
  const fund = (s.decisions || []).find((d) => d.decision === 'fund');
  if (expectN) mark(f, 'export log', fund?.amount === 40000, `the fund decision's amount in the export is ${fund?.amount}, expected 40000 (typed “40k”)`);
  const maybe = (s.decisions || []).find((d) => d.decision === 'maybe');
  if (expectN > 1) mark(f, 'export log', maybe?.amount === 15000, `the maybe decision's amount in the export is ${maybe?.amount}, expected 15000`);
  mark(f, 'export log', s.first_read?.locked && s.first_read.text === firstRead, `the export has no locked first read in the funder's words: ${JSON.stringify(s.first_read)}`);
  await page.keyboard.press('Escape');
  return s.id;
}

async function newAndResume(page, f, oldId, nDec) {
  await page.click('#btn-new');
  try { await page.waitForFunction((old) => window.__thesismap.session?.id !== old && document.body.dataset.stage === 'goal', oldId, { timeout: 8000 }); await page.waitForFunction(() => !document.querySelector('#canvas .node.option'), null, { timeout: 4000 }).catch(() => {}); }
  catch { mark(f, 'new session', false, '#btn-new did not start a fresh session'); return; }
  await page.waitForTimeout(300);
  const leftovers = await page.evaluate(() => ({ opts: document.querySelectorAll('#canvas .node.option').length, panel: document.querySelector('#panel').dataset.open, sl: !document.querySelector('#btn-shortlist').hidden }));
  mark(f, 'new session', leftovers.opts === 0 && leftovers.panel !== 'true' && !leftovers.sl, `old results linger after New: ${JSON.stringify(leftovers)}`);
  mark(f, 'new session', (await active(page)) === '#input', `focus after New is ${await active(page)}, expected the textarea`);
  // resume from the decision log
  await page.click('#btn-log');
  const btn = await page.waitForSelector(`#railpanel [data-open="${oldId}"]`, { timeout: 6000 }).catch(() => null);
  if (!btn) mark(f, 'resume (log)', false, `the decision log has no “Open on the map” for ${oldId}`);
  else {
    await btn.click();
    try {
      await page.waitForFunction((old) => window.__thesismap.session?.id === old && document.body.dataset.stage === 'results' && window.__thesismap.results, oldId, { timeout: 10000 });
      const n = await page.evaluate(() => Object.keys(window.__thesismap.decisions).length);
      mark(f, 'resume (log)', n === nDec, `resumed session shows ${n} decisions, expected ${nDec}`);
    } catch { mark(f, 'resume (log)', false, 'Open on the map did not bring back the results'); }
  }
  // resume by URL
  await page.click('#btn-new');
  await page.waitForFunction((old) => window.__thesismap.session?.id !== old, oldId);
  await page.goto(`${BASE}/?session=${oldId}`);
  await ready(page);
  const s = await S(page);
  const n = await page.evaluate(() => Object.keys(window.__thesismap.decisions).length);
  mark(f, 'resume (?session=)', s?.id === oldId && s.stage === 'results' && n === nDec, `?session= gave ${JSON.stringify({ id: s?.id, stage: s?.stage, decisions: n })}`);
  // a new session started from a ?session= page must survive a reload
  await page.click('#btn-new');
  await page.waitForFunction((old) => window.__thesismap.session?.id !== old && document.body.dataset.stage === 'goal', oldId);
  const fresh = (await S(page)).id;
  await sendText(page, f, 'new session', 'A new aim, typed after pressing New.');
  await page.reload();
  await ready(page);
  const back = await S(page);
  mark(f, 'new session', back?.id === fresh, `after New from ${page.url().replace(BASE, '')} and one answer, a reload reopens ${back?.id === oldId ? 'the OLD session' : back?.id} instead of the new one (${fresh}): the address bar still says ?session=${oldId}`);
}

// ------------------------------------------------------------------ extra checks (funder one)
function extrasFor(page, f) {
  const done = new Set();
  return {
    async beforeStage(d) {
      if (d.stage === 'goal' && !done.has('kbd')) {
        done.add('kbd');
        const a = await active(page);
        mark(f, 'keyboard', a === '#input', `on load focus is on ${a}, expected the textarea`);
        // Tab order from the top of the page
        await page.click('.brand-name'); // a plain spot at the top: Tab starts from here
        const order = [];
        for (let i = 0; i < 16; i++) { await page.keyboard.press('Tab'); order.push(await active(page)); }
        results._tabOrder = order;
        const iIn = order.indexOf('#input');
        if (iIn < 0) mark(f, 'keyboard', 'warn', `the textarea is not reached within 16 Tabs from the top: ${order.join(' → ')}`);
        const vis = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none'; });
        if (!vis) mark(f, 'keyboard', 'warn', `no visible focus ring on ${order.at(-1)}`);
        // the skip link should take a keyboard user to the question
        await page.focus('a.skip');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        const afterSkip = await active(page);
        if (afterSkip !== '#input') mark(f, 'keyboard', 'warn', `skip link then Tab lands on ${afterSkip}, not the answer box`);
        await page.focus('#input');
      }
      if (d.stage === 'worry' && !done.has('reload-mid')) {
        done.add('reload-mid');
        const draft = 'Half-typed: a model that hides';
        await page.fill('#input', draft);
        const words = await page.locator('#canvas .node.word').count();
        await page.reload();
        await ready(page);
        const d2 = await dockInfo(page);
        mark(f, 'reload mid-conversation', d2.stage === 'worry' && d2.lead === d.lead, `after reload the question changed: ${d2.stage} “${d2.lead.slice(0, 60)}”`);
        const words2 = await page.locator('#canvas .node.word').count();
        mark(f, 'reload mid-conversation', words2 >= words && words2 > 0, `the map lost the funder's words on reload (${words} → ${words2})`);
        const v = await page.inputValue('#input').catch(() => '');
        if (v !== draft) mark(f, 'reload mid-conversation', 'warn', `typed-but-unsent text is lost on reload (textarea now “${v}”)`);
        await page.fill('#input', '');
      }
    },
  };
}

async function auditControls(page, f) {
  // Every button in the top bar, rail, dock, zoom controls and the open sheet should do something visible.
  await page.evaluate(() => { window.__mut = 0; new MutationObserver((m) => { window.__mut += m.length; }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); });
  const dead = [];
  const tryClick = async (sel, label, after) => {
    const el = await page.$(sel);
    if (!el || !(await el.isVisible())) return;
    await page.evaluate(() => { window.__mut = 0; });
    const dl = page.waitForEvent('download', { timeout: 700 }).then(() => true).catch(() => false);
    await el.click({ timeout: 3000 }).catch(() => dead.push(`${label} (not clickable)`));
    await page.waitForTimeout(450);
    const m = await page.evaluate(() => window.__mut);
    const got = await dl;
    if (!m && !got) dead.push(label);
    if (after) await after();
  };
  await tryClick('#topstat', 'top bar #topstat', () => page.keyboard.press('Escape'));
  for (const lens of ['routes', 'money', 'evidence', 'gaps', 'decisions', 'routes']) await tryClick(`.lens-btn[data-lens="${lens}"]`, `lens ${lens}`);
  await page.keyboard.press('Escape');
  await tryClick('#btn-transcript', 'top bar Transcript');
  await tryClick('#btn-transcript', 'top bar Transcript (close)');
  await tryClick('#btn-shortlist', 'top bar Shortlist');
  await tryClick('#pn-close', 'panel close');
  for (const r of ['data', 'eval', 'log']) await tryClick(`#btn-${r}`, `rail ${r}`);
  await tryClick('#rp-close', 'rail panel close');
  await tryClick('.rail-btn[data-rail="map"]', 'rail Map (with nothing open)');
  await tryClick('#btn-theme', 'rail Theme');
  await tryClick('#btn-theme', 'rail Theme (2)');
  await tryClick('#btn-theme', 'rail Theme (3)');
  for (const z of ['in', 'out', 'mini', 'mini', 'fit']) await tryClick(`.zoom [data-z="${z}"]`, `zoom ${z}`);
  await tryClick('.zoom [data-z="keys"]', 'zoom ?', async () => { if (await page.$('#keys[open]')) await page.click('#keys button'); });
  // option sheet buttons
  if (await clickVisible(page, '#canvas .node.option')) {
    await page.waitForSelector('.opt-sheet');
    const btns = await page.$$eval('#panel button, #panel a[href]', (bs) => bs.map((b, i) => ({ i, id: b.id, t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30), dec: b.dataset.decide || '', ext: b.tagName === 'A' && !b.href.startsWith(location.origin) })));
    for (const b of btns) {
      if (b.dec || b.id === 'run-research' || b.ext || b.id === 'pn-close') continue; // decisions tested above; research is slow; external links leave
      await tryClick(`:is(#panel button, #panel a[href]) >> nth=${b.i}`, `option sheet “${b.t || b.id}”`);
      if (!(await page.$('.opt-sheet'))) break; // something navigated away from the sheet
    }
  }
  await page.keyboard.press('Escape');
  // a step sheet: the what-if flip
  await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(400);
  if (await clickVisible(page, '#canvas .node.step')) {
    await page.waitForSelector('#panel[data-open="true"]');
    await tryClick('#flip-btn', 'step sheet what-if', async () => { if (await page.$('#wi-off')) await page.click('#wi-off'); });
    await page.keyboard.press('Escape');
  }
  results._dead = dead;
  if (dead.length) mark(f, 'every control does something', 'warn', `no visible effect: ${dead.join('; ')}`);
  else mark(f, 'every control does something', true);
}

async function fitCheck(page, f) {
  await page.keyboard.press('Escape');
  await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(800);
  const base = await onScreen(page);
  if (base.visible < base.total) { // a tall map is fitted to its width; pressing Fit again shows the whole map
    await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(800);
    const whole = await onScreen(page);
    mark(f, 'fit after panning', whole.visible === whole.total, `pressing Fit twice leaves ${whole.total - whole.visible} of ${whole.total} map places off screen`);
    await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(800);
  }
  const box = await page.$eval('#canvas', (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  // mouse: drag far towards the top-right, several times, starting on empty background low on the left
  for (let i = 0; i < 6; i++) {
    const sx = box.x + 140, sy = box.y + box.h - 30; // clear of the zoom controls in the bottom-left corner
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(sx + box.w - 200, sy - box.h + 120, { steps: 8 });
    await page.mouse.up();
  }
  const dragged = await onScreen(page);
  if (!dragged.visible) mark(f, 'fit after panning', 'warn', `dragging can leave no map place on screen at all (only an empty strip of the map stays): ${dragged.transform}`);
  await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(800);
  const fit1 = await onScreen(page);
  mark(f, 'fit after panning', fit1.transform === base.transform && fit1.visible === base.visible, `fit after a mouse drag gives ${fit1.transform} (${fit1.visible} on screen), not the fitted view ${base.transform} (${base.visible})`);
  // wheel: scroll far in both directions, then zoom with Ctrl+wheel
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(4000, 4000);
  await page.waitForTimeout(200);
  const wheeled = await onScreen(page);
  if (!wheeled.visible) mark(f, 'fit after panning', 'warn', `the wheel can leave no map place on screen: ${wheeled.transform}`);
  await page.keyboard.down('Control'); for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -2000); await page.keyboard.up('Control');
  await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(800);
  const fit2 = await onScreen(page);
  mark(f, 'fit after panning', fit2.transform === base.transform, `fit after wheel pan and zoom gives ${fit2.transform}, not the fitted view ${base.transform}`);
}

async function keyboardResults(page, f) {
  // open an option with the keyboard, close it with Escape, and see where focus lands
  await page.click('.zoom [data-z="fit"]'); await page.waitForTimeout(400);
  await page.focus('#canvas');
  let reached = null;
  for (let i = 0; i < 60 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => document.activeElement?.closest?.('.node.option')?.dataset.id || null); }
  if (!reached) { mark(f, 'keyboard', false, 'Tab from the map never reaches an option node'); return; }
  await page.keyboard.press('Enter');
  const opened = await page.waitForSelector('#panel .opt-sheet', { timeout: 3000 }).catch(() => null);
  mark(f, 'keyboard', !!opened, 'Enter on a focused option node does not open its sheet');
  const inSheet = await active(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closed = (await page.getAttribute('#panel', 'data-open')) !== 'true';
  mark(f, 'keyboard', closed, 'Escape does not close the option sheet');
  const back = await active(page);
  mark(f, 'keyboard', back !== 'body', `after Escape focus is lost to <body> (in sheet it was ${inSheet})`);
  await page.click('#btn-log'); await page.waitForSelector('#railpanel[data-open="true"]');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  mark(f, 'keyboard', (await page.getAttribute('#railpanel', 'data-open')) !== 'true', 'Escape does not close the decision log');
  const afterRail = await active(page);
  if (afterRail === 'body') mark(f, 'keyboard', 'warn', 'after Escape on a rail panel focus falls to <body>');
}

async function reloadOnResults(page, f) {
  // open the fund decision's sheet, reload, and see what comes back
  const fundId = await page.evaluate(() => Object.values(window.__thesismap.decisions).find((d) => d.decision === 'fund')?.opportunity_id);
  await page.evaluate((id) => document.querySelector(`.sl-row[data-oid="${id}"]`) ? null : null, fundId);
  await page.click('#btn-shortlist').catch(() => {});
  await page.waitForSelector(`.sl-row[data-oid="${fundId}"]`, { timeout: 4000 }).catch(() => {});
  await page.click(`.sl-row[data-oid="${fundId}"]`).catch(() => {});
  await page.waitForSelector('.opt-sheet', { timeout: 4000 }).catch(() => {});
  await page.reload();
  await ready(page);
  await page.waitForSelector('#canvas .node.option', { timeout: 8000 }).catch(() => {});
  const st = await page.evaluate(() => ({ stage: document.body.dataset.stage, opts: document.querySelectorAll('#canvas .node.option').length, dec: Object.keys(window.__thesismap.decisions).length, panel: document.querySelector('#panel').dataset.open, sl: !document.querySelector('#btn-shortlist').hidden }));
  mark(f, 'reload on results', st.stage === 'results' && st.opts > 0 && st.dec === 3 && st.sl, `after reload: ${JSON.stringify(st)}`);
  if (st.panel !== 'true') mark(f, 'reload on results', 'warn', 'the open option sheet is not restored after a reload (panel closed)');
}

// ------------------------------------------------------------------ run one funder
async function runFunder(browser, F, i) {
  const f = F.name;
  // hosted conditions: HTTP Basic auth when THESISMAP_PASSWORD is set (any user name)
  const auth = process.env.THESISMAP_PASSWORD ? { httpCredentials: { username: 'alex', password: process.env.THESISMAP_PASSWORD } } : {};
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: i === 2 ? 'dark' : 'light', acceptDownloads: true, ...auth });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  watch(page, f);
  const t0 = Date.now();
  try {
    await page.goto(BASE);
    await ready(page);
    const extras = i === 0 ? extrasFor(page, f) : null;
    if (i === 0) {
      // keyboard only for the first answer: Enter submits, focus stays in the textarea
      extras.afterGoal = async () => {
        const a = await active(page);
        mark(f, 'keyboard', a === '#input', `after sending with Enter focus is on ${a}, expected the textarea`);
      };
    }
    const ok = await converse(page, F, extras);
    if (!ok) throw new Error('conversation did not finish');
    await page.waitForTimeout(600);
    const nOpt = await page.locator('#canvas .node.option').count();
    const lists = await page.evaluate(() => ({ shortlist: window.__thesismap.results.shortlist.length, close: window.__thesismap.results.gate_failed_close.length, fallback: window.__thesismap.results.fallback_used }));
    const said = await page.evaluate(() => [...document.querySelectorAll('#canvas .node.gap, #canvas .node.terminal, .toast, #routestrip, #intro')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ').slice(0, 200));
    mark(f, 'results', nOpt >= 3, `only ${nOpt} options on the map (shortlist ${lists.shortlist}, closest gate-failed ${lists.close}, fallback_used ${lists.fallback}); the page says: “${said}”`);
    F.expectDecisions = nOpt >= 3 ? 3 : 0;
    const fr = await page.locator('#canvas .node.firstread').count();
    mark(f, 'results', fr > 0, 'the sealed first read is not on the map');
    const kinds = [['fund', '40k'], ['maybe', '15000'], ['pass', '']];
    for (let n = 0; n < F.expectDecisions; n++) {
      const id = await openOptionN(page, f, n);
      if (!id) break;
      await decide(page, f, ...kinds[n]);
    }
    if (i === 0) { await keyboardResults(page, f); await reloadOnResults(page, f); }
    const id = await exportLog(page, f, F.expectDecisions, F.firstRead);
    if (i === 0) { await fitCheck(page, f); await auditControls(page, f); }
    await newAndResume(page, f, id, F.expectDecisions);
  } catch (e) {
    mark(f, 'run', false, `stopped: ${e.message.split('\n')[0]}`);
    if (process.env.DEBUG) console.log(e.stack);
    const shotPath = path.join(os.tmpdir(), `hand-test-fail-${i + 1}.png`);
    await page.screenshot({ path: shotPath }).then(() => log(`${f}: screenshot at ${shotPath}`)).catch(() => {});
  }
  log(`${f}: ${Math.round((Date.now() - t0) / 1000)} s`);
  await ctx.close();
}

const browser = await chromium.launch({ headless: !process.env.HEADED });
const t0 = Date.now();
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null; // ONLY=1,3 runs those funders
await Promise.all(FUNDERS.map((F, i) => (!ONLY || ONLY.includes(i + 1) ? runFunder(browser, F, i) : null)));
await browser.close();

const steps = ['conversation', 'threat models', 'rejected a threat model', 'crux', 'pushback', 'summary', 'seal first read', 'results', 'open 3 options', 'fund / maybe / pass', 'export log', 'new session', 'resume (log)', 'resume (?session=)', 'keyboard', 'reload mid-conversation', 'reload on results', 'fit after panning', 'every control does something'];
log(`\n${'step'.padEnd(30)}${FUNDERS.map((F) => F.name.padEnd(20)).join('')}`);
for (const s of steps) log(`${s.padEnd(30)}${FUNDERS.map((F) => (results[F.name]?.[s] || '—').padEnd(20)).join('')}`);
if (results._tabOrder) log(`\nTab order from the top: ${results._tabOrder.join(' → ')}`);
if (warnings.length) { log(`\n${warnings.length} warning(s):`); for (const w of warnings) log(`  - ${w}`); }
log(`\nDone in ${Math.round((Date.now() - t0) / 1000)} s.`);
if (problems.length) { log(`\n${problems.length} problem(s):`); for (const p of problems) log(`  - ${p}`); process.exit(1); }
log('No problems.');
