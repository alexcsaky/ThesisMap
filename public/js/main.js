// Shell: rail navigation, hash routing, theme, boot. Views live in ./views/*.js and export render(el, params).
import { $, $$, esc, dateTime, store, toast } from './util.js';
import { state, onChange, loadStatus, loadLibrary, loadConfig, startSession, resumeSession, hasFirstRead, decisionFor } from './state.js';
import { playDemo, stopDemo } from './demo.js';
import * as mandate from './views/mandate.js';
import * as precommit from './views/precommit.js';
import * as pipeline from './views/pipeline.js';
import * as paper from './views/paper.js';
import * as allocation from './views/allocation.js';
import * as unfilled from './views/unfilled.js';
import * as minutes from './views/minutes.js';
import * as record from './views/record.js';
import * as custody from './views/custody.js';
import * as pack from './views/pack.js';
import * as compare from './views/compare.js';

const VIEWS = { mandate, precommit, pipeline, paper, allocation, unfilled, minutes, record, custody, pack, compare };
const NAV = [
  { group: 'Mandate' },
  { n: '01', id: 'mandate', t: 'Mandate', d: 'Your giving policy, in your words' },
  { n: '02', id: 'precommit', t: 'Pre-commitment', d: 'Your first read, sealed', sealed: true },
  { group: 'Diligence' },
  { n: '03', id: 'pipeline', t: 'Pipeline', d: 'Open opportunities under diligence', sealed: true },
  { n: '04', id: 'paper', t: 'Committee papers', d: 'One page per opportunity', sealed: true },
  { group: 'Allocation' },
  { n: '05', id: 'allocation', t: 'Allocation', d: 'One way to spend the budget, stress-tested', sealed: true },
  { n: '06', id: 'unfilled', t: 'Unfilled mandates', d: 'What should exist and does not', sealed: true },
  { group: 'Record' },
  { n: '07', id: 'minutes', t: 'Minutes', d: 'Decisions and the audit trail' },
  { n: '08', id: 'record', t: 'Track record', d: 'How well the tool has judged' },
  { n: '09', id: 'custody', t: 'Custody', d: 'Your data and connections' },
  { n: '10', id: 'pack', t: 'Board pack', d: 'The whole record as one document', sealed: true },
  { n: '04', id: 'compare', t: 'Comparison', d: 'Opportunities side by side', sealed: true, hidden: true },
];
export const navMeta = (id) => NAV.find((x) => x.id === id);

let current = { id: null, params: [], mod: null };

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const id = VIEWS[parts[0]] ? parts[0] : 'mandate';
  return { id, params: parts.slice(1) };
}

function lockedPage(meta) {
  return `<div class="page-head"><div><div class="kicker">Section ${meta.n}</div><h1>${esc(meta.t)}</h1><p class="lede">${esc(meta.d)}.</p></div></div>
  <div class="lockpage"><div class="seal-ico" aria-hidden="true">§</div>
    <h2 style="font-size:22px;margin-bottom:8px">Sealed until the pre-commitment record is made</h2>
    <p>Before the committee sees any recommendation, the funder records what they would fund today. That record is sealed and time-stamped so the tool's suggestions can be judged against it, not absorbed into it.</p>
    <p class="muted small">Complete the mandate interview, including the last question, to open this section.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn primary" href="#/mandate">Continue the mandate</a><button class="btn" type="button" id="lock-demo">Watch the demo funder instead</button></div></div>`;
}

export function route() {
  const { id, params } = parse();
  const meta = navMeta(id);
  const el = $('#view');
  const same = current.id === id && JSON.stringify(current.params) === JSON.stringify(params);
  current = { id, params, mod: VIEWS[id] };
  state.routeSeq++;
  el.className = 'view';
  renderRail();
  if (!same) { window.scrollTo(0, 0); $('#toast').classList.remove('show'); }
  if (meta.sealed && !hasFirstRead()) { el.innerHTML = lockedPage(meta); document.title = `${meta.t} · ThesisMap`; $('#lock-demo')?.addEventListener('click', () => { go('#/mandate'); playDemo(); }); return; }
  document.title = `${meta.t} · ThesisMap`;
  VIEWS[id].render(el, params);
  if (!same) {
    // Announce the new page: focus its heading (screen readers read it; keyboard users start from the top).
    const h = $('#view h1');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } else $('#main').focus({ preventScroll: true });
  }
}

