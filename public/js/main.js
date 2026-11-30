// ThesisMap Atlas: boot and orchestration. No framework, no build step.
import { $, $$, esc, money, pct, api, store, toast, on, sleep, DISPUTED, STANCE_SHORT, tmColour } from './util.js';
import { layout, connected } from './layout.js';
import { initCanvas, render as renderCanvas, autoFrame, ensureVisible, setHover, focusNodeEl } from './canvas.js';
import { initDock, renderDock, closeTranscript, focusInput } from './dock.js';
import * as P from './panel.js';
import { initViews, openLog, openData, openEval } from './views.js';
import { renderMobile, isPhone } from './mobile.js';

const state = {
  session: null, live: null, results: null, whatIf: null, flips: [], library: null, status: null,
  lens: 'routes', selected: null, filter: null, statuses: {}, decisions: {}, demo: false,
  panel: null, showFailed: true, landing: null, busy: false, lastL: null, expanded: new Set(),
  get view() { return this.whatIf || this.results; },
};
window.__thesismap = state; // handy for debugging in the console; holds nothing secret

// ------------------------------------------------------------------ helpers
function lastTool(s) { return [...s.turns].reverse().find((t) => t.role === 'tool' && !t.reminder); }
function cruxFocus() {
  const s = state.session;
  if (!s || s.stage !== 'crux') return null;
  const q = lastTool(s);
  if (q?.card?.type === 'crux') return { template: q.card.template, step: q.card.step, author: q.card.source?.author || null, sub: 'ask' };
  if (q?.sub === 'challenge' && q.ref) {
    // name who argues each side: the standard view's author, and the author of the known position nearest the funder's
    const t = state.library?.templateById?.[q.ref.template];
    const crux = t?.cruxes?.find((c) => c.id === q.ref.crux);
    const author = (url) => t?.sources?.find((x) => x.url === url)?.author?.split(',')[0] || null;
    return { template: q.ref.template, step: q.ref.step, author: author(crux?.standard_source), depAuthor: q.departure?.source ? author(q.departure.source) : null, sub: 'challenge' };
  }
  return null;
}
function rebuildDecisions() {
  state.decisions = {};
  for (const d of state.session?.decisions || []) state.decisions[d.opportunity_id] = d;
}
const WORKING = {
  goal: 'Keeping your words exactly as written…',
  worry: 'Keeping your words exactly as written…',
  worry_more: 'Matching your story against the threat-model library…',
  confirm: 'Laying out the steps of the arguments you kept…',
  crux: 'Reading your position on this step…',
  first_read: 'Sealing your first read, then ranking every open ask…',
};
function setBusy(b) {
  state.busy = b;
  document.body.toggleAttribute('data-busy', b);
  const s = $('#send'); if (s) s.disabled = b;
  const w = $('#working');
  if (!w) return;
  clearTimeout(state.busyT);
  if (b) {
    // only show the working line if the reply takes longer than a blink
    const msg = WORKING[state.session?.stage] || 'Working…';
    state.busyT = setTimeout(() => { w.textContent = msg; w.hidden = false; }, 350);
  } else { w.hidden = true; w.textContent = ''; }
}
function findItem(id) {
  const V = state.view;
  if (!V) return null;
  return V.shortlist.find((x) => x.id === id) || V.gate_failed_close.find((x) => x.id === id) || null;
}

// ------------------------------------------------------------------ rendering
function draw({ frame = null } = {}) {
  const s = state.session;
  if (!s) return;
  document.body.dataset.stage = s.stage;
  document.body.dataset.lens = state.lens;
  const base = state.view ? state.view.map : (state.live || { nodes: [], edges: [] });
  const focus = cruxFocus();
  // the sealed first read and its comparison never change during a what-if preview
  const shown = state.whatIf ? { ...state.whatIf, comparison: state.results.comparison } : state.view;
  const L = layout({ session: s, base, results: shown, statuses: s.stage === 'confirm' ? state.statuses : null, focus, showFailed: state.showFailed, expanded: state.expanded, always: alwaysShow() });
  state.lastL = L;
  const V = state.view;
  const cmp = V?.comparison;
  const alloc = state.lens === 'money' && V?.portfolio?.status === 'ok' ? Object.fromEntries(V.portfolio.items.map((i) => [i.id, i.amount])) : null;
  const disputed = L.nodes.filter((n) => n.kind === 'step' && n.disputed).length;
  const words = s.statements.filter((x) => x.kind !== 'first_read').length;
  const ctx = {
    lens: state.lens, selected: state.selected, decisions: state.decisions, alloc, delta: rankDelta(), allocMax: alloc ? Math.max(...Object.values(alloc)) : 0,
    askMax: state.lens === 'money' && V ? Math.max(...[...V.shortlist, ...V.gate_failed_close].map((x) => x.opportunity.amount?.ideal || x.opportunity.amount?.min || 0), 1) : 0,
    firstReadIvs: new Set((cmp?.agree || []).map((a) => a.id)), namedIds: new Set((cmp?.named || []).map((n) => n.id)),
    stepLabel: (tid, sid) => L.byId[`s:${tid}:${sid}`]?.data.text || null,
    focusAuthor: focus?.author, focusDep: focus ? { sub: focus.sub, author: focus.depAuthor } : null, openCount: state.status?.data?.count, flips: state.flips, whatIf: !!state.whatIf,
    filterIds: state.filter?.ids || null, landing: state.landing,
    gapSteps: new Set((V?.gaps || []).map((g) => `s:${g.template}:${g.step}`)),
    bandCounts: {
      words: words ? `${words} statement${words > 1 ? 's' : ''}, verbatim` : 'verbatim, as you write them',
      tm: L.nodes.some((n) => n.kind === 'template' && n.data.status === 'candidate') ? 'tool inference: mark each one' : undefined,
      steps: disputed ? `${disputed} departure${disputed > 1 ? "s" : ""} from the standard view` : undefined,
      options: V ? `${V.shortlist.length} shortlisted · gate first, then fit` : 'sealed until your first read',
    },
  };
  renderCanvas(L, ctx);
  state.landing = null;
  renderTop();
  renderLegend();
  $('#intro').hidden = !(s.stage === 'goal' && !s.statements.length) || isPhone();
  $('#legend').hidden = !$('#intro').hidden;
  renderWhatIf();
  renderRouteStrip();
  if (isPhone()) renderMobile(state, L, actions);
  if (frame) requestAnimationFrame(() => autoFrame(frame));
}

