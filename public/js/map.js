// Figure 1: the map from the funder’s words to open options. Typographic nodes, four columns, cubic edges.
// Selecting a node traces its paths and lists the profiles it leads to; selecting an option goes to its profile.
import { $, $$, esc, q } from './util.js';
import { anchorOf } from './profile.js';

const W = 1000;
const COLS = [
  { x: 0, w: 268, title: 'Your words', chars: 40, max: 12 },
  { x: 318, w: 150, title: 'Threat models', chars: 18, max: 4 },
  { x: 524, w: 196, title: 'Steps in the argument', chars: 29, max: 3 },
  { x: 768, w: 232, title: 'Open options', chars: 26, max: 6 },
];
const LINE = [17, 17, 15, 16];

function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  const parts = words.flatMap((w) => (w.length > max ? w.match(new RegExp(`.{1,${max - 1}}`, 'g')).map((x, i, a) => (i < a.length - 1 ? `${x}-` : x)) : [w]));
  for (const w of parts) { if ((`${cur} ${w}`).trim().length > max) { if (cur) lines.push(cur); cur = w; } else cur = `${cur} ${w}`.trim(); }
  if (cur) lines.push(cur);
  return lines;
}

// 1,2,3,4,8 -> '1–4, 8'
function runs(nums) {
  const out = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(j - i >= 2 ? `${nums[i]}–${nums[j]}` : j > i ? `${nums[i]}, ${nums[j]}` : `${nums[i]}`);
    i = j;
  }
  return out.join(', ');
}

let current = null; // { map, pos, el }

