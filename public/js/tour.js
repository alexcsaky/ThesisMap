// Guided demo layer: a spotlight on one region, a short caption beside it, and a control bar.
// Used only while the demo runs; nothing here touches the product's screens.
//
// Beats are shown with `await tour.beat({ id, sel, caption, ... })`. In Auto, a beat holds for a dwell scaled to its
// caption; in Step it waits for Next (button, right arrow or Space). Back re-shows earlier beats without undoing
// anything; Next walks forward again and, at the live beat, lets the demo continue. Escape leaves the demo.
import { $, store, sleep } from './util.js';
import { icon } from './icons.js';

const MODE_KEY = 'thesismap.demoMode';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const speed = () => { const v = Number(store.get('thesismap.demoSpeed')); return v > 0 ? v : 1; };

let root = null, hole = null, cap = null, bar = null, live = null, raf = 0;
let beats = [];          // every beat shown so far, in order
let view = -1;           // the beat on screen (may be behind the live one after Back)
let total = 0;           // beats planned, for the dots
let mode = store.get(MODE_KEY) === 'step' ? 'step' : 'auto';
let paused = false, busy = false, onExit = null, release = null, current = null;
const listeners = [];

export const tourMode = () => mode;
export const tourActive = () => !!root;

export function startTour({ beats: n, exit }) {
  endTour();
  total = n; beats = []; view = -1; paused = false; busy = false; onExit = exit;
  root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = `
    <div class="tour-scrim" aria-hidden="true"></div>
    <div class="tour-hole" aria-hidden="true"></div>
    <div class="tour-cap" role="note" hidden><p class="tour-cap-t"></p><span class="tour-cap-n"></span></div>
    <div class="sr-only" aria-live="polite" id="tour-live"></div>
    <div class="tour-bar" role="toolbar" aria-label="Demo controls">
      <button type="button" class="tour-btn" data-t="back" aria-label="Previous beat" title="Back (←)">${icon('chevronLeft')}</button>
      <button type="button" class="tour-btn tour-play" data-t="play" aria-label="Pause" title="Pause (Space)">${icon('pause')}</button>
      <button type="button" class="tour-btn" data-t="next" aria-label="Next beat" title="Next (→)">${icon('chevronRight')}</button>
      <ol class="tour-dots" aria-label="Beats"></ol>
      <span class="tour-wait" hidden title="Waiting for the reply">${icon('refresh')}</span>
      <div class="seg tour-mode" role="group" aria-label="Pace">
        <button type="button" data-m="auto" aria-pressed="${mode === 'auto'}" title="Moves on by itself">Auto</button>
        <button type="button" data-m="step" aria-pressed="${mode === 'step'}" title="Waits for Next">Step</button>
      </div>
      <button type="button" class="tour-btn" data-t="exit" aria-label="Leave the demo" title="Leave the demo (Esc)">${icon('x')}</button>
    </div>`;
  document.body.appendChild(root);
  document.documentElement.classList.add('touring');
  hole = $('.tour-hole', root); cap = $('.tour-cap', root); bar = $('.tour-bar', root); live = $('#tour-live', root);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { setMode(b.dataset.m); return; }
    ({ back, next, play: togglePause, exit: () => onExit?.() })[b.dataset.t]?.();
  });
  on(document, 'keydown', onKey);
  on(window, 'resize', place);
  on(window, 'scroll', place, true);
  drawDots(); drawPlay();
  loop();
  // Keyboard users start on the controls, not on the top bar's Stop button (Space there would end the demo).
  requestAnimationFrame(() => $('[data-t="play"]', root)?.focus({ preventScroll: true }));
}

export function endTour() {
  cancelAnimationFrame(raf);
  listeners.splice(0).forEach(([t, ev, fn, c]) => t.removeEventListener(ev, fn, c));
  root?.remove(); root = null; current = null;
  document.documentElement.classList.remove('touring');
  delete document.documentElement.dataset.tourBeat;
  delete document.documentElement.dataset.tourId;
  if (release) { const r = release; release = null; r(); }
}

function on(t, ev, fn, c = false) { t.addEventListener(ev, fn, c); listeners.push([t, ev, fn, c]); }

function setMode(m) {
  mode = m; store.set(MODE_KEY, m);
  root?.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  if (m === 'step') paused = false;
  drawPlay();
  // Switching to Auto at the live beat starts its dwell.
  if (m === 'auto' && release && view === beats.length - 1) autoDwell(view);
}
function togglePause() {
  if (mode === 'step') { next(); return; }
  paused = !paused; drawPlay();
}
function drawPlay() {
  const b = root && $('[data-t="play"]', root); if (!b) return;
  const showPlay = mode === 'step' || paused;
  b.innerHTML = icon(showPlay ? 'play' : 'pause');
  const label = mode === 'step' ? 'Next' : paused ? 'Resume' : 'Pause';
  b.setAttribute('aria-label', label); b.title = `${label} (Space)`;
  bar?.classList.toggle('is-paused', paused);
}
function drawDots() {
  const ol = root && $('.tour-dots', root); if (!ol) return;
  ol.innerHTML = Array.from({ length: total }, (_, i) => `<li class="${i < view ? 'done' : i === view ? 'on' : ''}"${i === view ? ' aria-current="step"' : ''}><span class="sr-only">Beat ${i + 1} of ${total}</span></li>`).join('');
}
export function setWaiting(on_) { busy = on_; const w = root && $('.tour-wait', root); if (w) w.hidden = !on_; }