function renderTop() {
  const V = state.view;
  const s = state.session;
  $$('.lens-btn').forEach((b) => {
    const enabled = !!V;
    b.setAttribute('aria-disabled', String(!enabled));
    b.setAttribute('aria-pressed', String(state.lens === b.dataset.lens));
    b.title = enabled ? b.dataset.tip : 'Lenses open once your first read is sealed';
  });
  const sl = $('#btn-shortlist');
  sl.hidden = !V;
  if (V) $('#sl-count').textContent = V.shortlist.length;
  const meter = $('#budget');
  const pf = V?.portfolio;
  if (pf?.status === 'ok') {
    const funded = Object.values(state.decisions).filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0);
    meter.hidden = false;
    meter.innerHTML = `<span class="bm-l">Budget ${money(pf.budget)}</span><span class="bm-bar" role="img" aria-label="${esc(`Proposed allocation ${money(pf.allocated)}; recorded as fund ${money(funded)}; budget ${money(pf.budget)}`)}"><span class="m-a" style="width:${pct(Math.min(1, pf.allocated / pf.budget))}%"></span><span class="m-d" style="width:${pct(Math.min(1, funded / pf.budget))}%"></span></span><span class="bm-v">${state.lens === 'decisions' ? `${money(funded)} of ${money(pf.budget)} decided` : `${money(pf.allocated)} of ${money(pf.budget)} proposed${state.whatIf ? ' (preview)' : ''}`}</span>`;
  } else meter.hidden = true;
  const st = state.status;
  if (st) {
    $('#topstat').innerHTML = `<span class="dot ${st.llm.enabled ? 'on' : 'off'}" aria-hidden="true"></span><span>${st.data.count} open asks · ${esc(new Date(st.data.generated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))} · Claude ${st.llm.enabled ? 'on' : 'off'}</span>`;
    $('#topstat').setAttribute('aria-label', `${st.data.count} open asks, data from ${new Date(st.data.generated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, Claude ${st.llm.enabled ? 'on' : 'off'}. Open data and connections`);
    $('#topstat').title = `Data fetched ${new Date(st.data.generated_at).toLocaleString('en-GB')}. Claude assist ${st.llm.enabled ? 'on' : 'off (deterministic matcher)'}. Reliability API ${st.reliability.configured ? 'connected' : 'not connected'}. Private stack: ${st.private.applications} applications, ${st.private.talent} people (local only).`;
  }
  $('#session-label').textContent = s ? (s.persona ? 'Fictional demo funder' : 'Your session') : '';
  $('#session-label').title = s?.persona ? 'A fictional funder whose answers are scripted; everything else is real data' : '';
}

