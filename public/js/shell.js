// App shell: router, sidebar, top bar, status foot, command palette, toasts, theme.
import { $, $$, esc, store, money, num, fmtDate, fmtShortDate, fmtDateTime, relTime, emptyState, debounce } from './util.js';
import { icon, brandMark } from './icons.js';
import { api, state, onChange, hasFirstRead, getPipeline, newSession, openSession, loadStatus } from './api.js';

export const NAV = [
  { group: 'Workspace', items: [
    { id: 'overview', label: 'Overview', ic: 'overview' },
    { id: 'thesis', label: 'Thesis', ic: 'thesis' },
    { id: 'pipeline', label: 'Pipeline', ic: 'pipeline', locked: true },
    { id: 'map', label: 'Map', ic: 'map', locked: true },
    { id: 'portfolio', label: 'Portfolio', ic: 'portfolio', locked: true },
    { id: 'gaps', label: 'Gaps', ic: 'gaps', locked: true },
  ] },
  { group: 'Records', items: [
    { id: 'decisions', label: 'Decisions', ic: 'decisions' },
    { id: 'evaluation', label: 'Evaluation', ic: 'evaluation' },
  ] },
  { group: 'Platform', items: [
    { id: 'data', label: 'Data & connections', ic: 'data' },
  ] },
];
const ALL = NAV.flatMap((g) => g.items);
export const STAGE_LABEL = { goal: 'Goal', worry: 'Worry', worry_more: 'Worry', confirm: 'Threat models', crux: 'Cruxes', past: 'Past grants', grant_size: 'Grant size', budget: 'Budget', constraints: 'Constraints', summary: 'Summary', first_read: 'First read', results: 'First read locked' };

const VIEWS = {
  overview: () => import('./views/overview.js'),
  thesis: () => import('./views/thesis.js'),
  pipeline: () => import('./views/pipeline.js'),
  opportunity: () => import('./views/opportunity.js'),
  map: () => import('./views/map.js'),
  portfolio: () => import('./views/portfolio.js'),
  gaps: () => import('./views/gaps.js'),
  decisions: () => import('./views/decisions.js'),
  evaluation: () => import('./views/evaluation.js'),
  data: () => import('./views/data.js'),
};

// ---------- routing ----------
export function parseHash(h = location.hash) {
  const raw = h.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs));
  let name = parts[0] || '';
  let id = parts[1] || null;
  if (name === 'pipeline' && id) name = 'opportunity';
  if (!VIEWS[name]) name = '';
  return { name, id, query, parts };
}
export function href(name, id = null, query = null) {
  let h = `#/${name}`;
  if (id) h += `/${encodeURIComponent(id)}`;
  if (query) { const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString(); if (q) h += `?${q}`; }
  return h;
}
export function navigate(name, id = null, query = null, { replace = false } = {}) {
  const h = href(name, id, query);
  if (replace) history.replaceState(null, '', h); else if (location.hash !== h) location.hash = h; else route();
  if (replace) route();
}