export function renderMap(el, map, session) {
  if (!el) return;
  if (!map?.nodes?.length) { el.innerHTML = '<p class="faint">No map: no statement matched a threat model.</p>'; return; }
  const pos = {};
  const chosen = new Set((session?.statements || []).filter((st) => st.ref?.choice && st.text.length < 40).map((st) => st.id));
  const ys = [40, 40, 40, 40];
  // Steps grouped under their template; options by rank.
  const byCol = [0, 1, 2, 3].map((c) => map.nodes.filter((n) => n.col === c));
  byCol[3].sort((a, b) => a.rank - b.rank);
  // Which options address each step, by rank: written beside the step instead of drawn as curves.
  const rankOf = Object.fromEntries(byCol[3].map((o) => [o.id, o.rank]));
  const stepRanks = {};
  for (const e of map.edges) if (e.kind === 'addresses' && rankOf[e.to] != null) (stepRanks[e.from] ||= []).push(rankOf[e.to]);
  for (const k of Object.keys(stepRanks)) stepRanks[k] = [...new Set(stepRanks[k])].sort((a, b) => a - b);
  for (const [c, nodes] of byCol.entries()) {
    let lastTemplate = null;
    for (const n of nodes) {
      const C = COLS[c];
      let label = n.kind === 'belief' ? `“${n.text}”` : n.text;
      let lines = wrap(label, C.chars);
      if (lines.length > C.max) { lines = lines.slice(0, C.max); lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[\s,.;:”]+$/, '')}…”`.replace(/…”$/, n.kind === 'belief' ? '…”' : '…'); }
      if (n.kind === 'step' && lastTemplate && n.template !== lastTemplate) ys[c] += 14;
      lastTemplate = n.template || lastTemplate;
      const h = 10 + lines.length * LINE[c] + (n.kind === 'belief' ? 14 : 0) + (n.kind === 'step' ? 15 : 0);
      pos[n.id] = { x: C.x, y: ys[c], w: C.w, h, lines, n, ranks: stepRanks[n.id] || [] };
      ys[c] += h + (n.kind === 'step' ? 8 : n.kind === 'option' ? 10 : 16);
    }
  }
  // Each threat model sits level with the middle of its own steps.
  const H = Math.max(...ys) + 16;
  let floor = 40;
  for (const n of byCol[1]) {
    const steps = byCol[2].filter((s) => s.template === n.template).map((s) => pos[s.id]);
    if (steps.length) {
      const mid = (steps[0].y + steps.at(-1).y + steps.at(-1).h) / 2;
      pos[n.id].y = Math.max(floor, mid - pos[n.id].h / 2);
    }
    floor = pos[n.id].y + pos[n.id].h + 16;
  }

  let svg = `<svg class="map-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map: your words, threat models, steps and options. Use Tab to move between nodes and Enter to trace a node.">`;
  svg += '<g class="cols" aria-hidden="true">';
  COLS.forEach((c, i) => { svg += `<text class="colhead" x="${c.x}" y="14">${String(i + 1).padStart(2, '0')}  ${c.title.toUpperCase()}</text><line class="colrule" x1="${c.x}" x2="${c.x + c.w}" y1="24" y2="24"/>`; });
  svg += '</g><g class="edges" aria-hidden="true">';
  // Each option’s strongest link is drawn firmly; the others stay faint until a node is traced.
  const best = {};
  for (const e of map.edges) if (e.kind === 'addresses' && (!best[e.to] || e.weight > best[e.to].weight)) best[e.to] = e;
  for (const [i, e] of map.edges.entries()) {
    const a = pos[e.from], b = pos[e.to];
    if (!a || !b) continue;
    const x1 = a.x + a.w + 6, y1 = a.y + Math.min(a.h / 2, 22), x2 = b.x - 6, y2 = b.y + Math.min(b.h / 2, 18);
    const mx = (x1 + x2) / 2;
    const sw = e.weight ? (0.6 + e.weight * 1.6).toFixed(2) : e.kind === 'matched' ? 1.6 : 1;
    svg += `<path class="edge ${esc(e.kind)}" data-i="${i}" stroke-width="${sw}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`;
  }
  svg += '</g><g class="nodes">';
  for (const p of Object.values(pos)) {
    const n = p.n;
    const failed = n.kind === 'option' && (!n.passed || n.fallback);
    const cls = esc(['node', n.kind, n.state ? `st-${n.state}` : '', failed ? 'failed' : '', n.private ? 'priv' : '', n.status ? `tm-${n.status}` : ''].join(' '));
    const aria = n.kind === 'belief' ? `Your words: ${n.text}` : n.kind === 'template' ? `Threat model: ${n.text} (${n.status})` : n.kind === 'step' ? `Step: ${n.text}. Your position: ${n.state}` : `Option ${esc(n.rank)}: ${n.text}. ${failed ? 'Failed the quality gate.' : 'Passed the quality gate.'} Fit ${Math.round((n.fit || 0) * 100)}.`;
    svg += `<g class="${cls}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(aria)}">`;
    svg += `<rect class="hit" x="${p.x - 6}" y="${p.y - 4}" width="${p.w + 12}" height="${p.h + 4}" rx="3"/>`;
    if (n.kind === 'step') svg += `<rect class="box" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h - 4}" rx="2"/>`;
    if (n.kind === 'template') svg += `<line class="tbar" x1="${p.x}" x2="${p.x}" y1="${p.y + 2}" y2="${p.y + p.h - 6}"/>`;
    if (n.kind === 'option') svg += `<circle class="dot" cx="${p.x + 6}" cy="${p.y + 12}" r="4.5"/>`;
    const tx = n.kind === 'option' ? p.x + 18 : n.kind === 'template' ? p.x + 10 : n.kind === 'step' ? p.x + 8 : p.x;
    p.lines.forEach((l, k) => { svg += `<text x="${tx}" y="${p.y + 16 + k * LINE[n.col]}">${k === 0 && n.kind === 'option' ? `<tspan class="rk">${esc(n.rank)}</tspan> ` : ''}${esc(l)}</text>`; });
    if (n.kind === 'step') svg += `<text class="ranks${p.ranks.length ? '' : ' none'}" x="${tx}" y="${p.y + 16 + p.lines.length * LINE[2] + 1}">${p.ranks.length ? `→ ${runs(p.ranks)}` : 'no option on the shortlist'}</text>`;
    if (n.kind === 'belief') svg += `<text class="meta" x="${p.x}" y="${p.y + 16 + p.lines.length * LINE[0] + 2}">${esc((n.statement_kind || '').replace('_', ' '))}${chosen.has(n.statement_id) ? ' · chosen option' : ''}</text>`;
    svg += '</g>';
  }
  svg += '</g></svg>';
  el.innerHTML = `<div class="map-scroll">${svg}</div>${outlineHtml(map)}`;
  current = { map, pos, el, session };
  $$('.node', el).forEach((g) => {
    g.addEventListener('click', () => select(g.dataset.id));
    g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(g.dataset.id); } if (ev.key === 'Escape') clear(); });
  });
}