const LEGENDS = {
  routes: 'Link weight shows fit. Solid routes reach options that pass the quality gate; dashed routes reach options that fail it.',
  money: 'The bar under each option is its ask on one scale (dark: minimum, light: up to the ideal); the green outline is what the proposed portfolio would give. Thick routes carry the money. The top bar compares it with your budget.',
  evidence: 'Each option counts its verified platform records, claims the tool’s research found support for (never called verified), and claims only the applicant makes. Open one for every claim with its source.',
  gaps: 'Hatched places are empty ground: steps in your argument where no open option passes the gate. Open one for a plan and people to check.',
  decisions: 'Options you have decided on are marked fund, maybe or pass. The rest are faded.',
};
function renderLegend() {
  const el = $('#legend');
  const pre = !state.view;
  const pref = store.get(`thesismap.legend.${pre ? 'pre' : 'post'}`);
  // open by default only while the map is small enough that the key does not sit on the funder's words
  const roomy = pre && (state.session?.statements.length || 0) < 3;
  el.innerHTML = `<details ${pref === 'open' || (pref == null && roomy) ? 'open' : ''}><summary>Key</summary>
    <ul class="lg-list">
      <li><span class="lg-word" aria-hidden="true">“</span>Your words, verbatim</li>
      <li><span class="lg-inf" aria-hidden="true"></span>Tool inference (dashed)</li>
      <li><span class="lg-fork" aria-hidden="true"><svg viewBox="0 0 26 26" width="18" height="18"><path d="M8 1v24" stroke="currentColor" stroke-dasharray="2 3" fill="none"/><path d="M8 1v6c0 3 7 3 7 6s-7 3-7 6v6" stroke="currentColor" stroke-width="2.2" fill="none"/></svg></span>You depart: the route forks</li>
      ${pre ? '' : `<li><span class="lg-gate pass" aria-hidden="true">✓</span>Passes the quality gate</li>
      <li><span class="lg-gate fail" aria-hidden="true">✕</span>Fails the quality gate</li>
      <li><span class="lg-gap" aria-hidden="true"></span>Empty or thin ground (a gap)</li>
      <li><span class="lg-n" aria-hidden="true">4</span>Numbers are each option’s overall rank</li>
      <li><span class="lg-ev" aria-hidden="true"><i class="v"></i><i class="s"></i><i class="c"></i></span>Evidence: verified, supported by tool research, only claimed</li>`}
    </ul>${pre ? '' : `<p class="lg-lens">${esc(LEGENDS[state.lens])}</p>`}</details>`;
  // remember only a person's choice (a details element also fires 'toggle' when it is created open)
  $('summary', el).addEventListener('click', () => { const d = $('details', el); store.set(`thesismap.legend.${pre ? 'pre' : 'post'}`, d.open ? 'closed' : 'open'); });
}

function renderWhatIf() {
  const el = $('#whatif');
  if (!state.whatIf) { el.hidden = true; el.innerHTML = ''; return; }
  const ap = state.whatIf.what_if.applied;
  const before = new Set(state.results.shortlist.map((x) => x.id));
  const after = new Set(state.whatIf.shortlist.map((x) => x.id));
  const enter = [...after].filter((x) => !before.has(x)).length;
  const leave = [...before].filter((x) => !after.has(x)).length;
  const lbl = (a) => state.lastL?.byId[`s:${a.template}:${a.step}`]?.data.text || a.step;
  el.hidden = false;
  const moved = Object.values(rankDelta() || {}).filter((d) => typeof d === 'number' && d !== 0).length;
  el.innerHTML = `<div class="wi-k">What if you are wrong?</div>
    <p>As if you ${ap.map((a) => `${DISPUTED.has(a.from) ? 'agreed with the standard view' : 'differed from the standard view'} on <b>“${esc(lbl(a))}”</b>`).join(' and ')}: re-ranked by the engine, ${enter} enter the shortlist, ${leave} leave, ${moved} change rank. Nothing is saved.</p>
    <button type="button" class="primary sm" id="wi-off">Return to your view</button>`;
  $('#wi-off').addEventListener('click', () => { state.flips = []; applyWhatIf(); });
}

// The chain for the selected option, in one line: your exact phrases → threat model → step → option.
function renderRouteStrip() {
  const el = $('#routestrip');
  const id = state.selected?.startsWith('o:') ? state.selected.slice(2) : null;
  const x = id && findItem(id);
  const p = x?.fit.paths[0];
  if (!x || !p || isPhone()) { el.hidden = true; el.innerHTML = ''; return; }
  const m = state.session.matches?.find((mm) => mm.template === p.template);
  const phrases = [...new Set((m?.evidence || []).flatMap((e) => e.phrases))].slice(0, 2);
  const stance = state.lastL?.byId[`s:${p.template}:${p.step}`]?.data.state;
  const tname = state.view.templates?.find((t) => t.id === p.template)?.name || p.template_name;
  el.hidden = false;
  el.style.setProperty('--tm', tmColour(p.template));
  el.innerHTML = `<span class="rs-k">Route</span>
    ${phrases.length ? `<span class="rs-words" title="Your exact words">${phrases.map((ph) => `<q>${esc(ph)}</q>`).join(' ')}</span><span class="rs-arr" aria-hidden="true">→</span>` : ''}
    <span class="rs-tm">${esc(tname)}</span><span class="rs-arr" aria-hidden="true">→</span>
    <span class="rs-step">${esc(p.step_label)}${stance && STANCE_SHORT[stance] ? ` <i>(${esc(STANCE_SHORT[stance].toLowerCase())})</i>` : ''}</span><span class="rs-arr" aria-hidden="true">→</span>
    <span class="rs-via">via ${esc(String(p.intervention_name || '').toLowerCase())}${p.evidence?.length ? ` <i>(listing says: ${esc(p.evidence.filter((e) => !/^platform tag/.test(e)).slice(0, 2).join(', ') || p.evidence[0])})</i>` : ''}</span><span class="rs-arr" aria-hidden="true">→</span>
    <span class="gate-chip ${x.gate.passed ? 'pass' : 'fail'}">${x.gate.passed ? 'Passes gate' : 'Fails gate'}</span>
    <span class="rs-opt">${esc(x.opportunity.title)}</span><span class="rs-fit">fit ${pct(x.fit.score)}</span>`;
}