let cleanup = null;
let routeSeq = 0;
let lastScreen = null;
let focusView = false;
export async function route() {
  const seq = ++routeSeq;
  let r = parseHash();
  if (!r.name) { history.replaceState(null, '', hasFirstRead() || !state.session ? '#/overview' : '#/thesis'); r = parseHash(); }
  closeNav();
  const navId = r.name === 'opportunity' ? 'pipeline' : r.name;
  $$('.nav a').forEach((a) => a.setAttribute('aria-current', a.dataset.id === navId ? 'page' : 'false'));
  renderCrumbs(r);
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  const el = $('#view');
  const meta = ALL.find((x) => x.id === navId);
  $('#content').classList.toggle('wide', ['thesis', 'map'].includes(r.name));
  // New screen: start at the top and move focus to the content, so keyboard and screen-reader users land on it.
  const screenKey = `${r.name}/${r.id || ''}`;
  if (screenKey !== lastScreen) { window.scrollTo(0, 0); lastScreen = screenKey; focusView = true; document.querySelectorAll('#toasts .toast').forEach((t) => t.remove()); }
  if (meta?.locked && !hasFirstRead()) { el.innerHTML = `<div class="view">${lockedState(meta)}</div>`; wireLocked(el); return; }
  el.innerHTML = '<div class="view" aria-busy="true"><div class="skel" style="height:30px;width:260px;margin-bottom:24px"></div><div class="grid cols-4">' + '<div class="skel block"></div>'.repeat(4) + '</div><div class="skel" style="height:320px;margin-top:16px"></div></div>';
  try {
    const mod = await VIEWS[r.name]();
    if (seq !== routeSeq) return;
    const host = document.createElement('div');
    host.className = 'view';
    el.replaceChildren(host);
    cleanup = await mod.render(host, { id: r.id, query: r.query, route: r });
    if (seq !== routeSeq && typeof cleanup === 'function') cleanup();
  } catch (e) {
    console.error(e);
    if (seq !== routeSeq) return;
    const offline = e instanceof TypeError || /fetch|network/i.test(e.message || '');
    el.innerHTML = `<div class="view"><div class="page-head"><div class="titles"><h1>${esc(meta?.label || 'ThesisMap')}</h1></div></div><div class="card">${emptyState({ ic: 'warn', title: offline ? 'Server unreachable: check <code>npm start</code>, then try again' : 'Screen failed to load: try again', html: true, body: offline ? '' : esc(e.message || String(e)), actions: `<button class="btn primary" data-retry>${icon('refresh')}Try again</button>` })}</div></div>`;
    $('[data-retry]', el)?.addEventListener('click', route);
  }
  document.title = `${meta?.label || 'ThesisMap'} · ThesisMap`;
  if (focusView && document.activeElement === document.body) { $('#view')?.focus({ preventScroll: true }); }
  focusView = false;
}

function lockedState(meta) {
  const s = state.session;
  const stage = s ? STAGE_LABEL[s.stage] || s.stage : null;
  return `<div class="page-head"><div class="titles"><h1>${esc(meta.label)}</h1></div></div>
  <div class="card">${emptyState({ ic: 'lock', title: 'Unlocks after your first read',
    body: s ? `Thesis at ${esc(stage)}` : '',
    actions: `<a class="btn primary" href="#/thesis">${icon('thesis')}${s ? 'Continue thesis' : 'Start thesis'}</a><button class="btn" data-demo>${icon('play')}Play demo</button>` })}</div>`;
}
function wireLocked(el) { $('[data-demo]', el)?.addEventListener('click', () => startDemo()); }

export async function startDemo() {
  const { playDemo } = await import('./demo.js');
  playDemo();
}