// On a phone the same map is set as an outline: threat model → step → options, with the words it rests on.
const POS = { agree: 'you accept', depart: 'you depart', partly: 'you partly accept', reject_framing: 'you reject the framing', emphasised: 'you stress this', unanswered: '' };
function outlineHtml(map) {
  const nodes = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  const templates = map.nodes.filter((n) => n.kind === 'template');
  return `<div class="map-outline" role="region" aria-label="The map as an outline">${templates.map((t) => {
    const words = map.edges.filter((e) => e.to === t.id && e.kind === 'matched').flatMap((e) => e.phrases || []);
    const steps = map.edges.filter((e) => e.from === t.id && e.kind === 'chain').map((e) => nodes[e.to]).filter(Boolean);
    return `<section class="mo-tm">
      <h3>${esc(t.text)}</h3>
      ${words.length ? `<p class="mo-words">Rests on your words ${[...new Set(words)].map((w) => `<mark class="phrase">${q(w)}</mark>`).join(' ')}</p>` : ''}
      <ol class="mo-steps">${steps.map((s) => {
        const opts = map.edges.filter((e) => e.from === s.id && e.kind === 'addresses').map((e) => nodes[e.to]).filter(Boolean).sort((a, b) => a.rank - b.rank);
        return `<li class="mo-step st-${esc(s.state || '')}"><span class="mo-sl">${esc(s.text)}</span>${POS[s.state] ? ` <span class="mo-pos">${esc(POS[s.state])}</span>` : ''}
          ${opts.length ? `<ul class="mo-opts">${opts.map((o) => `<li class="${!o.passed || o.fallback ? 'failed' : ''}"><a href="#${anchorOf(o.id.slice(2))}"><span class="rk">6.${esc(o.rank)}</span><span class="mo-t"> ${esc(o.text)}</span></a></li>`).join('')}</ul>` : '<p class="mo-none">No shortlisted option.</p>'}</li>`;
      }).join('')}</ol>
    </section>`;
  }).join('')}</div>`;
}

function connected(id) {
  const { edges } = current.map;
  const nodes = new Set([id]), es = new Set();
  for (const dir of ['down', 'up']) {
    const frontier = [id];
    const seen = new Set([id]);
    while (frontier.length) {
      const cur = frontier.pop();
      edges.forEach((e, i) => {
        const [from, to] = dir === 'down' ? [e.from, e.to] : [e.to, e.from];
        if (from !== cur) return;
        es.add(i);
        if (!seen.has(to)) { seen.add(to); nodes.add(to); frontier.push(to); }
      });
    }
  }
  return { nodes, edges: es };
}

function select(id) {
  const { el, map } = current;
  if (el.dataset.sel === id) { clear(); return; }
  const c = connected(id);
  el.dataset.sel = id;
  el.classList.add('tracing');
  $$('.node', el).forEach((g) => { g.classList.toggle('on', c.nodes.has(g.dataset.id)); g.classList.toggle('sel', g.dataset.id === id); g.setAttribute('aria-pressed', String(g.dataset.id === id)); });
  const node0 = map.nodes.find((n) => n.id === id);
  const broad = node0.kind === 'belief' || node0.kind === 'template';
  $$('path.edge', el).forEach((p) => p.classList.toggle('on', c.edges.has(Number(p.dataset.i)) && !(broad && p.classList.contains('addresses'))));
  const node = map.nodes.find((n) => n.id === id);
  const opts = map.nodes.filter((n) => n.kind === 'option' && c.nodes.has(n.id)).sort((a, b) => a.rank - b.rank);
  const trace = $('#map-trace');
  const what = node.kind === 'belief' ? `your words ${q(node.text.length > 90 ? `${node.text.slice(0, 88)}…` : node.text)}` : node.kind === 'option' ? `option ${esc(node.rank)}` : `${node.kind === 'template' ? 'the threat model' : 'the step'} “${esc(node.text)}”`;
  trace.innerHTML = `<p class="label">Tracing ${node.kind === 'belief' ? 'your words' : esc(node.kind)}</p>
    <p class="small">${opts.length ? `From ${what}, ${opts.length === 1 ? 'one profile follows' : `${opts.length} profiles follow`}:` : `No shortlisted option connects to ${what}. See <a href="#s8">what is missing</a>.`}</p>
    ${opts.length ? `<ol class="trace-list">${opts.map((o) => `<li><a href="#${anchorOf(o.id.slice(2))}" data-goto="${esc(o.id.slice(2))}"><span class="rk num">6.${esc(o.rank)}</span> ${esc(o.text)}</a>${!o.passed || o.fallback ? ' <span class="tag accent">failed the gate</span>' : ''}</li>`).join('')}</ol>` : ''}
    <button type="button" class="btn quiet small" id="map-clear">Clear the trace</button>`;
  $('#map-clear').addEventListener('click', clear);
  $$('[data-goto]', trace).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goTo(a.dataset.goto); }));
  if (node.kind === 'option') goTo(id.slice(2));
}

function goTo(optId) {
  const target = document.getElementById(anchorOf(optId));
  if (!target) return;
  history.pushState(null, '', `#${target.id}`);
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  target.classList.remove('arrive'); void target.offsetWidth; target.classList.add('arrive');
  target.focus({ preventScroll: true });
}

function clear() {
  const { el } = current;
  delete el.dataset.sel;
  el.classList.remove('tracing');
  $$('.on,.sel', el).forEach((x) => x.classList.remove('on', 'sel'));
  $$('.node', el).forEach((g) => g.setAttribute('aria-pressed', 'false'));
  $('#map-trace').innerHTML = '';
}