// ------------------------------------------------------------------ panel
function refreshPanel() {
  const p = state.panel;
  if (!p) return;
  // rebuilding the panel must not drop keyboard focus: remember what had it and put it back
  const a = document.activeElement;
  const key = a && a.closest?.('#panel') ? (a.dataset.decide ? `[data-decide="${a.dataset.decide}"]` : a.id ? `#${CSS.escape(a.id)}` : a.dataset.oid ? `[data-oid="${CSS.escape(a.dataset.oid)}"]` : '#pn-close') : null;
  refreshPanelInner(p);
  if (key) ($(`#panel ${key}`) || $('#pn-close'))?.focus({ preventScroll: true });
}
function refreshPanelInner(p) {
  if (p.mode === 'shortlist') { P.openPanel(P.shortlistHtml(state), { label: 'Shortlist' }); P.wireShortlist(state); return; }
  const L = state.lastL;
  if (p.kind === 'option') {
    const x = findItem(p.id);
    if (!x) { closePanel(); return; }
    const scroll = $('#pn-scroll')?.scrollTop || 0;
    P.openPanel(P.optionHtml(state, x), { label: 'Option details', back: p.fromList });
    P.wireOption(state, x);
    if (p.keepScroll) $('#pn-scroll').scrollTop = scroll;
    return;
  }
  const n = L?.byId[p.id];
  const kinds = {
    step: () => n && [P.stepHtml(state, n), () => $('#flip-btn')?.addEventListener('click', (e) => toggleFlip(e.currentTarget.dataset.key))],
    template: () => n && [P.templateHtml(state, n)],
    word: () => n && [P.wordHtml(state, n)],
    gap: () => n && [P.gapHtml(state, n), () => P.wireGap(state)],
    firstread: () => state.view?.comparison && [P.firstReadHtml(state)],
    portfolio: () => state.view && [P.portfolioHtml(state), () => P.wirePortfolio()],
    decisions: () => state.view && [P.decisionsHtml(state), () => P.wirePortfolio()],
    evidence: () => state.view && [P.evidenceHtml(state), () => P.wirePortfolio()],
    gaps: () => state.view && [P.gapsHtml(state), () => P.wirePortfolio()],
  };
  const r = kinds[p.kind]?.();
  if (!r) { closePanel(); return; }
  P.openPanel(r[0], { label: `${p.kind} details` });
  r[1]?.();
}
function rememberOpener() {
  const a = document.activeElement;
  if (a && a !== document.body && !a.closest('#panel')) state.opener = a;
}
function restoreFocus(fallbackId) {
  const o = state.opener;
  state.opener = null;
  if (o && o.isConnected && o.offsetParent !== null) { o.focus({ preventScroll: true }); return; }
  if (o && o.isConnected && o.closest?.('svg')) { o.focus({ preventScroll: true }); return; }
  if (fallbackId) focusNodeEl(fallbackId);
}
function openSheet(kind, id, opts = {}) {
  rememberOpener();
  state.panel = { mode: 'sheet', kind, id, ...opts };
  $('#btn-shortlist').setAttribute('aria-expanded', 'false'); // a sheet replaces the shortlist
  refreshPanel();
  if (!opts.noFocus) $('#pn-close')?.focus({ preventScroll: true });
  document.body.dataset.panel = 'open';
}
function openShortlist({ focus = true } = {}) {
  if (!state.panel) rememberOpener();
  state.panel = { mode: 'shortlist' };
  refreshPanel();
  document.body.dataset.panel = 'open';
  $('#btn-shortlist').setAttribute('aria-expanded', 'true');
  if (focus) ($('.sl-row') || $('#pn-close'))?.focus({ preventScroll: true });
}
function closePanel() {
  const wasOption = state.panel?.kind === 'option' ? `o:${state.panel.id}` : null;
  state.panel = null;
  P.closePanelEl();
  document.body.dataset.panel = 'closed';
  $('#btn-shortlist').setAttribute('aria-expanded', 'false');
  if (state.selected) { state.selected = null; state.filter = null; draw(); }
  restoreFocus(wasOption);
}