// ---------- shell markup ----------
export function mountShell() {
  document.body.innerHTML = `
  <a class="sr-only skip-link" href="#view" id="skip-link">Skip to content</a>
  <div class="app" id="app">
    <aside class="sidebar" id="sidebar" aria-label="Main navigation">
      <div class="brand-row"><a class="brand" href="#/overview">${brandMark}<span class="brand-name">ThesisMap</span></a><button class="btn ghost sm icon collapse-btn" id="collapse-btn" aria-label="Collapse the sidebar" title="Collapse the sidebar">${icon('chevronLeft')}</button></div>
      <div class="thesis-wrap" style="position:relative">
        <button class="thesis-switch" id="thesis-switch" aria-haspopup="true" aria-expanded="false"><span class="thesis-avatar" id="thesis-avatar">–</span><span><span class="t1" id="thesis-t1">No thesis</span><br><span class="t2" id="thesis-t2"></span></span>${icon('selector')}</button>
        <div class="popover hidden" id="thesis-menu" role="menu"></div>
      </div>
      <nav class="nav">${NAV.map((g) => `<div class="nav-group" role="group" aria-label="${esc(g.group)}">${g.items.map((it) => `<a href="#/${it.id}" data-id="${it.id}">${icon(it.ic)}<span>${esc(it.label)}</span><span class="count" data-count="${it.id}"></span></a>`).join('')}</div>`).join('')}</nav>
      <div class="sys" id="sys">
        <button class="sys-btn" id="sys-btn" aria-haspopup="true" aria-expanded="false" aria-controls="sys-pop" title="System status"><span class="dot" id="sys-dot"></span><span class="sys-sum" id="sys-sum">Status</span>${icon('chevronUp')}</button>
        <div class="popover sys-pop hidden" id="sys-pop" role="dialog" aria-label="System status">
          <ul class="sys-list" id="sys-list"></ul>
          <div class="pop-sep"></div>
          <div class="sys-acts"><button class="btn ghost sm" id="sys-refresh">${icon('refresh')}Refresh</button><button class="btn ghost sm" id="help-btn" aria-keyshortcuts="?">${icon('command')}Shortcuts</button></div>
        </div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn ghost icon menu-btn" id="menu-btn" aria-label="Open navigation">${icon('menu')}</button>
        <div class="crumbs" id="crumbs"></div>
        <button class="search-btn" id="search-btn" aria-keyshortcuts="Control+K Meta+K" aria-label="Search" title="Search screens, options and actions">${icon('search')}<span class="label">Search</span><span class="kbds"><kbd>${navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'}</kbd><kbd>K</kbd></span></button>
        <button class="btn ghost icon" id="demo-btn" aria-label="Play demo" title="Play demo: a fictional funder through the real flow">${icon('play')}</button>
        <button class="btn ghost icon" id="theme-btn" aria-label="Switch colour theme">${icon('moon')}</button>
      </header>
      <main class="content" id="content"><div id="view" tabindex="-1"></div></main>
    </div>
  </div>
  <div class="toasts" id="toasts" role="status" aria-live="polite"></div>`;

  $('#menu-btn').addEventListener('click', openNav);
  $('#search-btn').addEventListener('click', () => openPalette());
  $('#theme-btn').addEventListener('click', toggleTheme);
  $('#demo-btn').addEventListener('click', async () => { if (state.demo) { const { stopDemo } = await import('./demo.js'); stopDemo(); } else startDemo(); });
  $('#sys-refresh').addEventListener('click', async () => { await loadStatus(); toast('Status refreshed'); });
  $('#sys-btn').addEventListener('click', toggleSys);
  $('#thesis-switch').addEventListener('click', toggleThesisMenu);
  $('#help-btn').addEventListener('click', () => { closeSys(); openHelp(); });
  // The router owns the hash, so the skip link moves focus itself instead of navigating.
  $('#skip-link').addEventListener('click', (e) => {
    e.preventDefault();
    const v = $('#view');
    const target = v.querySelector('h1') || v;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  });
  $('#collapse-btn').addEventListener('click', () => setCollapsed(!$('#app').classList.contains('is-collapsed')));
  setCollapsed(store.get('thesismap.sidebar') === 'collapsed', false);
  document.addEventListener('keydown', globalKeys);
  // A route change (link, Back, Forward) closes any overlay first, so its scrim never covers the next screen.
  window.addEventListener('hashchange', () => { closePalette(); closeHelp(); route(); });
  onChange(() => { renderSidebar(); renderTopbar(); });
  applyTheme();
  renderSidebar();
  renderTopbar();
}

function setCollapsed(on, remember = true) {
  const app = $('#app');
  app.classList.toggle('is-collapsed', on);
  const b = $('#collapse-btn');
  b.innerHTML = icon(on ? 'chevronRight' : 'chevronLeft');
  b.setAttribute('aria-label', on ? 'Expand the sidebar' : 'Collapse the sidebar');
  b.title = b.getAttribute('aria-label');
  $$('.nav a').forEach((a) => { a.title = on ? a.textContent.trim() : ''; });
  if (remember) store.set('thesismap.sidebar', on ? 'collapsed' : 'open');
  window.dispatchEvent(new Event('resize'));
}