function renderRail() {
  const s = state.session;
  const sealedOK = hasFirstRead();
  const items = NAV.map((x) => {
    if (x.group) return `<div class="nav-group">${esc(x.group)}</div>`;
    if (x.hidden) return '';
    const locked = x.sealed && !sealedOK;
    const cur = current.id === x.id || (x.id === 'paper' && current.id === 'compare') ? ' aria-current="page"' : '';
    let sub = '';
    if (x.id === 'paper' && !locked && state.results && current.id === 'paper') {
      sub = `<div class="nav-sub">${state.results.shortlist.slice(0, 15).map((it, i) => {
        const d = decisionFor(it.id);
        const c = current.id === 'paper' && current.params[0] === it.id ? ' aria-current="page"' : '';
        return `<a href="#/paper/${encodeURIComponent(it.id)}"${c} title="${esc(it.opportunity.title)}">${i + 1}. ${esc(it.opportunity.title)}${d ? ` · ${esc({ fund: 'Fund', maybe: 'Hold', pass: 'Decline' }[d.decision] || d.decision)}` : ''}</a>`;
      }).join('')}</div>`;
    }
    return `<a class="nav-item${locked ? ' locked' : ''}" href="#/${x.id}${x.id === 'paper' && state.results?.shortlist[0] ? `/${encodeURIComponent(state.results.shortlist[0].id)}` : ''}"${cur}>
      <span class="n">${x.n}</span><span class="t">${esc(x.t)}</span>${locked ? '<span class="lock" title="Sealed until the first read is recorded" aria-label="sealed">sealed</span>' : '<span></span>'}
      <span class="d">${esc(x.d)}</span></a>${sub}`;
  }).join('');
  $('#nav').innerHTML = items;
  $('#nav .nav-sub [aria-current]')?.scrollIntoView({ block: 'nearest' });
  $('#rail-session').innerHTML = s ? `<span class="kicker">${s.first_read ? 'Mandate signed' : 'Mandate in draft'}</span>
    <span class="who">${s.persona ? 'Demo funder (fictional)' : 'Your mandate'}</span>
    Opened ${esc(dateTime(s.created_at))}<br><span class="muted">Ref. ${esc(s.id)}</span>` : '<span class="muted">No session</span>';
  const st = state.status;
  const theme = document.documentElement.dataset.theme || 'auto';
  $('#rail-foot').innerHTML = st ? `
    <div class="row"><span class="dot on"></span><span title="Manifund ${st.data.sources?.manifund?.count ?? 0}, grantmaking.ai ${st.data.sources?.grantmaking_ai?.count ?? 0}"><b class="num">${st.data.count}</b> open opportunities · data ${esc(new Date(st.data.generated_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></div>
    <div class="row svc"><span title="${esc(st.llm.reason || st.llm.model || '')}"><span class="dot ${st.llm.enabled ? 'on' : ''}"></span> Claude ${st.llm.enabled ? 'on' : 'off'}</span><span title="${esc(st.reliability.note)}"><span class="dot ${st.reliability.configured ? 'on' : ''}"></span> Reliability ${st.reliability.configured ? 'on' : 'off'}</span><a href="#/custody" title="Private stack, held on this machine: ${st.private.applications} applications, ${st.private.talent} people"><span class="dot ${st.private.applications || st.private.talent ? 'on' : ''}"></span> Your data ${st.private.applications + st.private.talent}</a></div>
    <div class="theme-switch" role="group" aria-label="Theme">${['auto', 'light', 'dark'].map((t) => `<button type="button" data-theme="${t}" aria-pressed="${theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>` : '';
  $$('#rail-foot [data-theme]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.theme)));
  $('#btn-demo').textContent = state.demo ? 'Stop demo' : 'Play demo';
}

function setTheme(t) {
  if (t === 'auto') { delete document.documentElement.dataset.theme; store.del('thesismap.theme'); }
  else { document.documentElement.dataset.theme = t; store.set('thesismap.theme', t); }
  renderRail();
}

onChange((what) => {
  if (what === 'status' || what === 'demo') { renderRail(); return; }
  if (what === 'busy') { current.mod?.update?.('busy'); return; }
  renderRail();
  if (current.mod?.update && current.mod.update(what) !== false) return;
  if (what === 'session' || what === 'results' || what === 'decision') route();
});

// ---------- boot ----------
$('#btn-demo').addEventListener('click', () => { if (state.demo) stopDemo(); else { go('#/mandate'); playDemo(); } });
$('#btn-new').addEventListener('click', async () => { stopDemo(); await startSession(); go('#/mandate'); toast('New mandate opened.'); });
$('#rail-toggle').addEventListener('click', () => { const r = $('#rail'); const open = !r.classList.contains('open'); r.classList.toggle('open', open); $('#rail-toggle').setAttribute('aria-expanded', String(open)); $('#rail-toggle').textContent = open ? 'Close' : 'Sections'; });
$('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) closeRail(); });
function closeRail(focusToggle = false) {
  if (!$('#rail').classList.contains('open')) return;
  $('#rail').classList.remove('open');
  $('#rail-toggle').setAttribute('aria-expanded', 'false');
  $('#rail-toggle').textContent = 'Sections';
  if (focusToggle) $('#rail-toggle').focus();
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRail(true); });
window.addEventListener('hashchange', () => { closeRail(); route(); });
// Read-only handle for scripts/ui-check.js (lets the check wait for results without guessing at timing).
window.thesismap = { state };
// Anything that fails without its own handler (a dropped connection, a restarted server) says so plainly.
window.addEventListener('unhandledrejection', (e) => {
  const m = String(e.reason?.message || e.reason || '');
  toast(/fetch|network|Failed to fetch|Load failed/i.test(m) ? 'The server could not be reached. Check the connection and try again; nothing you entered has been lost.' : `Something went wrong: ${m.slice(0, 140)}`);
});

(async () => {
  $('#view').innerHTML = '<div class="skeleton" aria-busy="true"><i></i><i></i><i></i></div>';
  await Promise.all([loadStatus(), loadLibrary(), loadConfig()]);
  const id = store.get('thesismap.session');
  if (!(id && await resumeSession(id))) await startSession();
  route();
})().catch((e) => { $('#view').innerHTML = `<div class="banner fail"><b>ThesisMap could not start.</b> ${esc(e.message)}</div>`; });