// ------------------------------------------------------------------ actions
const actions = {
  async send(input) {
    if (!state.session || state.busy) return;
    setBusy(true);
    const before = state.session.statements.length;
    const sealing = state.session.stage === 'first_read';
    const ta = $('#input');
    const from = ta && input.text && !input.choice ? ta.getBoundingClientRect() : null;
    const typed = from ? ta.value : null;
    if (from) ta.value = '';
    try {
      state.session = await api(`/api/sessions/${state.session.id}/reply`, { method: 'POST', body: input });
    } catch (e) { toast(e.message, 'error'); setBusy(false); if (from) ta.value = typed; return; }
    setBusy(false);
    const added = state.session.statements.slice(before);
    const newest = added.filter((x) => x.kind !== 'first_read').at(-1);
    if (newest) state.landing = `b:${newest.id}`;
    if (state.session.stage === 'results') {
      if (sealing) await sealMoment();
      await loadResults({ reveal: true });
      return;
    }
    await loadLive();
    const landing = state.landing;
    renderDock(state);
    announce();
    const f = cruxFocus();
    // follow the answer only while it shapes the argument; money and limits answers keep the argument in view
    const shapes = newest && ['goal', 'worry', 'crux', 'crux_reason'].includes(newest.kind);
    // an answer about a step brings that step into view; other answers that shape the argument bring their card
    const aboutStep = newest?.ref?.template && newest?.ref?.step ? `s:${newest.ref.template}:${newest.ref.step}` : null;
    draw({ frame: { bandsTo: 'steps', focus: f ? `s:${f.template}:${f.step}` : aboutStep || (shapes ? landing : null) } });
    if (from && landing && newest?.text === typed && !isPhone()) flyIntoMap(typed, from, landing);
    focusInput();
  },
  marks() { draw(); },
  hover(id) { setHover(id); },
  closePanel, openShortlist,
  openOption(id, opts = {}) {
    const nid = `o:${id}`;
    state.filter = null;
    openSheet('option', id, { fromList: !!opts.fromList });
    draw(); // an option behind "+N more" is brought onto the map while its sheet is open
    state.selected = state.lastL?.byId[nid] ? nid : null;
    if (state.selected) draw();
    if (state.selected && !isPhone()) setTimeout(() => ensureVisible(nid), 60);
  },
  clearFilter() { state.filter = null; state.selected = null; draw(); refreshPanel(); },
  async decide(id, decision, amount, note) {
    try {
      state.session = await api(`/api/sessions/${state.session.id}/decision`, { method: 'POST', body: { opportunity_id: id, decision, amount, note, ...(state.flips.length ? { what_if: state.flips } : {}) } });
      rebuildDecisions();
      const d = state.decisions[id];
      toast(`Recorded: ${decision}${d?.amount ? ` ${money(d.amount)}` : ''}. It is in your decision log.`, 'ok');
      if (state.panel) state.panel.keepScroll = true;
      draw(); refreshPanel();
    } catch (e) { toast(e.message, 'error'); }
  },
  runResearch, toggleFlip,
  openRail, closeRail,
  async resume(id) { await resume(id); },
  filterOptions(ids, label) {
    state.selected = null;
    state.filter = { ids: new Set(ids.map((i) => `o:${i}`)), label, plain: true };
    for (const id of ids) { const n = state.lastL?.byId[`o:${id}`]; if (n?.group) state.expanded.add(n.group); }
    // make sure every one of them is on the map, not behind a "+N more"
    for (const n of state.lastL?.nodes || []) if (n.kind === 'more') state.expanded.add(n.group);
    openShortlist({ focus: false });
    draw();
    const first = state.lastL?.byId[`o:${ids[0]}`];
    if (first && !isPhone()) setTimeout(() => ensureVisible(first.id), 80);
  },
  showPrivate() {
    const n = state.lastL?.nodes.find((x) => x.kind === 'option' && x.r.opportunity.private);
    if (!n) { toast(state.view ? 'None of your uploads is a close fit for this funder’s threat models.' : 'Your uploads appear on the map once the first read is sealed.', 'info'); return; }
    actions.openOption(n.r.id);
  },
  async refreshStatus() { state.status = await api('/api/status'); renderTop(); },
  privateChanged() { if (state.results) loadResults({ quiet: true }); },
  node: onNode,
};

// Screen readers: say the new question once it arrives.
function announce() {
  const q = $('#q-lead');
  const live = $('#announce');
  if (q && live) { live.textContent = ''; setTimeout(() => { live.textContent = q.textContent; }, 60); }
}

// Moment one: the answer leaves the question box and settles onto the map in the funder's own words.
function flyIntoMap(text, from, nodeId) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = () => document.querySelector(`#nodes g[data-id="${CSS.escape(nodeId)}"]`)?.getBoundingClientRect();
  if (!target()) return;
  const ghost = document.createElement('div');
  ghost.className = 'flyer';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = text;
  document.body.appendChild(ghost);
  const t0 = performance.now(), dur = 900;
  const ease = (t) => 1 - (1 - t) ** 3;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur), e = ease(t);
    const to = target() || from;
    const x = from.left + (to.left - from.left) * e, y = from.top + (to.top - from.top) * e;
    const w = from.width + (to.width - from.width) * e;
    ghost.style.transform = `translate(${x}px, ${y}px)`;
    ghost.style.width = `${w}px`;
    ghost.style.opacity = String(t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25);
    if (t < 1) requestAnimationFrame(step); else ghost.remove();
  };
  requestAnimationFrame(step);
}

async function sealMoment() {
  const dock = $('#dock');
  dock.classList.add('sealing');
  await sleep(matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 900);
  dock.classList.remove('sealing');
}

