// Map: the funder's own words -> threat models (tool inference) -> steps (with their stance) -> options.
// Nodes are HTML buttons laid out in four columns; edges are drawn in an SVG layer measured from the DOM,
// so text stays crisp at any width. Selecting a node highlights its paths and fills the linked panel.
import { $, $$, esc, fmtDateTime, plural, emptyState, fitMeter, gateBadge, gateBadgeFor, gateDots, privateBadge, srcLink, stanceLabel, isGateException, phraseChip, fitBest } from '../util.js';
import { icon } from '../icons.js';
import { getResults, templateName, state } from '../api.js';
import { href } from '../shell.js';

const COLS = [
  { kind: 'belief', title: 'Your words', sub: 'Verbatim' },
  { kind: 'template', title: 'Threat models', sub: 'Tool inference' },
  { kind: 'step', title: 'Steps', sub: 'Your stance' },
  { kind: 'option', title: 'Options', sub: 'Gate first, then fit' },
];
const BELIEF_KIND = { goal: 'Goal', worry: 'How it goes wrong', crux: 'Crux answer', crux_reason: 'Your reason', past_grants: 'Past grants' };
const TEMPLATE_STATUS = { confirmed: 'You confirmed it fits', partly: 'You said it partly fits', inferred_unconfirmed: 'Suggested by the tool, not marked', own: 'Your own chain' };
const STANCE_SHORT = { agree: 'Agrees', emphasised: 'Agrees, stresses it', partly: 'Partly differs', depart: 'Differs', reject_framing: 'Rejects the framing', unanswered: 'Not asked', skipped: 'Skipped' };
const STANCE_ORDER = ['agree', 'emphasised', 'partly', 'depart', 'reject_framing', 'unanswered'];
const NARROW_CANVAS = 680;

