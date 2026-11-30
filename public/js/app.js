// ThesisMap C2, "The Brief". Plain ES modules, no build step. Entry: router, masthead, colophon.
import { $, $$, esc, store, fmtDateTime } from './util.js';
import { state, loadStatus, loadLibrary } from './state.js';
import { renderInterview, newInterview, playDemo, stopDemo } from './interview.js';
import { renderBrief } from './brief.js';
import { renderShelf } from './shelf.js';
import { renderData } from './data.js';
import { renderEvaluation } from './evaluation.js';

const main = $('#main');

export function navigate(path, { replace = false, hash = '' } = {}) {
  const url = path + (hash ? `#${hash}` : '');
  if (replace) history.replaceState({}, '', url); else history.pushState({}, '', url);
  return route({ force: true });
}
window.__navigate = navigate;

let lastPath = null;
let navSeq = 0;
async function route({ force = false } = {}) {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  // A change of #fragment only (contents links, notes, back to an anchor) scrolls; it never rebuilds the page.
  if (!force && path === lastPath) {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h) document.getElementById(h)?.scrollIntoView();
    return;
  }
  lastPath = path;
  main.dataset.nav = String(++navSeq);
  if (state.demo && path !== `/interview/${state.session?.id}`) stopDemo();
  const [, a, rawB, ...extra] = path.split('/');
  // The id is a path segment: decode it once here (the views encode it again for the API).
  let b = rawB;
  try { b = rawB && decodeURIComponent(rawB); } catch { b = null; }
  const known = { interview: 2, brief: 2, shelf: 1, data: 1, evaluation: 1 };
  const wellFormed = !a || (known[a] && (known[a] === 2 ? b && !extra.length : rawB === undefined));
  $$('.mast-nav [data-route]').forEach((el) => { if (el.dataset.route === a) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
  document.body.dataset.view = a || 'home';
  document.body.classList.remove('sheet-open');
  const rh = document.getElementById('running-head'); if (rh) rh.textContent = '';
  document.title = { interview: 'Interview · ThesisMap', shelf: 'Your shelf · ThesisMap', data: 'Your data and connections · ThesisMap', evaluation: 'Evaluation · ThesisMap' }[a] || 'ThesisMap';
  window.scrollTo({ top: 0 });
  try {
    if (a && !wellFormed) return notFoundPage();
    if (a === 'interview' && b) return await renderInterview(main, b);
    if (a === 'brief' && b) return await renderBrief(main, b);
    if (a === 'shelf') return await renderShelf(main);
    if (a === 'data') return await renderData(main);
    if (a === 'evaluation') return await renderEvaluation(main);
    if (a) return notFoundPage();
    // Home: continue the last brief, or begin a new interview.
    const id = store.get('thesismap.session');
    if (id) {
      try {
        const s = await (await fetch(`/api/sessions/${encodeURIComponent(id)}`)).json();
        if (s && s.id) return navigate(s.stage === 'results' ? `/brief/${s.id}` : `/interview/${s.id}`, { replace: true });
      } catch { /* fall through */ }
    }
    return newInterview();
  } catch (e) {
    console.warn(e);
    main.innerHTML = `<div class="companion view-in"><p class="kicker">Something went wrong</p><h1 class="doc-title">This page could not be opened</h1><p>${esc(e.message)}</p><p><a href="/shelf" data-nav>Back to the shelf</a></p></div>`;
  }
}

function notFoundPage() {
  main.innerHTML = `<div class="companion view-in"><p class="kicker">Not found</p><h1 class="doc-title">There is no page here</h1><p>That address is not part of ThesisMap. <a href="/shelf" data-nav>See your shelf</a> or begin a new brief.</p></div>`;
  document.title = 'Not found · ThesisMap';
}

// In-app links: <a data-nav href="/...">
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-nav]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin) return;
  e.preventDefault();
  if (state.demo && !u.pathname.startsWith('/interview')) stopDemo();
  navigate(u.pathname, { hash: u.hash.slice(1) });
});
window.addEventListener('popstate', () => route());

$('#btn-new').addEventListener('click', () => { stopDemo(); newInterview(); });
$('#btn-demo').addEventListener('click', () => playDemo());

// Theme: follows the system unless chosen; the choice is remembered per browser.
function currentTheme() { return document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
function syncThemeBtn() { const t = currentTheme(); $('#btn-theme').setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); }
$('#btn-theme').addEventListener('click', () => { const next = currentTheme() === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = next; store.set('thesismap.theme', next); syncThemeBtn(); });
syncThemeBtn();

export function renderColophon() {
  const s = state.status;
  if (!s) return;
  const src = s.data.sources || {};
  $('#colophon').innerHTML = `
    <span><b>ThesisMap</b> · a decision tool for AI safety funders</span>
    <span class="on">${esc(s.data.count)} open funding asks: Manifund ${esc(src.manifund?.count ?? 0)}, grantmaking.ai ${esc(src.grantmaking_ai?.count ?? 0)}${(() => { const dup = (Number(src.manifund?.count) || 0) + (Number(src.grantmaking_ai?.count) || 0) - (Number(s.data.count) || 0); return dup > 0 ? `, less ${esc(dup)} listed on both` : ''; })()}; fetched ${esc(fmtDateTime(s.data.generated_at))}</span>
    <span class="on">${esc(s.library.templates)} threat models, ${esc(s.library.interventions)} kinds of work</span>
    <span class="${s.llm.enabled ? 'on' : 'off'}" title="${esc(s.llm.reason || s.llm.model || '')}">Claude ${s.llm.enabled ? 'on' : 'off: rules and public records only'}</span>
    <span class="${s.reliability.configured ? 'on' : 'off'}" title="${esc(s.reliability.note)}">Reliability API ${s.reliability.configured ? 'connected' : 'not connected'}</span>
    <span class="${s.private.applications || s.private.talent ? 'on' : 'off'}">Your data: ${esc(s.private.applications)} applications, ${esc(s.private.talent)} people · kept on this machine</span>`;
}

(async () => {
  try {
    await Promise.all([loadStatus(), loadLibrary()]);
  } catch (e) {
    main.innerHTML = `<div class="companion view-in"><p class="kicker">Not connected</p><h1 class="doc-title">ThesisMap cannot reach its server</h1><p>The page loaded, but the data behind it did not (${esc(e.message)}). Check that the server is running, then <a href="">reload</a>.</p></div>`;
    return;
  }
  renderColophon();
  await route();
})();

// Printing: browsers without ::details-content print closed <details> bodies empty, so open those the print
// edition shows (claims that could not be checked) for the print, and restore them afterwards.
let openedForPrint = [];
addEventListener('beforeprint', () => { openedForPrint = [...document.querySelectorAll('.cl-unchecked details:not([open])')]; openedForPrint.forEach((d) => { d.open = true; }); });
addEventListener('afterprint', () => { openedForPrint.forEach((d) => { d.open = false; }); openedForPrint = []; });