function onNode(id) {
  const n = state.lastL?.byId[id];
  if (!n) return;
  if (n.kind === 'sealed') { toast(state.session.stage === 'first_read' ? 'Write your first read in the question dock and seal it to open this ground.' : 'Funding options stay sealed until you record your first read.', 'info'); return; }
  if (n.kind === 'option') { actions.openOption(n.r.id); return; }
  if (n.kind === 'more') { const g = n.group; state.expanded.has(g) ? state.expanded.delete(g) : state.expanded.add(g); draw(); return; }
  if (n.kind === 'terminal') { if (n.sid && state.lastL.byId[n.sid]) onNode(n.sid); return; }
  state.selected = state.selected === id && state.panel ? null : id;
  if (!state.selected) { closePanel(); return; }
  if ((n.kind === 'step' || n.kind === 'template') && state.view) {
    const c = connected(state.lastL, id);
    state.filter = { ids: new Set([...c.nodes].filter((x) => x.startsWith('o:'))), label: `${n.kind === 'step' ? 'the step' : 'the threat model'} “${n.own ? n.data.description || n.data.text : n.data.text}”` };
  } else state.filter = null;
  const kind = { word: 'word', template: 'template', step: 'step', gap: 'gap', firstread: 'firstread' }[n.kind];
  if (kind) openSheet(kind, id);
  draw();
  if (!isPhone()) setTimeout(() => ensureVisible(id), 60);
}

const pollers = new Map();
function stopPollers() { for (const p of pollers.values()) { clearInterval(p.poll); clearInterval(p.tick); } pollers.clear(); }
async function runResearch(id) {
  if (pollers.has(id)) return;
  const setState = (r) => { for (const V of [state.results, state.whatIf]) { if (!V) continue; for (const list of [V.shortlist, V.gate_failed_close]) { const it = list.find((x) => x.id === id); if (it) it.research = r; } } };
  try {
    await api(`/api/research/${encodeURIComponent(id)}`, { method: 'POST' });
  } catch (e) { toast(e.message, 'error'); return; }
  setState({ ...(findItem(id)?.research || {}), state: 'queued' });
  if (state.panel?.id === id) { state.panel.keepScroll = true; refreshPanel(); }
  const t0 = Date.now();
  let fails = 0;
  const stop = () => { const p = pollers.get(id); if (p) { clearInterval(p.poll); clearInterval(p.tick); pollers.delete(id); } };
  const tick = setInterval(() => { const el = $('#rw-elapsed'); if (el) el.textContent = `Running for ${Math.round((Date.now() - t0) / 1000)} s.`; }, 1000);
  const poll = setInterval(async () => {
    let r;
    try { r = await api(`/api/research/${encodeURIComponent(id)}`); fails = 0; } catch {
      if (++fails >= 5) { stop(); toast('Lost touch with the research run. It may still finish: reopen the option later.', 'error'); }
      return;
    }
    if (Date.now() - t0 > 15 * 60e3) { stop(); return; }
    if (r.state === 'done' || r.state === 'error') {
      stop();
      setState(r);
      toast(r.state === 'done' ? 'Research finished. The option’s evidence is updated on the map.' : `Research stopped: ${r.error || 'error'}`, r.state === 'done' ? 'ok' : 'error');
      draw();
      if (state.panel?.id === id) { state.panel.keepScroll = true; refreshPanel(); }
    }
  }, 4000);
  pollers.set(id, { poll, tick });
}

async function toggleFlip(key) {
  state.flips = state.flips.includes(key) ? state.flips.filter((k) => k !== key) : [...state.flips, key];
  await applyWhatIf();
  if (isPhone()) { closePanel(); setTimeout(() => document.getElementById('mv-h3')?.scrollIntoView({ block: 'start' }), 120); }
}
async function applyWhatIf() {
  if (!state.flips.length) state.whatIf = null;
  else {
    try { state.whatIf = await api(`/api/sessions/${state.session.id}/what-if?flip=${encodeURIComponent(state.flips.join(','))}`); }
    catch (e) { toast(e.message, 'error'); state.flips = []; state.whatIf = null; }
  }
  if (state.panel?.kind === 'option' && !findItem(state.panel.id)) closePanel();
  state.selected = null; state.filter = null; // let the whole map show the re-flow
  draw({ frame: { all: true } });
  if (state.panel) { state.panel.keepScroll = true; refreshPanel(); }
}

// ------------------------------------------------------------------ rail panels
function openRail(which) {
  if ($('#railpanel').dataset.open !== 'true') rememberOpener();
  $$('.rail-btn').forEach((b) => b.setAttribute('aria-current', String(b.dataset.rail === which)));
  document.body.dataset.rail = which;
  const p = which === 'log' ? openLog(state) : which === 'data' ? openData(state) : which === 'eval' ? openEval(state) : null;
  if (!p) { closeRail(); return; }
  // keep the map in view beside the panel
  // keep the map at its scale; just slide it so it sits beside the panel
  Promise.resolve(p).then(() => setTimeout(() => nudgeBeside(), 340));
}
function closeRail() {
  const el = $('#railpanel');
  el.dataset.open = 'false';
  el.innerHTML = '';
  const was = document.body.dataset.rail;
  document.body.dataset.rail = 'map';
  $$('.rail-btn').forEach((b) => b.setAttribute('aria-current', String(b.dataset.rail === 'map')));
  if (was && was !== 'map' && state.lastL) nudgeBeside();
  if (was && was !== 'map') restoreFocus();
}