function openNav() {
  $('#app').classList.add('nav-open');
  if (!$('#nav-scrim')) { const s = document.createElement('div'); s.className = 'scrim'; s.id = 'nav-scrim'; s.addEventListener('click', closeNav); document.body.appendChild(s); }
  $('#sidebar a')?.focus();
}
function closeNav() { $('#app')?.classList.remove('nav-open'); $('#nav-scrim')?.remove(); }

function renderCrumbs(r) {
  const navId = r.name === 'opportunity' ? 'pipeline' : r.name;
  const meta = ALL.find((x) => x.id === navId);
  // The page's own H1 names a top-level screen, so the bar carries a trail only below the top level.
  let html = '';
  if (r.name === 'opportunity') html = `<a href="#/pipeline">Pipeline</a><span class="sep">/</span><b class="truncate" id="crumb-leaf" style="max-width:40ch">Opportunity</b>`;
  $('#crumbs').innerHTML = html;
}
export function setCrumbLeaf(text) { const el = $('#crumb-leaf'); if (el) el.textContent = text; if (text) document.title = `${text} · ThesisMap`; }

export function renderSidebar() {
  const s = state.session;
  const st = state.status;
  const unlocked = hasFirstRead();
  $$('.nav a').forEach((a) => {
    const meta = ALL.find((x) => x.id === a.dataset.id);
    const c = a.querySelector('.count');
    if (meta.locked && !unlocked) c.innerHTML = `<span title="Unlocks after your first read">${icon('lock', 'lock')}</span>`;
    else c.textContent = '';
  });
  const closeN = state.pipeline ? state.pipeline.rows.filter((r) => r.close_match).length : state.overview?.counts?.close_matches ?? state.results?.counts?.close_matches;
  if (unlocked && closeN != null) $('[data-count="pipeline"]').textContent = num(closeN);
  if (s?.decisions?.length) $('[data-count="decisions"]').textContent = num(s.decisions.length);
  // thesis switcher
  if (s) {
    $('#thesis-avatar').textContent = s.persona ? 'D' : 'T';
    $('#thesis-t1').textContent = s.name || (s.persona ? 'Demo persona' : 'Your thesis');
    $('#thesis-t2').innerHTML = unlocked ? `${icon('lock')}<span>Locked ${esc(fmtShortDate(s.first_read.at))}</span>` : `<span>${esc(STAGE_LABEL[s.stage] || s.stage)}</span>`;
  }
  // system status
  if (st) {
    const asOf = st.data.listings_fetched_at || st.data.generated_at;
    const ago = (v) => { const h = Math.round((Date.now() - Date.parse(v)) / 3600000); return h < 1 ? 'just now' : h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`; };
    const priv = st.private.applications + st.private.talent;
    const items = [
      { on: st.data.count > 0, k: 'Open asks', v: asOf ? `${num(st.data.count)} · ${ago(asOf)}` : 'Not fetched', title: asOf ? `${num(st.data.count)} open opportunities from Manifund (${num(st.data.sources?.manifund?.count ?? 0)}) and grantmaking.ai (${num(st.data.sources?.grantmaking_ai?.count ?? 0)}), fetched ${fmtDateTime(asOf)}` : '' },
      { on: st.llm.enabled, k: 'Claude', v: st.llm.enabled ? 'On' : 'Off', title: st.llm.enabled ? (st.llm.model || 'Model calls enabled') : 'Off: every step uses its deterministic path' },
      { on: st.reliability.configured, k: 'Reliability API', v: st.reliability.configured ? 'Connected' : 'Not connected', title: st.reliability.note },
      { on: priv > 0, k: 'Private stack', v: priv ? `${num(priv)} local` : 'Empty', title: `${num(st.private.applications)} applications, ${num(st.private.talent)} people, stored only on this machine` },
    ];
    $('#sys-list').innerHTML = items.map((x) => `<li title="${esc(x.title)}"><a href="#/data"><span class="dot ${x.on ? 'on' : 'off'}"></span><span class="k">${esc(x.k)}</span><span class="v">${esc(x.v)}</span></a></li>`).join('');
    // One compact line in the sidebar foot: the listings count and age; the rest one click away.
    const fresh = asOf && Date.now() - Date.parse(asOf) < 7 * 86400000;
    $('#sys-dot').className = `dot ${st.data.count > 0 ? (fresh ? 'on' : 'warn') : 'off'}`;
    $('#sys-sum').textContent = asOf ? `${num(st.data.count)} open · ${ago(asOf)}` : 'No listings';
    $('#sys-btn').title = items.map((x) => `${x.k}: ${x.v}`).join('\n');
    $('#sys-btn').setAttribute('aria-label', `System status: ${items.map((x) => `${x.k} ${x.v}`).join(', ')}`);
  }
}

function renderTopbar() {
  const db = $('#demo-btn');
  // A quiet icon control (the welcome screen carries the visible Play demo); while it runs it says Stop demo.
  db.innerHTML = state.demo ? `${icon('stop')}<span>Stop demo</span>` : icon('play');
  db.classList.toggle('icon', !state.demo);
  db.classList.toggle('ghost', !state.demo);
  db.setAttribute('aria-label', state.demo ? 'Stop demo' : 'Play demo');
  db.title = state.demo ? 'Stop demo' : 'Play demo: a fictional funder through the real flow';
  db.classList.toggle('is-selected', state.demo);
}

// ---------- system status popover ----------
const sysOpen = () => !$('#sys-pop')?.classList.contains('hidden');
function toggleSys(ev) {
  ev?.stopPropagation();
  if (sysOpen()) { closeSys(); return; }
  $('#sys-pop').classList.remove('hidden'); $('#sys-btn').setAttribute('aria-expanded', 'true');
  const off = (e) => { if (!e.target.closest('#sys')) closeSys(); else document.addEventListener('click', off, { once: true }); };
  setTimeout(() => document.addEventListener('click', off, { once: true }), 0);
  $('#sys-pop a, #sys-pop button')?.focus();
}
function closeSys() { $('#sys-pop')?.classList.add('hidden'); $('#sys-btn')?.setAttribute('aria-expanded', 'false'); }

// ---------- thesis switcher menu ----------
async function toggleThesisMenu(ev) {
  ev.stopPropagation();
  const menu = $('#thesis-menu');
  const btn = $('#thesis-switch');
  if (!menu.classList.contains('hidden')) { closeThesisMenu(); return; }
  menu.classList.remove('hidden'); btn.setAttribute('aria-expanded', 'true');
  menu.innerHTML = '<div class="skel line"></div><div class="skel line"></div>';
  let sessions = [];
  try { sessions = await api('/api/sessions'); } catch { sessions = []; }
  menu.innerHTML = `<div class="pop-label">Recent</div>${sessions.slice(0, 6).map((x) => `<button role="menuitem" class="pop-item${x.id === state.session?.id ? ' current' : ''}" data-open="${esc(x.id)}"><span class="thesis-avatar sm">${x.persona ? 'D' : 'T'}</span><span><span class="t1">${esc(x.name || (x.persona ? 'Demo persona' : 'Thesis'))} <span class="faint">${esc(x.id.slice(0, 6))}</span></span><span class="t2">${esc(STAGE_LABEL[x.stage] || x.stage)} · ${esc(fmtDateTime(x.created_at))}${x.decisions ? ` · ${num(x.decisions)} ${x.decisions === 1 ? 'decision' : 'decisions'}` : ''}</span></span></button>`).join('') || '<div class="pop-label">None yet</div>'}
    <div class="pop-sep"></div>${state.session ? `<button role="menuitem" class="pop-item" data-rename>${icon('thesis')}<span class="t1">Name this thesis</span></button>` : ''}<button role="menuitem" class="pop-item" data-new>${icon('plus')}<span class="t1">New thesis</span></button><a role="menuitem" class="pop-item" href="#/decisions">${icon('decisions')}<span class="t1">All theses</span></a>`;
  $$('[data-open]', menu).forEach((b) => b.addEventListener('click', async () => { closeThesisMenu(); await openSession(b.dataset.open); navigate(hasFirstRead() ? 'overview' : 'thesis'); }));
  $('[data-new]', menu).addEventListener('click', async () => { closeThesisMenu(); await newThesis(); });
  $('[data-rename]', menu)?.addEventListener('click', (e) => { e.stopPropagation(); renameThesis(menu); });
  setTimeout(() => document.addEventListener('click', closeThesisMenu, { once: true }), 0);
  menu.querySelector('.pop-item')?.focus();
}
function renameThesis(menu) {
  const cur = state.session?.name || '';
  menu.innerHTML = `<form class="pop-rename"><label class="pop-label" for="thesis-name">Name this thesis</label><input class="input" id="thesis-name" maxlength="80" value="${esc(cur)}" placeholder="e.g. Q1 loss-of-control round" autocomplete="off"><div class="pop-rename-a"><button type="button" class="btn sm ghost" data-cancel>Cancel</button><button class="btn sm primary">Save</button></div></form>`;
  const f = $('form', menu), inp = $('#thesis-name', menu);
  menu.addEventListener('click', (e) => e.stopPropagation(), { once: true });
  inp.focus(); inp.select();
  $('[data-cancel]', menu).addEventListener('click', closeThesisMenu);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const s = await api(`/api/sessions/${state.session.id}/name`, { method: 'POST', body: { name: inp.value } });
      state.session.name = s.name;
      renderSidebar();
      closeThesisMenu();
      toast(s.name ? 'Thesis renamed' : 'Name cleared');
    } catch (err) { toast(err.message, { kind: 'error' }); }
  });
}
function closeThesisMenu() { $('#thesis-menu')?.classList.add('hidden'); $('#thesis-switch')?.setAttribute('aria-expanded', 'false'); }

export async function newThesis() {
  if (state.demo) { const { stopDemo } = await import('./demo.js'); stopDemo(); }
  await newSession();
  navigate('thesis');
  toast('New thesis started');
}

// ---------- theme ----------
function applyTheme() {
  const t = store.get('thesismap.theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const b = $('#theme-btn');
  if (b) { b.innerHTML = icon(dark ? 'sun' : 'moon'); b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme'); b.title = b.getAttribute('aria-label'); }
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  store.set('thesismap.theme', cur === 'dark' ? 'light' : 'dark');
  applyTheme();
  window.dispatchEvent(new Event('themechange'));
}

// ---------- toasts ----------
export function toast(msg, { kind = 'ok', html = false, ms = 3200 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === 'error' ? 'warn' : kind === 'info' ? 'info' : 'check')}<div>${html ? msg : esc(msg)}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 200); }, ms);
}

// ---------- command palette ----------
let pal = null;
// Two-key shortcuts (g then a letter), as in most consoles.
const GO = { o: 'overview', t: 'thesis', p: 'pipeline', m: 'map', f: 'portfolio', a: 'gaps', d: 'decisions', e: 'evaluation', c: 'data' };
let gPending = 0;
function globalKeys(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal ? closePalette() : openPalette(); return; }
  if (e.key === 'Escape') { if (pal) closePalette(); closeNav(); closeThesisMenu(); closeHelp(); if (sysOpen()) { closeSys(); $('#sys-btn')?.focus(); } }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (typing || pal || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); openPalette(); return; }
  if (e.key === '?') { e.preventDefault(); helpOpen ? closeHelp() : openHelp(); return; }
  if (gPending && Date.now() - gPending < 1200 && GO[e.key]) { e.preventDefault(); gPending = 0; closeHelp(); navigate(GO[e.key]); return; }
  gPending = e.key === 'g' ? Date.now() : 0;
}

// ---------- keyboard shortcuts help ----------
let helpOpen = null;
function openHelp() {
  if (helpOpen) return;
  const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.addEventListener('click', closeHelp);
  const box = document.createElement('div'); box.className = 'palette help'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Keyboard shortcuts');
  const row = (keys, label) => `<div class="help-row"><span>${esc(label)}</span><span class="help-keys">${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span></div>`;
  const mod = navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl';
  box.innerHTML = `<div class="help-head"><h2>Keyboard shortcuts</h2><button class="btn ghost sm icon" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="help-body"><div><div class="pal-group">Anywhere</div>${row([mod, 'K'], 'Jump to a screen, opportunity or action')}${row(['/'], 'Search')}${row(['?'], 'Show these shortcuts')}${row(['Esc'], 'Close')}
    <div class="pal-group">Go to</div>${Object.entries(GO).map(([k, v]) => row(['g', k], ALL.find((x) => x.id === v)?.label || v)).join('')}</div>
    <div><div class="pal-group">Pipeline</div>${row(['↑', '↓'], 'Move between rows')}${row(['↵'], 'Open the option')}
    <div class="pal-group">Opportunity</div>${row(['j'], 'Next option')}${row(['k'], 'Previous option')}${row(['f'], 'Choose Fund')}${row(['m'], 'Choose Maybe')}${row(['p'], 'Choose Pass')}
    <div class="pal-group">Map</div>${row(['↵'], 'Select a node and trace its paths')}${row(['Esc'], 'Clear the selection')}
    <div class="pal-group">Thesis</div>${row(['↵'], 'Send your answer')}${row(['⇧', '↵'], 'New line')}</div></div>`;
  document.body.append(scrim, box);
  helpOpen = { scrim, box, prev: document.activeElement };
  box.querySelector('[data-close]').addEventListener('click', closeHelp);
  box.querySelector('[data-close]').focus();
}
function closeHelp() { if (!helpOpen) return; helpOpen.scrim.remove(); helpOpen.box.remove(); helpOpen.prev?.focus?.(); helpOpen = null; }
async function paletteItems() {
  const items = [];
  for (const it of ALL) items.push({ group: 'Screens', label: it.label, ic: it.ic, hint: it.locked && !hasFirstRead() ? 'After first read' : '', run: () => navigate(it.id) });
  items.push({ group: 'Actions', label: 'New thesis', ic: 'plus', run: newThesis });
  items.push({ group: 'Actions', label: state.demo ? 'Stop the demo persona' : 'Play the demo persona', ic: 'play', run: async () => { if (state.demo) (await import('./demo.js')).stopDemo(); else startDemo(); } });
  items.push({ group: 'Actions', label: 'Switch colour theme', ic: 'moon', run: toggleTheme });
  items.push({ group: 'Actions', label: 'Export the decision log (CSV)', ic: 'download', run: () => { location.href = '/api/log/export?format=csv'; } });
  if (hasFirstRead()) items.push({ group: 'Actions', label: 'Download the thesis report (Markdown)', ic: 'file', run: async () => { const { downloadThesisReport } = await import('./report.js'); await downloadThesisReport(); toast('Report downloaded'); } });
  items.push({ group: 'Actions', label: 'Keyboard shortcuts', ic: 'command', hint: '?', run: openHelp });
  if (hasFirstRead()) {
    for (const t of (state.session.funder?.templates || []).filter((x) => x.status !== 'rejected')) {
      const name = state.library?.templateById?.[t.id]?.name || t.id;
      items.push({ group: 'Your threat models', label: name, ic: 'layers', hint: 'Show on the map', run: () => navigate('map', null, { node: `t:${t.id}` }) });
      items.push({ group: 'Your threat models', label: `${name}: open options`, ic: 'pipeline', hint: 'Filter the pipeline', run: () => navigate('pipeline', null, { template: t.id, view: 'all' }) });
    }
    (state.results?.gaps || []).forEach((g, i) => items.push({ group: 'Gaps', label: g.title, ic: 'gaps', hint: g.template_name, run: () => navigate('gaps', null, { i }) }));
    try {
      const p = await getPipeline();
      for (const r of [...p.rows].sort((a, b) => (b.close_match ? 1 : 0) - (a.close_match ? 1 : 0))) items.push({ group: 'Opportunities', label: r.title, ic: r.gate.passed ? 'shieldCheck' : 'shield', hint: `${r.gate.passed ? (r.gate.little_public_record && r.gate.checks.some((c) => c.id === 'track' && c.result === 'pass') ? 'Passes by exception' : 'Passes gate') : 'Fails gate'} · fit ${Math.round(r.fit.score * 100)} · ${money(r.ask_min)}`, run: () => navigate('pipeline', r.id) });
    } catch { /* pipeline unavailable */ }
  }
  return items;
}
export async function openPalette(initial = '') {
  if (pal) return;
  const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.addEventListener('click', closePalette);
  const box = document.createElement('div'); box.className = 'palette'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Jump to');
  box.innerHTML = `<div class="pal-input">${icon('search')}<input type="text" placeholder="Search screens, options and actions" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="pal-list" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div><div class="pal-list" id="pal-list" role="listbox"><div class="skel line"></div></div><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div>`;
  document.body.append(scrim, box);
  const prevFocus = document.activeElement;
  pal = { scrim, box, prevFocus, sel: 0, items: [], shown: [] };
  const input = $('input', box);
  input.value = initial;
  input.focus();
  pal.items = await paletteItems();
  if (!pal) return;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    let shown = pal.items.filter((it) => words.every((w) => it.label.toLowerCase().includes(w) || (it.hint || '').toLowerCase().includes(w)));
    if (!q) shown = shown.filter((it) => it.group !== 'Opportunities').concat(shown.filter((it) => it.group === 'Opportunities').slice(0, 6));
    shown = shown.slice(0, 60);
    pal.shown = shown; pal.sel = Math.min(pal.sel, Math.max(0, shown.length - 1));
    let g = '';
    $('.pal-list', box).innerHTML = shown.length ? shown.map((it, i) => `${it.group !== g ? `<div class="pal-group">${esc((g = it.group))}</div>` : ''}<div class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === pal.sel}">${icon(it.ic)}<span class="truncate">${esc(it.label)}</span>${it.hint ? `<span class="hint">${esc(it.hint)}</span>` : ''}</div>`).join('') : '<div class="pal-group">No matches</div>';
    input.setAttribute('aria-activedescendant', shown.length ? `pal-${pal.sel}` : '');
    $$('.pal-item', box).forEach((el) => { el.addEventListener('click', () => run(Number(el.dataset.i))); el.addEventListener('mousemove', () => { if (pal.sel !== Number(el.dataset.i)) { pal.sel = Number(el.dataset.i); mark(); } }); });
  };
  const mark = () => { $$('.pal-item', box).forEach((el) => el.setAttribute('aria-selected', String(Number(el.dataset.i) === pal.sel))); $(`#pal-${pal.sel}`, box)?.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', `pal-${pal.sel}`); };
  const run = (i) => { const it = pal.shown[i]; if (!it) return; closePalette(); it.run(); };
  input.addEventListener('input', debounce(() => { pal.sel = 0; draw(); }, 60));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); pal.sel = Math.min(pal.shown.length - 1, pal.sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pal.sel = Math.max(0, pal.sel - 1); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(pal.sel); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  draw();
}
export function closePalette() {
  if (!pal) return;
  pal.scrim.remove(); pal.box.remove();
  const f = pal.prevFocus; pal = null;
  f?.focus?.();
}