/** A small shape that carries the funder's stance on a step (shape, not colour, carries the meaning). */
function stanceGlyph(state) {
  const s = STANCE_SHORT[state] ? state : 'unanswered';
  const body = {
    agree: '<circle cx="8" cy="8" r="4.5" fill="currentColor"/>',
    emphasised: '<circle cx="8" cy="8" r="3.4" fill="currentColor"/><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
    partly: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 3a5 5 0 0 0 0 10z" fill="currentColor"/>',
    depart: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.4 10.6l5.2-5.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    reject_framing: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 6l4 4M10 6l-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    unanswered: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2.2 2"/>',
    skipped: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2.2 2"/>',
  }[s];
  return `<svg class="mv-glyph mvg-${s}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;
}

export async function render(host, { query }) {
  const r = await getResults();
  const map = r?.map || { nodes: [], edges: [] };
  const nodes = map.nodes;
  const edges = map.edges;
  // Each option's strongest path (the one its fit rests on): drawn firmer than its other paths, so a trace reads clearly.
  const bestStep = new Map([...(r?.shortlist || []), ...(r?.gate_failed_close || [])].map((x) => { const p = fitBest(x.fit); return [`o:${x.id}`, p ? `s:${p.template}:${p.step}` : null]; }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const items = new Map([...(r?.shortlist || []), ...(r?.gate_failed_close || [])].map((x) => [x.id, x]));
  const cols = COLS.map((c, i) => ({ ...c, nodes: nodes.filter((n) => n.col === i) }));
  cols[3].nodes.sort((a, b) => (a.rank || 0) - (b.rank || 0));

  // Money and constraints stay off the map; say so by counting against all of the funder's statements (as the decision log does).
  const allWords = (state.session?.statements || []).filter((x) => x.kind !== 'first_read').length;
  const counts = `${allWords > cols[0].nodes.length ? `${cols[0].nodes.length} of your ${allWords} statements` : plural(cols[0].nodes.length, 'statement')} · ${plural(cols[1].nodes.length, 'threat model')} · ${plural(cols[2].nodes.length, 'step')} · ${cols[3].nodes.length < (r.shortlist || []).length ? `top ${cols[3].nodes.length} of ${(r.shortlist || []).length} shortlisted options` : plural(cols[3].nodes.length, 'option')}`;
  host.innerHTML = `
    <div class="page-head">
      <div class="titles"><h1>Map</h1><p class="desc">From your own words to the open options that address them. Select any statement, threat model, step or option to trace its paths and see what it connects to.</p></div>
      <div class="actions"><a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open the pipeline</a></div>
    </div>
    ${r?.fallback_used ? `<div class="callout warn map-fallback">${icon('warn')}<div><b>Nothing that fits passed the quality gate.</b> The options shown are the closest fits: possibly low quality, but the only close match.</div></div>` : ''}
    ${nodes.length ? `<div class="map-layout">
      <section class="card map-card" aria-label="Map from your words to options">
        <div class="map-toolbar">
          <div class="map-counts">${esc(counts)}</div>
          <button class="btn sm ghost" type="button" data-words aria-pressed="false">${icon('quote')}<span>Show full words</span></button>
        </div>
        <div class="map-legend" aria-label="Legend">
          <span class="lg-group"><span class="lg-title">Nodes</span>
            <span class="lg-item"><i class="lg-sw sw-words"></i>Your words</span>
            <span class="lg-item"><i class="lg-sw sw-inf"></i>Tool inference</span>
            <span class="lg-item"><i class="lg-sw sw-step"></i>Step</span>
            <span class="lg-item"><i class="lg-sw sw-opt"></i>Option</span></span>
          <span class="lg-group"><span class="lg-title">Your stance</span>${STANCE_ORDER.map((s) => `<span class="lg-item">${stanceGlyph(s)}${esc(STANCE_SHORT[s])}</span>`).join('')}</span>
          <span class="lg-group"><span class="lg-title">Flags</span><span class="lg-item"><span class="badge fail mvsq">${icon('x')}Fails gate</span></span><span class="lg-item"><span class="badge warn mvsq">Fallback</span></span><span class="lg-item"><span class="badge private mvsq">${icon('lock')}Private</span></span></span>
          <span class="lg-group"><span class="lg-title">Paths</span><span class="lg-item"><svg class="lg-path" viewBox="0 0 22 8" aria-hidden="true"><path d="M1 4h20" stroke="var(--accent)" stroke-width="2"/></svg>What the option's fit rests on</span><span class="lg-item"><svg class="lg-path" viewBox="0 0 22 8" aria-hidden="true"><path d="M1 4h20" stroke="var(--accent-line)" stroke-width="1.2"/></svg>Its other paths</span></span>
        </div>
        <div class="map-scroll">
          <div class="map-canvas" data-mode="cols">
            <svg class="map-edges" aria-hidden="true" focusable="false"></svg>
            ${cols.map((c, ci) => `<div class="map-col" data-col="${ci}" role="group" aria-label="${esc(c.title)}">
              <div class="map-col-head"><span class="overline">${esc(c.title)}</span><span class="pill-count">${c.nodes.length}</span><span class="map-col-sub${ci === 1 ? ' inf' : ''}">${ci === 1 ? icon('sparkle') : ''}${esc(c.sub)}</span></div>
              <div class="map-col-body">${(ci === 2 ? stepListHtml(c.nodes) : c.nodes.map(nodeHtml).join('')) || '<p class="map-col-empty">None</p>'}</div>
            </div>`).join('')}
          </div>
        </div>
      </section>
      <aside class="card map-panel" id="map-panel" aria-live="polite" aria-label="Selected node"></aside>
    </div>` : `<div class="card">${emptyState({ ic: 'map', title: 'No map yet', body: 'The map appears once your thesis has matched at least one threat model.', actions: `<a class="btn" href="${href('thesis')}">${icon('thesis')}Open the thesis</a>` })}</div>`}`;

  if (!nodes.length) return undefined;

  const canvas = $('.map-canvas', host);
  const svg = $('.map-edges', host);
  const panel = $('#map-panel', host);
  let selected = null;

  function stepListHtml(list) {
    let last = null;
    return list.map((n) => { const head = n.template !== last ? `<div class="map-group-label">${esc(templateName(n.template))}</div>` : ''; last = n.template; return head + nodeHtml(n); }).join('');
  }
  function nodeHtml(n) {
    const base = `class="map-node k-${n.kind}${n.kind === 'option' && (!n.passed || n.fallback) ? ' flagged' : ''}" type="button" data-id="${esc(n.id)}" aria-pressed="false" aria-describedby="map-node-help"`;
    if (n.kind === 'belief') {
      return `<button ${base} title="${esc(n.text)}"><span class="mn-k">${esc(BELIEF_KIND[n.statement_kind] || 'Your words')}</span><span class="words mn-w">${esc(n.text)}</span></button>`;
    }
    if (n.kind === 'template') {
      if (n.id === 't:own-chain' || n.template === 'own-chain') return `<button ${base}><span class="mn-k">Your words</span><span class="mn-t">Your own chain</span><span class="mn-m">You chose your own account over the library</span></button>`;
      return `<button ${base}><span class="mn-k">${icon('sparkle')}Tool inference</span><span class="mn-t">${esc(n.text)}</span><span class="mn-m">${esc(TEMPLATE_STATUS[n.status] || n.status || '')}</span></button>`;
    }
    if (n.kind === 'step') {
      const s = n.state || 'unanswered';
      return `<button ${base} title="${esc(n.description || n.text)}"><span class="mn-s">${stanceGlyph(s)}</span><span class="mn-b"><span class="mn-t${n.template === 'own-chain' ? ' words' : ''}">${esc(n.template === 'own-chain' ? n.description || n.text : n.text)}</span>${s !== 'unanswered' ? `<span class="mn-m mvs-${esc(s)}">${esc(STANCE_SHORT[s] || s)}</span>` : ''}</span></button>`;
    }
    const flags = [];
    if (n.fallback) flags.push('<span class="badge warn mvsq">Fallback</span>');
    else if (!n.passed) flags.push(`<span class="badge fail mvsq">${icon('x')}Fails gate</span>`);
    if (n.private) flags.push(`<span class="badge private mvsq">${icon('lock')}Private</span>`);
    return `<button ${base} title="${esc(n.text)}"><span class="mn-r">${esc(n.rank)}</span><span class="mn-b"><span class="mn-t">${esc(n.text)}</span>${flags.length ? `<span class="mn-f">${flags.join('')}</span>` : ''}</span></button>`;
  }

  // ---------- graph ----------
  function connected(id) {
    const ns = new Set([id]);
    const es = new Set();
    for (const dir of ['down', 'up']) {
      const seen = new Set([id]);
      const frontier = [id];
      while (frontier.length) {
        const cur = frontier.pop();
        edges.forEach((e, i) => {
          const [from, to] = dir === 'down' ? [e.from, e.to] : [e.to, e.from];
          if (from !== cur) return;
          es.add(i);
          if (!seen.has(to)) { seen.add(to); ns.add(to); frontier.push(to); }
        });
      }
    }
    return { nodes: ns, edges: es };
  }

  // ---------- layout ----------
  const nodeEls = () => $$('.map-node', canvas);
  let lastW = 0;
  function layout() {
    const w = canvas.clientWidth;
    if (!w) return;
    lastW = w;
    const mode = w < NARROW_CANVAS ? 'stack' : 'cols';
    canvas.dataset.mode = mode;
    const bodies = $$('.map-col-body', canvas);
    if (mode === 'stack') {
      bodies.forEach((b) => { b.style.height = ''; });
      nodeEls().forEach((el) => { el.style.top = ''; });
      svg.innerHTML = '';
      return;
    }
    canvas.classList.add('measuring');
    bodies.forEach((b) => { b.style.height = ''; });
    const h = new Map(nodeEls().map((el) => [el.dataset.id, el.offsetHeight]));
    canvas.classList.remove('measuring');

    const top = new Map();
    const sum = (list) => list.reduce((a, n) => a + (h.get(n.id) || 0), 0);
    // Steps grouped under their threat model, in the order the map gives.
    const stepGroups = cols[1].nodes.map((t) => cols[2].nodes.filter((s) => s.template === t.template));
    const orphanSteps = cols[2].nodes.filter((s) => !cols[1].nodes.some((t) => t.template === s.template));
    if (orphanSteps.length) stepGroups.push(orphanSteps);
    const GROUP = 28;
    const natural = [
      sum(cols[0].nodes) + 10 * Math.max(0, cols[0].nodes.length - 1),
      sum(cols[1].nodes) + 16 * Math.max(0, cols[1].nodes.length - 1),
      sum(cols[2].nodes) + 8 * Math.max(0, cols[2].nodes.length - 1) + GROUP * Math.max(0, stepGroups.filter((g) => g.length).length - 1),
      sum(cols[3].nodes) + 8 * Math.max(0, cols[3].nodes.length - 1),
    ];
    const H = Math.max(...natural);
    const gapFor = (list, min, max, extra = 0) => (list.length > 1 ? Math.max(min, Math.min(max, (H - sum(list) - extra) / (list.length - 1))) : 0);
    // Beliefs and options: stacked in order, gaps opened up (within limits) to share the height.
    for (const [ci, min, max] of [[0, 10, 22], [3, 8, 26]]) {
      const list = cols[ci].nodes;
      const g = gapFor(list, min, max);
      let y = 0;
      for (const n of list) { top.set(n.id, y); y += h.get(n.id) + g; }
    }
    // Steps: groups separated by a wider gap.
    const nGroups = stepGroups.filter((g) => g.length).length;
    const stepGap = gapFor(cols[2].nodes, 8, 16, GROUP * Math.max(0, nGroups - 1));
    let y = 0;
    const spans = [];
    for (const g of stepGroups) {
      if (!g.length) { spans.push(null); continue; }
      const start = y;
      for (const n of g) { top.set(n.id, y); y += h.get(n.id) + stepGap; }
      spans.push([start, y - stepGap]);
      y = y - stepGap + GROUP;
    }
    // Threat models: centred on their group of steps, never overlapping.
    let floor = 0;
    cols[1].nodes.forEach((t, i) => {
      const sp = spans[i];
      const hh = h.get(t.id);
      const want = sp ? (sp[0] + sp[1]) / 2 - hh / 2 : floor;
      const at = Math.max(floor, want);
      top.set(t.id, at);
      floor = at + hh + 16;
    });
    const height = Math.max(...[...top.entries()].map(([id, t]) => t + (h.get(id) || 0)), 0);
    bodies.forEach((b) => { b.style.height = `${Math.ceil(height)}px`; });
    nodeEls().forEach((el) => { el.style.top = `${Math.round(top.get(el.dataset.id) || 0)}px`; });
    drawEdges();
  }

  function drawEdges() {
    if (canvas.dataset.mode !== 'cols') return;
    const c = canvas.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${Math.round(c.width)} ${Math.round(c.height)}`);
    svg.setAttribute('width', String(Math.round(c.width)));
    svg.setAttribute('height', String(Math.round(c.height)));
    const rect = new Map(nodeEls().map((el) => { const b = el.getBoundingClientRect(); return [el.dataset.id, { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height }]; }));
    let paths = '';
    let ends = '';
    edges.forEach((e, i) => {
      const a = rect.get(e.from);
      const b = rect.get(e.to);
      if (!a || !b) return;
      const x1 = a.x + a.w;
      const y1 = a.y + Math.min(a.h / 2, 28);
      const x2 = b.x;
      const y2 = b.y + Math.min(b.h / 2, 28);
      const dx = Math.max(24, (x2 - x1) * 0.5);
      const tip = e.kind === 'matched' ? `Matched on: ${(e.phrases || []).join(', ')}` : e.kind === 'addresses' ? `Via ${e.intervention || 'an intervention'}${bestStep.get(e.to) === e.from ? ' (the path its fit rests on)' : ''}` : e.kind === 'position' ? 'Your answer on this step' : 'Step in this threat model';
      const isBest = e.kind === 'addresses' && bestStep.get(e.to) === e.from;
      paths += `<path class="edge e-${e.kind}${e.kind === 'addresses' ? (isBest ? ' best' : ' minor') : ''}" data-i="${i}" d="M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}"><title>${esc(tip)}</title></path>`;
      ends += `<circle class="port" data-i="${i}" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2.25"/>`;
    });
    svg.innerHTML = `<g class="edges">${paths}</g><g class="ports">${ends}</g>`;
    applySelection(false);
  }

  // ---------- selection ----------
  function applySelection() {
    const c = selected ? connected(selected) : null;
    canvas.classList.toggle('has-sel', !!c);
    nodeEls().forEach((el) => {
      const on = !!c && c.nodes.has(el.dataset.id);
      el.classList.toggle('on', on);
      el.classList.toggle('sel', el.dataset.id === selected);
      el.setAttribute('aria-pressed', String(el.dataset.id === selected));
    });
    $$('.edge, .port', svg).forEach((p) => p.classList.toggle('on', !!c && c.edges.has(Number(p.dataset.i))));
    return c;
  }
  function preview(id) {
    if (selected || canvas.dataset.mode !== 'cols') return;
    const c = id ? connected(id) : null;
    canvas.classList.toggle('has-hover', !!c);
    $$('.edge, .port', svg).forEach((p) => p.classList.toggle('hov', !!c && c.edges.has(Number(p.dataset.i))));
  }
  function select(id, { user = false } = {}) {
    if (id && !byId.has(id)) id = null;
    selected = id;
    canvas.classList.remove('has-hover');
    $$('.hov', svg).forEach((p) => p.classList.remove('hov'));
    const c = applySelection();
    renderPanel(c);
    history.replaceState(null, '', href('map', null, id ? { node: id } : null));
    if (user && id && window.matchMedia('(max-width: 1179px)').matches) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      panel.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  // ---------- panel ----------
  const optionsFor = (ids) => [...ids].map((id) => byId.get(id)).filter((n) => n?.kind === 'option').sort((a, b) => a.rank - b.rank);
  function optTable(opts, empty) {
    if (!opts.length) return `<p class="mp-empty">${esc(empty)}</p>`;
    return `<div class="table-wrap"><table class="table mp-table"><thead><tr><th class="num" scope="col">#</th><th scope="col">Option · gate</th><th scope="col">Fit</th></tr></thead><tbody>
      ${opts.map((n) => {
        const it = items.get(n.id.slice(2));
        const passed = it ? it.gate.passed : n.passed;
        return `<tr><td class="num mp-rank">${esc(n.rank)}</td><td class="mp-title"><a href="${href('pipeline', n.id.slice(2))}">${esc(n.text)}</a><div class="mp-flag">${it ? gateBadgeFor(it.gate, true) : passed ? `<span class="badge pass mvsq" title="Passes the quality gate">${icon('check')}Pass</span>` : `<span class="badge fail mvsq" title="Fails the quality gate">${icon('x')}Fail</span>`}${n.fallback ? ' <span class="badge warn mvsq">Fallback</span>' : ''}${n.private ? ` ${privateBadge()}` : ''}</div></td><td>${fitMeter(it ? it.fit.score : n.fit)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
  const panelHead = (overline, title, titleCls = '') => `<div class="mp-head"><div class="mp-titles"><div class="overline">${overline}</div>${title ? `<h2 class="${titleCls}">${title}</h2>` : ''}</div><button class="btn sm ghost icon" type="button" data-clear aria-label="Clear selection (Esc)" title="Clear selection (Esc)">${icon('x')}</button></div>`;
  const backBtn = '<button class="btn sm mp-back" type="button" data-back>' + icon('arrowLeft') + 'Back to the map</button>';

  function renderPanel(c) {
    const n = selected ? byId.get(selected) : null;
    if (!n) {
      const opts = cols[3].nodes;
      panel.innerHTML = `<div class="mp-head"><div class="mp-titles"><div class="overline">Nothing selected</div><h2>Options on the map</h2></div></div>
        <div class="mp-body">
          <p class="mp-hint">Select a statement, threat model, step or option to trace its paths. <span class="mp-keys"><kbd>Tab</kbd> to move, <kbd>↵</kbd> to select, <kbd>Esc</kbd> to clear; arrow keys move between nodes.</span></p>
          <div class="mp-empty-opts">${optTable(opts, 'No options are on the map.')}</div>
        </div>
        <div class="mp-foot"><a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open all in Pipeline</a></div>`;
      wirePanel();
      return;
    }
    const opts = optionsFor(c.nodes);
    let body = '';
    let pipeQuery = null;
    let foot = '';
    const outgoing = edges.filter((e) => e.from === n.id);
    const incoming = edges.filter((e) => e.to === n.id);

    if (n.kind === 'belief') {
      const tmpl = outgoing.filter((e) => e.kind === 'matched' || e.kind === 'own');
      const pos = outgoing.filter((e) => e.kind === 'position');
      // The words the match rests on are marked inside the funder's sentence (the sentence itself is unchanged).
      const hits = [...new Set(tmpl.flatMap((e) => e.phrases || []))].filter(Boolean).sort((a, b) => b.length - a.length);
      let marked = esc(n.text);
      for (const ph of hits) {
        const re = new RegExp(esc(ph).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        marked = marked.replace(re, (m) => (m.includes('<mark') ? m : `<mark class="mp-hit">${m}</mark>`));
      }
      body = `<blockquote class="words quote mp-words">${marked}</blockquote>
        ${hits.length ? '<p class="mp-hitnote"><mark class="mp-hit">Marked</mark> words are what the threat-model match rests on.</p>' : ''}
        <div class="mp-meta">${icon('clock')}Said ${esc(fmtDateTime(n.at))}</div>
        ${tmpl.length ? `<div class="mp-sec"><h3>Matched to threat models</h3><div class="inference mp-inf"><span class="inference-label">${icon('sparkle')}Tool inference</span><ul class="mp-list">${tmpl.map((e) => { const t = byId.get(e.to); return `<li><button class="link-btn" type="button" data-go="${esc(t.id)}">${esc(t.text)}</button>${e.phrases?.length ? `<div class="mp-sub mp-phrases">Matched on ${e.phrases.map((p) => phraseChip(p, n.text)).join('')}</div>` : ''}</li>`; }).join('')}</ul></div></div>` : ''}
        ${pos.length ? `<div class="mp-sec"><h3>Your answer on</h3><ul class="mp-list">${pos.map((e) => { const s = byId.get(e.to); return `<li class="mp-step">${stanceGlyph(s.state)}<span><button class="link-btn" type="button" data-go="${esc(s.id)}">${esc(s.text)}</button><span class="mp-sub">${esc(templateName(s.template))} · ${esc(stanceLabel(s.state))}</span></span></li>`; }).join('')}</ul></div>` : ''}`;
      const ts = [...new Set(tmpl.map((e) => byId.get(e.to)?.template).concat(pos.map((e) => byId.get(e.to)?.template)).filter(Boolean))];
      if (ts.length === 1) pipeQuery = { template: ts[0] };
      panel.innerHTML = `${panelHead(`Your words · ${esc(BELIEF_KIND[n.statement_kind] || 'Statement')}`, '')}<div class="mp-body">${body}${connectedSec(opts)}</div>${footHtml(pipeQuery, opts)}`;
      wirePanel();
      return;
    }
    if (n.kind === 'template') {
      const steps = outgoing.filter((e) => e.kind === 'chain').map((e) => byId.get(e.to)).filter(Boolean);
      const words = incoming.filter((e) => e.kind === 'matched' || e.kind === 'own').map((e) => byId.get(e.from)).filter(Boolean);
      body = n.template === 'own-chain'
        ? `<div class="mp-sec"><p class="mp-text">You chose your own account of how things go wrong instead of a library threat model. Each step below is one of your sentences.</p></div>`
        : `<div class="inference mp-inf"><span class="inference-label">${icon('sparkle')}Tool inference · from the threat-model library</span><p class="mp-text">${esc(n.one_line || '')}</p></div>`;
      body += `
        <div class="mp-meta"><span class="badge outline">${esc(TEMPLATE_STATUS[n.status] || n.status || 'Status unknown')}</span></div>
        ${words.length ? `<div class="mp-sec"><h3>Matched from your words</h3><ul class="mp-list">${words.map((b) => `<li><button class="mp-wordlink" type="button" data-go="${esc(b.id)}"><span class="quote-inline">${esc(b.text)}</span></button></li>`).join('')}</ul></div>` : ''}
        ${steps.length ? `<div class="mp-sec"><h3>Steps <span class="pill-count">${steps.length}</span></h3><ul class="mp-list mp-steps">${steps.map((s) => `<li class="mp-step">${stanceGlyph(s.state)}<span><button class="link-btn" type="button" data-go="${esc(s.id)}">${esc(s.text)}</button><span class="mp-sub">${esc(stanceLabel(s.state))}</span></span></li>`).join('')}</ul></div>` : ''}`;
      pipeQuery = { template: n.template };
      panel.innerHTML = `${panelHead('Threat model', esc(n.text))}<div class="mp-body">${body}${connectedSec(opts)}</div>${footHtml(pipeQuery, opts)}`;
      wirePanel();
      return;
    }
    if (n.kind === 'step') {
      const words = incoming.filter((e) => e.kind === 'position').map((e) => byId.get(e.from)).filter(Boolean);
      const via = new Map();
      outgoing.filter((e) => e.kind === 'addresses').forEach((e) => { if (e.intervention) via.set(e.intervention, (via.get(e.intervention) || 0) + 1); });
      body = `<div class="mp-stance">${stanceGlyph(n.state)}<div><div class="mp-stance-l">${esc(stanceLabel(n.state))}</div><div class="mp-sub">Your stance on this step</div></div></div>
        ${n.description ? `<div class="mp-sec"><h3>The standard argument</h3><div class="inference mp-inf"><span class="inference-label">${icon('book')}From the threat-model library</span><p class="mp-text">${esc(n.description)}</p></div></div>` : ''}
        ${words.length ? `<div class="mp-sec"><h3>Your reasoning, in your words</h3>${words.map((b) => `<blockquote class="words quote mp-words sm">${esc(b.text)}</blockquote>`).join('')}</div>` : n.state === 'unanswered' ? '<p class="mp-note">You were not asked about this step, so it carries the standard argument.</p>' : ''}
        ${via.size ? `<div class="mp-sec"><h3>Addressed through</h3><div class="mp-chips">${[...via.entries()].map(([k, v]) => `<span class="badge outline">${esc(k)} <span class="mp-chip-n">${v}</span></span>`).join('')}</div></div>` : ''}`;
      pipeQuery = { step: `${n.template}:${n.step}` };
      panel.innerHTML = `${panelHead(`Step · ${esc(templateName(n.template))}`, esc(n.text))}<div class="mp-body">${body}${connectedSec(opts, 'No option on the map addresses this step. See Gaps for what could.')}</div>${footHtml(pipeQuery, opts, n.state)}`;
      wirePanel();
      return;
    }
    // option
    const oid = n.id.slice(2);
    const it = items.get(oid);
    const paths = incoming.filter((e) => e.kind === 'addresses').map((e) => ({ e, s: byId.get(e.from) })).filter((x) => x.s).sort((a, b) => Number(bestStep.get(n.id) === b.s.id) - Number(bestStep.get(n.id) === a.s.id) || (b.e.weight || 0) - (a.e.weight || 0));
    const checks = it?.gate?.checks || [];
    const passing = checks.filter((x) => x.result === 'pass').length;
    const passed = it ? it.gate.passed : n.passed;
    const fit = it ? it.fit.score : n.fit;
    body = `${n.fallback ? `<div class="callout warn">${icon('warn')}<div><b>Possibly low quality, but the only close match.</b> Nothing that fits passed the quality gate.</div></div>` : ''}
      ${n.private ? `<div class="mp-meta">${privateBadge()}</div>` : ''}
      <div class="mp-sec"><h3>Quality gate</h3><div class="mp-gate">${it ? gateBadgeFor(it.gate) : gateBadge(passed)}${checks.length ? `${gateDots(checks)}<span class="mp-sub">${esc((() => { const exc = it && isGateException(it.gate) ? 1 : 0; const n = (r) => checks.filter((x) => x.result === r).length; return [n('pass') - exc && `${n('pass') - exc} passed`, exc && `${exc} by exception`, n('fail') && `${n('fail')} failed`, n('unknown') && `${n('unknown')} unknown`, n('n/a') && `${n('n/a')} not applicable`].filter(Boolean).join(' · '); })())}</span>` : ''}</div>
        ${checks.filter((x) => x.result !== 'pass').slice(0, 3).map((x) => `<div class="mp-check">${icon(x.result === 'fail' ? 'x' : 'question')}<span><b>${esc(x.label)}</b> ${esc(x.reason || '')}</span></div>`).join('')}</div>
      <div class="mp-sec"><h3>Fit to your threat models</h3><div class="mp-fit">${fitMeter(fit)}<span class="mp-sub">0 to 100, scored separately from the gate</span></div></div>
      ${paths.length ? `<div class="mp-sec"><h3>Paths to this option</h3><ul class="mp-list">${paths.map(({ e, s }) => `<li class="mp-step">${stanceGlyph(s.state)}<span><button class="link-btn" type="button" data-go="${esc(s.id)}">${esc(s.text)}</button><span class="mp-sub">${esc(templateName(s.template))}${e.intervention ? ` · via ${esc(e.intervention)}` : ''}</span>${bestStep.get(n.id) === s.id ? '<span class="badge outline op-path-top">Fit rests on this</span>' : ''}</span></li>`).join('')}</ul></div>` : ''}
      ${it?.opportunity?.source_url ? `<div class="mp-meta">${srcLink(it.opportunity.source_url, `Listing on ${it.opportunity.source_label || it.opportunity.source || 'source'}`)}</div>` : ''}`;
    foot = `<div class="mp-foot">${backBtn}<a class="btn primary" href="${href('pipeline', oid)}">${icon('arrowRight')}Open in Pipeline</a><a class="btn" href="${href('pipeline', null, { q: n.text })}">${icon('filter')}Find in Pipeline</a></div>`;
    panel.innerHTML = `${panelHead(`Option · rank ${esc(n.rank)}`, esc(n.text))}<div class="mp-body">${body}</div>${foot}`;
    wirePanel();
  }
  function connectedSec(opts, empty = 'No option on the map connects to this node. See Gaps for what could.') {
    return `<div class="mp-sec"><h3>Connected options <span class="pill-count">${opts.length}</span></h3>${optTable(opts, empty)}</div>`;
  }
  function footHtml(q, opts) {
    return `<div class="mp-foot">${backBtn}${q ? `<a class="btn primary" href="${href('pipeline', null, q)}">${icon('pipeline')}Open these in Pipeline</a>` : opts.length ? `<a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open the pipeline</a>` : ''}</div>`;
  }
  function wirePanel() {
    $('[data-clear]', panel)?.addEventListener('click', () => { const prev = selected; select(null); focusNode(prev); });
    $('[data-back]', panel)?.addEventListener('click', () => focusNode(selected, true));
    $$('[data-go]', panel).forEach((b) => b.addEventListener('click', () => { select(b.dataset.go); focusNode(b.dataset.go, true); }));
  }
  function focusNode(id, scroll = false) {
    const el = id && canvas.querySelector(`.map-node[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.focus({ preventScroll: !scroll });
    if (scroll) el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // ---------- events ----------
  canvas.addEventListener('click', (e) => {
    const b = e.target.closest('.map-node');
    if (!b) return;
    select(selected === b.dataset.id ? null : b.dataset.id, { user: true });
  });
  canvas.addEventListener('pointerover', (e) => { const b = e.target.closest('.map-node'); if (b) preview(b.dataset.id); });
  canvas.addEventListener('pointerout', (e) => { const b = e.target.closest('.map-node'); if (b && !b.contains(e.relatedTarget)) preview(null); });
  canvas.addEventListener('focusin', (e) => { const b = e.target.closest('.map-node'); if (b) preview(b.dataset.id); });
  canvas.addEventListener('focusout', () => preview(null));
  canvas.addEventListener('keydown', (e) => {
    const b = e.target.closest('.map-node');
    if (!b || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const col = Number(b.closest('.map-col').dataset.col);
    const list = (ci) => $$(`.map-col[data-col="${ci}"] .map-node`, canvas);
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const l = list(col);
      const i = l.indexOf(b) + (e.key === 'ArrowDown' ? 1 : -1);
      l[Math.max(0, Math.min(l.length - 1, i))]?.focus();
      return;
    }
    let ci = col + (e.key === 'ArrowRight' ? 1 : -1);
    while (ci >= 0 && ci < 4 && !list(ci).length) ci += e.key === 'ArrowRight' ? 1 : -1;
    if (ci < 0 || ci > 3) return;
    const y = b.getBoundingClientRect().top + b.offsetHeight / 2;
    const target = list(ci).reduce((best, el) => { const d = Math.abs(el.getBoundingClientRect().top + el.offsetHeight / 2 - y); return !best || d < best.d ? { el, d } : best; }, null);
    target?.el.focus();
  });
  const onKey = (e) => {
    if (e.key !== 'Escape' || !selected || document.querySelector('.palette')) return;
    const prev = selected;
    select(null);
    if (canvas.contains(document.activeElement) || panel.contains(document.activeElement) || document.activeElement === document.body) focusNode(prev);
  };
  document.addEventListener('keydown', onKey);
  const wordsBtn = $('[data-words]', host);
  wordsBtn.addEventListener('click', () => {
    const on = !canvas.classList.contains('full-words');
    canvas.classList.toggle('full-words', on);
    wordsBtn.setAttribute('aria-pressed', String(on));
    $('span', wordsBtn).textContent = on ? 'Clamp long words' : 'Show full words';
    layout();
  });

  let raf = 0;
  const ro = new ResizeObserver(() => { if (canvas.clientWidth === lastW) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(layout); });
  ro.observe(canvas);
  layout();
  document.fonts?.ready?.then(() => { if (host.isConnected) layout(); });

  const start = query?.node || (query?.option ? `o:${query.option}` : null);
  // With nothing asked for, open on the funder's goal so the map shows paths from their own words, not every edge at once.
  const goal = nodes.find((n) => n.kind === 'belief' && n.statement_kind === 'goal')?.id;
  select(start && byId.has(start) ? start : goal && byId.has(goal) ? goal : null);
  if (start && byId.has(start)) requestAnimationFrame(() => focusNode(start, true));
  // An option asked for by "Show on the map" that the map does not draw (it draws the top of the shortlist): say so,
  // rather than quietly opening on the goal as if it were there.
  else if (start && start.startsWith('o:')) {
    const oid = start.slice(2);
    const o = [...(r?.shortlist || []), ...(r?.gate_failed_close || [])].find((x) => x.id === oid);
    const title = o?.opportunity?.title || 'This option';
    const note = document.createElement('div');
    note.className = 'callout info mp-missing'; note.setAttribute('role', 'status');
    note.innerHTML = `${icon('info')}<div><b>${esc(title)} is not drawn on the map.</b> The map shows the top of your shortlist, so it stays readable. Its paths are listed on its own page under “How it connects”. <a href="${esc(href('pipeline', oid))}">Back to the option</a></div>`;
    const head = host.querySelector('.page-head'); if (head) head.after(note); else host.prepend(note);
  }

  host.insertAdjacentHTML("beforeend", "<p id=\"map-node-help\" class=\"sr-only\">Enter traces this node’s paths and shows them beside the map. Arrow keys move between nodes; Escape clears.</p>");
  return () => { ro.disconnect(); cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); };
}