// ------------------------------------------------------------------ data loading
async function loadLive() {
  try { state.live = await api(`/api/sessions/${state.session.id}/live-map`); } catch { state.live = { nodes: [], edges: [] }; }
}
async function loadResults({ reveal = false, quiet = false } = {}) {
  try { state.results = await api(`/api/sessions/${state.session.id}/results`); }
  catch (e) { if (!quiet) toast(e.message, 'error'); return; }
  state.session = await api(`/api/sessions/${state.session.id}`);
  rebuildDecisions();
  if (state.flips.length) await applyWhatIf();
  closeTranscript();
  renderDock(state);
  draw({ frame: { all: true } });
  if (reveal) {
    toast(`${state.results.shortlist.length} open options shortlisted from ${state.results.counts.total}. ${state.results.counts.passing_close} of ${state.results.counts.close_matches} close matches pass the quality gate.`, 'ok', 4500);
    if (isPhone()) setTimeout(() => document.getElementById('mv-h3')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 300);
    $('#btn-shortlist').classList.add('pulse');
    setTimeout(() => $('#btn-shortlist').classList.remove('pulse'), 4000);
  }
}
async function startSession(persona = null) {
  stopPollers();
  state.results = null; state.whatIf = null; state.flips = []; state.selected = null; state.filter = null; state.statuses = {}; state.live = null; state.lens = 'routes';
  closePanel(); closeRail(); closeTranscript();
  state.session = await api('/api/sessions', { method: 'POST', body: { persona } });
  store.set('thesismap.session', state.session.id);
  rebuildDecisions();
  await loadLive();
  renderDock(state);
  draw({ frame: { bandsTo: 'steps' } });
  focusInput();
}
async function resume(id) {
  stopPollers();
  try { state.session = await api(`/api/sessions/${id}`); } catch { return startSession(); }
  store.set('thesismap.session', id);
  state.results = null; state.whatIf = null; state.flips = []; state.selected = null; state.filter = null; state.statuses = {};
  closePanel();
  rebuildDecisions();
  if (state.session.stage === 'results') { await loadResults(); return; }
  await loadLive();
  renderDock(state);
  const f = cruxFocus();
  draw({ frame: { bandsTo: 'steps', focus: f ? `s:${f.template}:${f.step}` : null } });
}

// ------------------------------------------------------------------ demo persona
async function typeInto(text) {
  const el = $('#input');
  if (!el) return;
  el.value = '';
  for (let i = 0; i < text.length; i += 3) { if (!state.demo) return; el.value = text.slice(0, i + 3); await sleep(26); }
}
function demoButton(running) {
  const b = $('#btn-demo');
  b.querySelector('span').textContent = running ? 'Stop' : 'Demo';
  b.setAttribute('aria-label', running ? 'Stop the demo persona' : 'Play the demo persona: a fictional funder answers through the real flow');
  b.querySelector('svg').innerHTML = running ? '<rect x="7" y="7" width="10" height="10" rx="1.5"/>' : '<path d="M8 5v14l11-7z"/>';
}
async function playDemo() {
  if (state.demo) { state.demo = false; document.body.dataset.demo = 'done'; demoButton(false); toast('Demo stopped. You can carry on answering in the dock.', 'info'); return; }
  state.demo = true;
  document.body.dataset.demo = 'running';
  demoButton(true);
  await startSession('demo');
  let guard = 0;
  while (state.session.stage !== 'results' && guard++ < 40 && state.demo) {
    await sleep(state.session.stage === 'crux' ? 3000 : 1700);
    const inp = await api(`/api/sessions/${state.session.id}/persona-next`);
    if (inp.done || !state.demo) break;
    if (state.session.stage === 'confirm') {
      for (const [k, v] of Object.entries(inp.statuses)) { state.statuses[k] = v; renderDock(state); draw(); await sleep(900); }
      await sleep(1200);
      await actions.send({ statuses: inp.statuses });
      continue;
    }
    if (inp.text) await typeInto(inp.text);
    if (!state.demo) break;
    await sleep(600);
    await actions.send(inp);
  }
  state.demo = false;
  document.body.dataset.demo = 'done';
  demoButton(false);
}