function onKey(e) {
  if (!root || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target;
  if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  if (e.key === 'Escape') { e.preventDefault(); onExit?.(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  else if (e.key === ' ' && !(t?.closest?.('button,a,summary') && !t.closest('.tour-bar'))) { e.preventDefault(); togglePause(); }
}

// ---------- beats ----------
/** Show a beat and resolve when the demo may move on (dwell in Auto, Next in Step). */
export async function beat(def) {
  if (!root) return;
  // The live beat goes to its screen only while the viewer is with it; if they have gone Back, it waits for them.
  const withViewer = () => view >= beats.length - 1;
  let el = await waitFor(def, 240000, null, withViewer);
  if (!root) return;
  if (def.settle) { await sleep(def.settle); el = await waitFor(def, 240000, null, withViewer); if (!root) return; }
  // Remember where the beat was shown, so Back can return to it from another screen.
  // A caption may be computed from the data on screen (figures are never typed into the script).
  const caption = typeof def.caption === 'function' ? def.caption() : def.caption;
  // If the viewer has gone Back while this beat was arriving, it waits for them: Next walks forward to it.
  const behind = view < beats.length - 1;
  beats.push({ ...def, caption, route: def.route || location.hash });
  if (!behind) { view = beats.length - 1; await show(beats[view], el); } else drawDots();
  await new Promise((resolve) => {
    release = resolve;
    if (mode === 'auto' && !behind) autoDwell(view);
  });
}
async function autoDwell(i) {
  const words = String(beats[i]?.caption || '').split(/\s+/).length;
  let left = Math.max(3600, 2000 + words * 400) * speed();
  while (left > 0) {
    await sleep(100);
    if (!root || release == null) return;
    if (view !== beats.length - 1 || mode !== 'auto') return; // Back or Step: wait for Next
    if (!paused) left -= 100;
  }
  if (view === beats.length - 1) done();
}
function done() { if (release) { const r = release; release = null; r(); } }
function next() {
  if (!root) return;
  if (view < beats.length - 1) { view++; show(beats[view]); if (view === beats.length - 1 && mode === 'auto' && !paused && release) autoDwell(view); return; }
  // At the live beat while the demo is still on its way to the next one (a reply is coming): never swallow the press,
  // show that it is waiting. The next beat appears by itself when its region is ready.
  if (!release) { nudgeWaiting(); return; }
  done();
}
function back() {
  if (!root || view <= 0) return;
  view--; show(beats[view]);
}
function nudgeWaiting() {
  const w = root && $('.tour-wait', root); if (!w) return;
  w.hidden = false; w.classList.remove('nudge'); void w.offsetWidth; w.classList.add('nudge');
  live.textContent = 'Waiting for the reply';
  setTimeout(() => { if (root && !busy) w.hidden = true; }, 1600);
}

/** Wait until the beat's region exists and has a size (the reply has rendered), however long Claude takes. */
async function waitFor(def, timeout = 240000, stale = null, mayNavigate = () => true) {
  const t0 = Date.now();
  for (;;) {
    if (!root || stale?.()) return null;
    if (def.route && mayNavigate() && !location.hash.startsWith(def.route.split('?')[0])) { location.hash = def.route; await sleep(300); }
    def.prepare?.();
    const el = find(def);
    if (el && el.getClientRects().length) { setWaiting(false); return el; }
    if (Date.now() - t0 > 800) setWaiting(true);
    if (Date.now() - t0 > timeout) throw new Error('The demo could not find the next step');
    await sleep(150);
  }
}
function find(def) {
  const all = [...document.querySelectorAll(def.sel)].filter((x) => x.getClientRects().length);
  return def.first ? all[0] : all.at(-1);
}

async function show(b, el = null) {
  current = b;
  document.documentElement.dataset.tourBeat = String(beats.indexOf(b) + 1);
  document.documentElement.dataset.tourId = b.id || '';
  // The caption and the dots change at once, so a key press always shows; the light follows when the region is there.
  if (!$('.tour-cap-t', cap)) { cap.innerHTML = '<p class="tour-cap-t"></p><span class="tour-cap-n"></span>'; cap.classList.remove('is-end'); root.classList.remove('is-end'); }
  $('.tour-cap-t', cap).textContent = b.caption;
  $('.tour-cap-n', cap).textContent = `${beats.indexOf(b) + 1} / ${total}`;
  cap.hidden = false;
  live.textContent = b.caption;
  drawDots();
  if (!el) {
    // Revisiting: the region may have re-rendered in another form (an answered crux folds). Try the beat's own
    // selector briefly, then its fallback; if neither is there, keep the caption with the light lifted.
    // A revisit gives up as soon as the viewer has moved on, so it never navigates away from a later beat.
    const stale = () => current !== b;
    try { el = await waitFor(b, 2500, stale); } catch { el = null; }
    if (!el && b.backSel && !stale()) { try { el = await waitFor({ ...b, sel: b.backSel }, 1500, stale); } catch { el = null; } if (el) b.sel = b.backSel; }
    setWaiting(false);
  }
  if (!root || current !== b) return;
  if (!el) { root.classList.remove('is-lit'); return; }
  // On a phone the caption is a sheet at the foot, so the region goes to the top of the screen.
  el.scrollIntoView({ block: innerWidth < 700 ? 'start' : (b.block || 'center'), behavior: reduced() ? 'auto' : 'smooth' });
  root.classList.add('is-lit');
  drawDots(); place();
}
/** Between beats the light lifts while the conversation moves on; the last caption stays until the next beat. */
export function lift() {
  if (!root) return;
  root.classList.remove('is-lit');
  current = null;
  cap.classList.add('is-stale');
  setTimeout(() => cap?.classList.remove('is-stale'), 0);
}

// The hole and caption follow the region every frame: scroll, resize, and re-renders that replace the element.
function loop() { place(); raf = requestAnimationFrame(loop); }
function place() {
  if (!root || !current) return;
  const el = find(current);
  if (!el) return;
  const pad = 8, vw = innerWidth, vh = innerHeight, barH = bar.offsetHeight + 24;
  const r = el.getBoundingClientRect();
  // Never light the sticky top bar: the hole starts below it.
  const head = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  const phone = vw < 700;
  if (phone) cap.style.width = `${vw - 32}px`;
  const floor = phone ? vh - barH - (cap.offsetHeight || 80) - 12 : vh - barH;
  const top = Math.max(r.top - pad, head + 4), bottom = Math.min(r.bottom + pad, floor);
  const left = Math.max(r.left - pad, 8), right = Math.min(r.right + pad, vw - 8);
  let holeBottom = bottom;
  // Caption beside the region, never over it: right, left, below, above, then docked in the free strip left of the
  // region (the sidebar column); failing all, docked above the control bar with the hole cut short above it.
  // On a phone it is always a sheet above the bar.
  const gap = 16, minY = head + 8, maxY = vh - barH;
  const fits = (x, y, cw, ch) => x >= 8 && x + cw <= vw - 8 && y >= minY && y + ch <= maxY && (x + cw <= left || x >= right || y + ch <= top || y >= bottom);
  const measure = (cw) => { cap.style.width = `${cw}px`; return cap.offsetHeight || 80; };
  let cx, cy;
  if (phone) { const ch = measure(vw - 32); cx = 16; cy = vh - barH - ch - 8; }
  else {
    let cw = Math.min(360, vw - 32), ch = measure(cw);
    const yBeside = Math.min(Math.max(top, minY), maxY - ch - 8);
    const xUnder = Math.min(Math.max(left, 16), vw - cw - 16);
    const tries = [[right + gap, yBeside], [left - gap - cw, yBeside], [xUnder, bottom + gap], [xUnder, top - gap - ch]];
    const hit = tries.find(([x, y]) => fits(x, y, cw, ch));
    if (hit) [cx, cy] = hit;
    else if (left - gap - 16 >= 200) {
      cw = Math.min(360, left - gap - 16); ch = measure(cw);
      cx = 16; cy = Math.min(Math.max(top, minY), maxY - ch - 8);
    } else {
      cx = vw - cw - 16; cy = maxY - ch - 8;
      holeBottom = Math.min(bottom, cy - 8);
    }
  }
  const h = Math.max(0, holeBottom - top), w = Math.max(0, right - left);
  Object.assign(hole.style, { top: `${top}px`, left: `${left}px`, width: `${w}px`, height: `${h}px` });
  cap.style.transform = `translate(${Math.round(cx)}px, ${Math.round(cy)}px)`;
}
export const tourBeatCount = () => beats.length;

/** The last beat: the dimming lifts and the viewer gets the controls back. */
export function finish({ title, actions }) {
  if (!root) return;
  current = null; view = total - 1;
  document.documentElement.dataset.tourBeat = String(total);
  root.classList.remove('is-lit'); root.classList.add('is-end');
  cap.hidden = false; cap.classList.add('is-end');
  cap.innerHTML = `<p class="tour-cap-t">${title}</p><div class="tour-end-actions">${actions.map((a, i) => `<button type="button" class="btn${a.primary ? ' primary' : ''}" data-a="${i}">${a.label}</button>`).join('')}</div>`;
  actions.forEach((a, i) => cap.querySelector(`[data-a="${i}"]`).addEventListener('click', a.run));
  live.textContent = title;
  drawDots();
  const vw = innerWidth, vh = innerHeight, cw = Math.min(360, vw - 32), barH = bar.offsetHeight + 24;
  cap.style.width = `${cw}px`;
  cap.style.transform = `translate(${Math.round((vw - cw) / 2)}px, ${Math.round(vh - barH - cap.offsetHeight - 16)}px)`;
  cap.querySelector('button')?.focus();
}