/** During a what-if preview: each option's rank now against its rank in the funder's own view. */
function rankDelta() {
  if (!state.whatIf || !state.results) return null;
  const was = new Map(state.results.shortlist.map((x, i) => [x.id, i + 1]));
  const out = {};
  state.whatIf.shortlist.forEach((x, i) => { const w = was.get(x.id); out[x.id] = w == null ? 'new' : w - (i + 1); });
  return out;
}
function nudgeBeside() {
  // slide the map so the band nearest the centre stays visible beside whatever panel is open
  const L = state.lastL;
  if (!L || isPhone()) return;
  const target = L.nodes.find((n) => n.kind === 'firstread') || L.nodes.find((n) => n.kind === 'template') || L.nodes.find((n) => n.kind === 'word');
  if (target) ensureVisible(target.id);
}
function alwaysShow() {
  const ids = new Set(Object.keys(state.decisions));
  if (state.lens === 'money') for (const it of state.view?.portfolio?.items || []) ids.add(it.id);
  if (state.panel?.kind === 'option') ids.add(state.panel.id);
  return ids;
}
function V_alloc(n) { return state.view?.portfolio?.items?.some((i) => i.id === n.r.id); }

// ------------------------------------------------------------------ boot
function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const b = $('#btn-theme');
  b.setAttribute('aria-label', `Theme: ${t || 'match system'}. Change theme`);
  b.title = `Theme: ${t || 'match system'}`;
}
function wire() {
  on('node', (id) => onNode(id));
  on('background', () => { if (state.selected) { state.selected = null; state.filter = null; draw(); if (state.panel?.mode === 'sheet') closePanel(); else refreshPanel(); } });
  $('#btn-new').addEventListener('click', () => { state.demo = false; startSession(); });
  $('#btn-demo').addEventListener('click', playDemo);
  $('#intro-demo').addEventListener('click', playDemo);
  $$('.rail-btn').forEach((b) => b.addEventListener('click', () => (b.dataset.rail === 'map' ? closeRail() : openRail(b.dataset.rail))));
  $('#topstat').addEventListener('click', () => openRail('data'));
  $('#btn-shortlist').addEventListener('click', () => (state.panel?.mode === 'shortlist' ? closePanel() : openShortlist()));
  $('#btn-theme').addEventListener('click', () => {
    const cur = store.get('thesismap.theme') || '';
    const next = cur === '' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark') : cur === 'dark' ? 'light' : '';
    store.set('thesismap.theme', next);
    applyTheme(next);
  });
  $$('.lens-btn').forEach((b) => b.addEventListener('click', () => {
    if (!state.view) { toast('Lenses open once your first read is sealed.', 'info'); return; }
    state.lens = b.dataset.lens;
    if (state.lens === 'money') openSheet('portfolio', 'portfolio', { noFocus: true });
    else if (state.lens === 'decisions') openSheet('decisions', 'decisions', { noFocus: true });
    else if (state.lens === 'evidence') openSheet('evidence', 'evidence', { noFocus: true });
    else if (state.lens === 'gaps') openSheet('gaps', 'gaps', { noFocus: true });
    else if (['portfolio', 'decisions', 'evidence', 'gaps'].includes(state.panel?.kind)) openShortlist({ focus: false });
    draw();
    // point the camera at what the lens is about
    const L = state.lastL;
    const target = state.lens === 'gaps' ? L?.nodes.find((n) => n.kind === 'gap')
      : state.lens === 'money' ? L?.nodes.find((n) => n.kind === 'option' && V_alloc(n))
      : state.lens === 'decisions' ? L?.nodes.find((n) => n.kind === 'option' && state.decisions[n.r.id]) : null;
    if (target && !isPhone()) setTimeout(() => ensureVisible(target.id), 80);
  }));
  document.addEventListener('keydown', (e) => {
    if (e.key === '?' && !e.target.closest?.('input,textarea')) { e.preventDefault(); $('#keys').showModal(); return; }
    if (e.key !== 'Escape') return;
    if ($('#keys').open) return; // the dialog closes itself
    if ($('#railpanel').dataset.open === 'true') { closeRail(); e.preventDefault(); return; }
    if (state.panel) { closePanel(); e.preventDefault(); return; }
    if (state.selected) { state.selected = null; state.filter = null; draw(); }
  });
  // The desktop layout never scrolls as a page; undo any scroll that focus or scrollIntoView causes.
  addEventListener('scroll', () => { if (!isPhone() && (scrollY || scrollX)) scrollTo(0, 0); });
  let rz;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => draw(), 150); });
}

(async () => {
  applyTheme(store.get('thesismap.theme') || '');
  await Promise.all(['400 15px "Newsreader Variable"', 'italic 400 15px "Newsreader Variable"', '600 14px "Inter Variable"', '500 13px "Inter Variable"'].map((f) => document.fonts.load(f).catch(() => null)));
  initCanvas($('#canvas'));
  initDock(actions);
  P.initPanel(actions);
  initViews(actions);
  wire();
  try { state.status = await api('/api/status'); } catch (e) {
    $('#booting').textContent = 'The server cannot be reached. Check the connection, then reload the page.';
    $('#booting').classList.add('err');
    return;
  }
  const lib = await api('/api/library');
  state.library = { ...lib, templateById: Object.fromEntries(lib.templates.map((t) => [t.id, t])), interventionById: Object.fromEntries((lib.interventions || []).map((i) => [i.id, i])) };
  const id = new URLSearchParams(location.search).get('session') || store.get('thesismap.session');
  if (id) await resume(id); else await startSession();
  document.body.dataset.ready = 'true';
  $('#booting').hidden = true;
})();
