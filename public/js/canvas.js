// The atlas canvas: one SVG, one transformed group for pan and zoom, nodes keyed by id so that new data animates
// from where things were to where they are now. Text stays real SVG text: crisp, selectable and readable by
// assistive technology; every node is focusable and operable by keyboard.
import { $, esc, money, pct, clock, reducedMotion, tmColour, tmIndex, KIND_LABEL, STANCE_LABEL, STANCE_SHORT, clampLines, wrapText, emit, nOf, passes } from './util.js';
import { BANDS, WORLD_W, connected, optionSummary } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const S = {
  svg: null, vp: null, gLinks: null, gNodes: null, host: null,
  view: { x: 40, y: 80, k: 0.8 }, anim: null, camAnim: null,
  L: null, nodeEls: new Map(), linkEls: new Map(), pos: new Map(), ctx: {},
  hover: null, userMoved: false, stepState: new Map(),
};

export function initCanvas(host) {
  S.host = host;
  host.innerHTML = `
    <svg class="atlas" id="atlas-svg" role="group" aria-label="Map from your words to threat models, steps and funding options">
      <defs>
        <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="hatch-line"/></pattern>
        <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" class="grid-dot"/></pattern>
      </defs>
      <rect class="ground" x="-5000" y="-5000" width="12000" height="12000" fill="url(#dots)"/>
      <g id="vp"><g id="bands"></g><g id="links"></g><g id="nodes"></g></g>
    </svg>
    <div class="band-heads" id="band-heads"></div>
    <div class="zoom" role="group" aria-label="Zoom">
      <button type="button" data-z="in" aria-label="Zoom in" title="Zoom in (+)">+</button>
      <button type="button" data-z="out" aria-label="Zoom out" title="Zoom out (−)">−</button>
      <button type="button" data-z="mini" aria-label="Show the overview map" aria-pressed="false" title="Overview map"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="4" y="5" width="5" height="4" rx="1" fill="currentColor"/></svg></button>
      <button type="button" data-z="keys" aria-label="Keyboard and mouse controls" title="Controls (?)">?</button>
      <button type="button" data-z="fit" aria-label="Fit the map to the screen; press again for the whole map" title="Fit (0) · again for the whole map"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
    </div>
    <div class="minimap" id="minimap" hidden><svg id="mini-svg" aria-hidden="true"></svg></div>`;
  S.svg = $('#atlas-svg', host);
  S.vp = $('#vp', host);
  S.gLinks = $('#links', host);
  S.gNodes = $('#nodes', host);
  S.gBands = $('#bands', host);
  wirePanZoom();
  host.querySelectorAll('.zoom button').forEach((b) => b.addEventListener('click', () => {
    const z = b.dataset.z;
    if (z === 'mini') { S.miniOn = !S.miniOn; b.setAttribute('aria-pressed', String(S.miniOn)); drawMini(); return; }
    if (z === 'keys') { document.getElementById('keys')?.showModal(); return; }
    // fit: the map's width, read from the top; press again for the whole map at once
    if (z === 'fit') {
      // pressed again with nothing moved since: show the whole map
      const again = S.fitView && !S.userMoved && Math.abs(S.view.k - S.fitView.k) < 1e-3 && Math.abs(S.view.x - S.fitView.x) < 2 && Math.abs(S.view.y - S.fitView.y) < 2;
      const t = autoFrame(again ? { all: true, overview: true, floor: 0.05 } : { all: true });
      S.fitView = again ? null : t;
    }
    else zoomAt(z === 'in' ? 1.25 : 0.8);
  }));
  $('#minimap', host).addEventListener('pointerdown', miniJump);
  // The canvas pans by transform only. Focus or scrollIntoView must never scroll its clipped container.
  for (const el of [host, host.parentElement]) el.addEventListener('scroll', () => { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } });
  new ResizeObserver(() => { applyView(); }).observe(host);
}

// ---------------------------------------------------------------- rendering
export function render(L, ctx) {
  S.L = L; S.ctx = ctx;
  S.svg.setAttribute('class', `atlas lens-${ctx.lens || 'routes'}${ctx.selected ? ' has-sel' : ''}${ctx.whatIf ? ' what-if' : ''}`);
  drawBands(L);
  const seen = new Set();
  const fresh = [];
  for (const n of L.nodes) {
    seen.add(n.id);
    let rec = S.nodeEls.get(n.id);
    const html = nodeHtml(n, ctx);
    if (!rec) {
      const g = document.createElementNS(NS, 'g');
      g.dataset.id = n.id;
      if (n.kind === 'heading') { g.setAttribute('role', 'heading'); g.setAttribute('aria-level', '3'); } else {
        g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
        g.addEventListener('click', (e) => { e.stopPropagation(); if (S.dragged) { S.dragged = false; return; } emit('node', n.id, e); });
        g.addEventListener('keydown', (e) => nodeKey(e, n.id));
        g.addEventListener('pointerenter', () => hover(n.id));
        g.addEventListener('pointerleave', () => hover(null));
        g.addEventListener('focus', () => { if (g.matches(':focus-visible')) ensureVisible(n.id); });
      }
      S.gNodes.appendChild(g);
      rec = { el: g, html: '' };
      S.nodeEls.set(n.id, rec);
      fresh.push(n);
      // enter from the left (the words) so the eye reads growth left to right
      const prev = S.pos.get(n.id);
      if (!prev) S.pos.set(n.id, { x: n.x - (n.kind === 'word' ? 0 : 36), y: n.y });
      g.classList.add('enter');
      // options and gaps arrive one after another, top to bottom, so the reveal reads as routes reaching places
      const order = (n.kind === 'option' || n.kind === 'gap') ? fresh.filter((f) => f.kind === 'option' || f.kind === 'gap').length : 0;
      const delay = reducedMotion() ? 0 : Math.min(order * 70, 1400) + (order ? 350 : 0);
      if (delay) g.style.setProperty('--enter-delay', `${delay}ms`);
      if (n.kind === 'word' && ctx.landing === n.id) g.classList.add('landing');
      setTimeout(() => { g.classList.remove('enter', 'landing'); g.style.removeProperty('--enter-delay'); }, 1900 + delay);
    }
    if (rec.html !== html) { rec.el.innerHTML = html; rec.html = html; }
    // a step whose position the funder has just given: let the station answer visibly
    if (n.kind === 'step') {
      const prev = S.stepState.get(n.id);
      const now = n.data.state;
      if (prev !== undefined && prev !== now && now !== 'unanswered') {
        rec.el.classList.add('just-set');
        setTimeout(() => rec.el.classList.remove('just-set'), 2200);
      }
      S.stepState.set(n.id, now);
    }
    rec.el.setAttribute('class', nodeClass(n, ctx) + ['enter', 'landing', 'just-set'].filter((c) => rec.el.classList.contains(c)).map((c) => ` ${c}`).join(''));
    rec.el.setAttribute('aria-label', ariaFor(n, ctx));
    if (n.kind !== 'heading') rec.el.setAttribute('aria-pressed', String(ctx.selected === n.id));
  }
  for (const [id, rec] of S.nodeEls) {
    if (seen.has(id)) continue;
    S.nodeEls.delete(id);
    S.pos.delete(id);
    rec.el.classList.add('leave');
    setTimeout(() => rec.el.parentNode && rec.el.parentNode.removeChild(rec.el), 320);
  }
  // keep DOM order = reading order (words, threat models, steps, options) for keyboard users
  const want = L.nodes.map((n) => S.nodeEls.get(n.id)?.el).filter(Boolean);
  const have = [...S.gNodes.children].filter((el) => !el.classList.contains('leave'));
  if (want.length !== have.length || want.some((el, i) => el !== have[i])) for (const el of want) S.gNodes.appendChild(el);

  // links
  const seenL = new Set();
  for (const l of L.links) {
    seenL.add(l.id);
    let el = S.linkEls.get(l.id);
    if (!el) {
      el = document.createElementNS(NS, 'g');
      el.dataset.id = l.id;
      S.gLinks.appendChild(el);
      S.linkEls.set(l.id, el);
      el.classList.add('enter');
      const tgt = S.nodeEls.get(l.to)?.el.style.getPropertyValue('--enter-delay');
      if (tgt) el.style.setProperty('--enter-delay', tgt);
      setTimeout(() => { el.classList.remove('enter'); el.style.removeProperty('--enter-delay'); }, 900 + (parseInt(tgt, 10) || 0));
      // the reveal: each bundled route draws itself from its station to its group of options
      if ((l.kind === 'bundle' || l.kind === 'line') && !reducedMotion() && S.L && document.body.dataset.stage) {
        el.dataset.draw = '1';
        const d = l.kind === 'line' ? 0 : 200 + 60 * [...S.linkEls.keys()].filter((k) => k.includes('>x:')).length;
        el.style.setProperty('--draw-delay', `${d}ms`);
        setTimeout(() => { delete el.dataset.draw; el.querySelector('.main')?.removeAttribute('pathLength'); }, 1400 + d);
      }
    }
    el.setAttribute('class', linkClass(l, ctx) + (el.classList.contains('enter') ? ' enter' : ''));
    el.style.setProperty('--tm', tmColour(l.template));
    if (l.kind === 'bundle') el.style.setProperty('--bw', (2 + 2.4 * Math.sqrt(l.count || 1)).toFixed(2));
    if (l.kind === 'addresses') {
      el.style.setProperty('--w', (0.6 + 2.6 * Math.max(0, Math.min(1, l.weight)) ** 2).toFixed(2));
      const alloc = ctx.alloc?.[l.to.slice(2)];
      el.style.setProperty('--aw', alloc ? (1.4 + 5 * Math.sqrt(alloc / (ctx.allocMax || alloc))).toFixed(2) : '0.8');
    }
  }
  for (const [id, el] of S.linkEls) {
    if (seenL.has(id)) continue;
    S.linkEls.delete(id);
    el.classList.add('leave');
    setTimeout(() => el.parentNode && el.parentNode.removeChild(el), 320);
  }
  tweenTo(L);
  highlight();
  drawMini();
}

// An empty band shows the shape of what will arrive there, not a sentence about it.
function ghost(b) {
  const cx = b.x + b.w / 2;
  if (b.id === 'words') return `<g class="ghost"><rect x="${b.x + 16}" y="40" width="${b.w - 32}" height="112" rx="10"/><text class="ghost-q" x="${b.x + 30}" y="96">“</text><line x1="${b.x + 52}" x2="${b.x + b.w - 60}" y1="80" y2="80"/><line x1="${b.x + 52}" x2="${b.x + b.w - 100}" y1="102" y2="102"/><line x1="${b.x + 52}" x2="${b.x + b.w - 140}" y1="124" y2="124"/></g>`;
  if (b.id === 'tm') return `<g class="ghost">${[60, 190].map((y) => `<rect x="${b.x + 10}" y="${y}" width="${b.w - 20}" height="62" rx="10"/><rect class="gb" x="${b.x + 10}" y="${y}" width="5" height="62" rx="2"/>`).join('')}</g>`;
  if (b.id === 'steps') return `<g class="ghost"><line class="gl" x1="${b.x + 22}" x2="${b.x + 22}" y1="50" y2="330"/>${[50, 120, 190, 260, 330].map((y) => `<circle cx="${b.x + 22}" cy="${y}" r="7"/><line x1="${b.x + 48}" x2="${b.x + 48 + (y % 3 ? 150 : 110)}" y1="${y}" y2="${y}"/>`).join('')}</g>`;
  return '';
}
function drawBands(L) {
  const h = Math.max(L.extent.h + 40, 560);
  S.gBands.innerHTML = BANDS.map((b, i) => {
    const empty = !L.nodes.some((n) => n.band === b.id && n.kind !== 'heading');
    return `<rect class="band b${i}" x="${b.x - 22}" y="-48" width="${b.w + 44}" height="${h}" rx="18"/>${empty ? ghost(b) : ''}`;
  }).join('');
}

function nodeClass(n, ctx) {
  const c = ['node', n.kind];
  if (n.kind === 'word') c.push(`k-${n.st.kind}`);
  if (n.kind === 'template') { c.push(`st-${n.data.status}`); if (n.data.inference || n.data.status === 'candidate') c.push('inferred'); }
  if (n.kind === 'step') { c.push(`st-${n.data.state}`); if (n.focus) c.push('focus'); if (n.disputed) c.push('disputed'); if (ctx.flips?.includes(`${n.template}:${n.data.step}`)) c.push('flipped'); }
  if (n.kind === 'option') {
    c.push(n.passed ? 'pass' : 'fail');
    if (n.fallback) c.push('fallback');
    if (n.failedList) c.push('failed-list');
    if (n.r.opportunity.private) c.push('private');
    const d = ctx.decisions?.[n.r.id];
    if (d) c.push(`dec-${d.decision}`);
    if (ctx.alloc?.[n.r.id]) c.push('alloc');
    if (['queued', 'running'].includes(n.r.research?.state)) c.push('researching');
    if (ctx.firstReadIvs?.has(n.r.fit.paths[0]?.intervention) || ctx.namedIds?.has(n.r.id)) c.push('in-first-read');
  }
  if (ctx.selected === n.id) c.push('sel');
  return c.join(' ');
}

function linkClass(l, ctx) {
  const c = ['link', `l-${l.kind}`];
  if (l.kind === 'bundle' && !l.count && l.gapHere) c.push('to-gap');
  else if (l.kind === 'bundle' && !l.passing) c.push('fail');
  if (l.kind === 'addresses') { c.push(l.passed ? 'pass' : 'fail'); c.push(l.primary ? 'primary' : 'secondary'); if (ctx.alloc?.[l.to.slice(2)]) c.push('alloc'); }
  return c.join(' ');
}

const tspans = (lines, x, lh) => lines.map((t, i) => `<tspan x="${x}" dy="${i ? lh : 0}">${esc(t)}</tspan>`).join('');

function nodeHtml(n, ctx) {
  const w = n.w, h = n.h;
  switch (n.kind) {
    case 'heading':
      return `<text class="h-label" x="0" y="15">${esc(n.text)}</text>`;
    case 'word': {
      const st = n.st;
      const k = '';
      const marks = (n.marks || []).map((m) => `<rect class="ph" x="${(26 + m.x - 1).toFixed(1)}" y="${50 + m.li * 23 - 15}" width="${(m.w + 2).toFixed(1)}" height="20" rx="3" style="--tm:${tmColour(m.template)}"/><rect class="ph-u" x="${(26 + m.x).toFixed(1)}" y="${50 + m.li * 23 + 4}" width="${m.w.toFixed(1)}" height="1.6" style="--tm:${tmColour(m.template)}"/>`).join('');
      return `<rect class="card" width="${w}" height="${h}" rx="10"/>${marks}
        <text class="qmark" x="9" y="66" aria-hidden="true">“</text>
        <title>${esc(`${KIND_LABEL[st.kind] || st.kind} · ${clock(st.at)}`)}</title>
        <text class="w-t" x="26" y="50">${tspans(n.lines, 26, 23)}</text>`;
    }
    case 'template': {
      const t = n.data;
      const sub = {
        candidate: `Tool inference · ${pct(t.score)}%`, confirmed: '✓ Fits', partly: 'Partly',
        inferred_unconfirmed: 'Tool inference', rejected: '✕ No fit',
      }[t.status] || t.status;
      const label = t.template === 'own-chain' ? 'Yours' : sub;
      return `<rect class="card" width="${w}" height="${h}" rx="10"/>
        <rect class="bar" width="5" height="${h}" rx="2" style="fill:${tmColour(t.template)}"/>
        <text class="t-k${t.status === 'candidate' || t.status === 'inferred_unconfirmed' ? ' inf' : ''}" x="18" y="24">${esc(label)}</text>
        <text class="t-name" x="18" y="46">${tspans(n.lines, 18, 18)}</text>
        <circle class="port" cx="${w}" cy="${h / 2}" r="5" style="stroke:${tmColour(t.template)}"/>`;
    }
    case 'step': {
      const s = n.data;
      const sx = n.disputed ? 30 : 16;
      let state = '';
      if (n.focus) state = 'Now';
      else if (n.disputed) state = s.state === 'partly' ? '≠ Partly' : s.state === 'reject_framing' ? '≠ Framing' : '≠ You differ';
      if (ctx.flips?.includes(`${n.template}:${s.step}`)) state = '⇄ What if';
      const ly = 14 + 13;
      let fork = '';
      if (n.focus) {
        const fy = ly + n.lines.length * 17 + 14;
        const author = ctx.focusAuthor ? `Standard · ${ctx.focusAuthor.split(/\s+/).at(-1)}` : 'Standard';
        fork = `<g class="fork-live${ctx.focusDep?.sub === 'challenge' ? ' taken' : ''}" aria-hidden="true">
          <path class="fl-std" d="M${sx},30 L${sx},${fy - 2} C${sx},${fy + 8} ${sx + 8},${fy + 10} 50,${fy + 10}"/>
          <path class="fl-you" d="M${sx},30 L${sx},${fy - 2} C${sx},${fy + 34} ${sx + 10},${fy + 42} 50,${fy + 42}"/>
          <circle class="fl-end std" cx="50" cy="${fy + 10}" r="3.5"/><circle class="fl-end you" cx="50" cy="${fy + 42}" r="4.5"/>
          <text class="fl-t std" x="60" y="${fy + 15}">${esc(clampLines(wrapText(author, '600 13px "Inter Variable", sans-serif', w - 70), 1)[0])}</text>
          <text class="fl-t you" x="60" y="${fy + 47}">${esc(clampLines(wrapText(ctx.focusDep?.sub === 'challenge' ? 'Yours ≠' : 'Yours ?', '600 13px "Inter Variable", sans-serif', w - 70), 1)[0])}</text></g>`;
      }
      const gapHere = ctx.gapSteps?.has(n.id) && !n.focus;
      return `<rect class="hit" x="0" y="0" width="${w}" height="${h}" rx="8"/>
        <circle class="station" cx="${sx}" cy="22" r="7" style="stroke:${tmColour(n.template)}"/>
        ${n.disputed ? `<circle class="station-std" cx="16" cy="22" r="3.2"/>` : ''}
        <text class="s-label${n.own ? ' own' : ''}" x="44" y="${ly}">${tspans(n.lines, 44, 17)}</text>
        ${state || gapHere ? `<text class="s-state${n.disputed && !n.focus ? ' dispute' : ''}" x="44" y="${ly + n.lines.length * 17 + 5}">${state ? esc(state) : ''}${gapHere ? `<tspan class="s-gap">${state ? '  ' : ''}▨ GAP</tspan>` : ''}</text>` : ''}
        ${fork}`;
    }
    case 'option': {
      const r = n.r;
      const o = r.opportunity;
      const sm = optionSummary(r);
      const fit = Math.max(0, Math.min(1, r.fit.score));
      const ty = 16 + 13;
      const rowY = 16 + n.lines.length * 18 + 14;
      const total = Math.max(1, sm.verified + sm.supported + sm.claimed);
      const seg = (v, cls, x0) => `<rect class="ev ${cls}" x="${x0}" y="${rowY - 7}" width="${Math.max(v ? 3 : 0, (v / total) * 64)}" height="7" rx="1.5"/>`;
      const w1 = (sm.verified / total) * 64, w2 = (sm.supported / total) * 64;
      const d = ctx.decisions?.[r.id];
      const alloc = ctx.alloc?.[r.id];
      const tags = [];
      const askBar = ctx.askMax ? (() => {
        const lo = o.amount?.min || o.amount?.ideal || 0, hi = o.amount?.ideal || lo;
        const W = w - 58, sc = (v) => Math.max(1.5, (W * Math.sqrt(v)) / Math.sqrt(ctx.askMax));
        return `<g class="ask-bar" transform="translate(44,${h - 9})"><rect class="ab-bg" width="${W}" height="4" rx="2"/><rect class="ab-range" width="${sc(hi).toFixed(1)}" height="4" rx="2"/><rect class="ab-min" width="${sc(lo).toFixed(1)}" height="4" rx="2"/>${alloc ? `<rect class="ab-alloc" y="-2" width="${sc(alloc).toFixed(1)}" height="8" rx="2"/>` : ''}</g>`;
      })() : '';
      const flagRow = (n.flags || []).map((row, ri) => `<text class="o-flags" x="44" y="${rowY + 22 + ri * 17}">${row.map(([c, t, tip], i) => `${i ? '<tspan class="o-sep"> · </tspan>' : ''}<tspan class="tag-${c}">${esc(t)}<title>${esc(tip || t)}</title></tspan>`).join('')}</text>`).join('');
      const gateTip = n.passed ? (n.gateBasis === 'lpr' ? 'Passes the quality gate on an exception: track record waived for a small first ask' : n.gateBasis === 'res' ? 'Passes the quality gate on tool research, not a verified record' : 'Passes the quality gate') : 'Fails the quality gate';
      return `<rect class="card" width="${w}" height="${h}" rx="10"/>
        <g class="gate-mark ${n.passed ? 'pass' : 'fail'}${n.gateBasis ? ` basis-${n.gateBasis}` : ''}" transform="translate(22,${ty - 4})"><title>${esc(gateTip)}</title>
          ${n.passed ? '<circle r="9.5"/><path d="M-4.2,0.2 L-1.2,3.2 L4.4,-3"/>' : '<circle r="9.5"/><path d="M-3.4,-3.4 L3.4,3.4 M3.4,-3.4 L-3.4,3.4"/>'}
        </g>
        <text class="o-rank" x="22" y="${ty + 22}" text-anchor="middle">${n.rank ? n.rank : '·'}</text>
        ${(() => { const dv = ctx.delta?.[r.id]; if (dv == null || dv === 0) return ''; const t = dv === 'new' ? 'New' : dv > 0 ? `↑ ${dv}` : `↓ ${-dv}`; const tw = t.length * 6.2 + 14; return `<g class="delta-pill ${dv === 'new' || dv > 0 ? 'up' : 'down'}" transform="translate(40,-9)"><rect width="${tw}" height="18" rx="9"/><text x="${tw / 2}" y="12.5" text-anchor="middle">${esc(t)}</text></g>`; })()}
        ${d ? (() => { const t = `${({ fund: 'Fund', maybe: 'Maybe', pass: 'Pass' })[d.decision] || d.decision}${d.amount && d.decision !== 'pass' ? ` ${money(d.amount)}` : ''}`; const tw = t.length * 6.4 + 14; return `<g class="dec-pill ${esc(d.decision)}" transform="translate(${w - tw - 8},-9)"><rect width="${tw}" height="18" rx="9"/><text x="${tw / 2}" y="12.5" text-anchor="middle">${esc(t)}</text></g>`; })() : ''}
        <text class="o-title" x="44" y="${ty}">${tspans(n.lines, 44, 18)}</text>
        <g class="row-fit"><text class="o-k" x="44" y="${rowY}">Fit</text>
        <rect class="fit-bg" x="66" y="${rowY - 7}" width="56" height="7" rx="1.5"/>
        <rect class="fit-v" x="66" y="${rowY - 7}" width="${(56 * fit).toFixed(1)}" height="7" rx="1.5" style="fill:${tmColour(r.fit.paths[0]?.template)}"/>
        <text class="o-num" x="128" y="${rowY}">${pct(fit)}</text>
        <text class="o-k" x="160" y="${rowY}">Evidence<title>${esc(`${sm.verified} verified · ${sm.supported} supported by tool research · ${sm.claimed} claimed by applicant`)}</title></text>
        <g class="evm">${seg(sm.verified, 'v', 224)}${seg(sm.supported, 's', 224 + w1)}${seg(sm.claimed, 'c', 224 + w1 + w2)}</g></g>
        <g class="row-ev"><text class="o-ev" x="44" y="${rowY}"><tspan class="v">${sm.verified} verified</tspan><tspan> · </tspan><tspan class="s">${sm.supported} researched</tspan><tspan> · </tspan><tspan class="c">${sm.claimed} claimed</tspan>${sm.contradicted ? `<tspan> · </tspan><tspan class="x">${sm.contradicted} contradicted</tspan>` : ''}</text></g>
        ${alloc && !d ? (() => { const t = `${money(alloc)}`; const tw = t.length * 6.2 + 14; return `<g class="alloc-pill" transform="translate(${w - tw - 8},-9)"><rect width="${tw}" height="18" rx="9"/><text x="${tw / 2}" y="12.5" text-anchor="middle">${esc(t)}</text></g>`; })() : ''}
        ${flagRow}${askBar}`;
    }
    case 'more':
      return `<rect class="mr-hit" width="${w}" height="${h}" rx="8"/><text class="mr-t" x="14" y="19">${n.open ? '− Fewer' : `+ ${n.hidden} more`}</text>`;
    case 'warn':
      return `<rect class="card" width="${w}" height="${h}" rx="10"/><rect class="bar" width="5" height="${h}" rx="2"/>
        <text class="wn-k" x="20" y="24">⚠ Fallback</text>
        <text class="wn-t" x="20" y="46">${tspans(n.lines, 20, 17)}</text>`;
    case 'terminal': {
      const bits = [n.failedGroup ? `✕ ${n.count}` : nOf(n.count, 'option')];
      if (!n.failedGroup && n.count) bits.push(`✓ ${n.passing}`);
      if (n.gapHere) bits.push(`▨ ${n.gapCount || 1}`);
      return `<rect class="x-hit" width="${w}" height="${h}" rx="8"/>
        ${n.failedGroup ? '<circle class="x-dot fail" cx="0" cy="17" r="5.5"/>' : `<circle class="x-dot" cx="0" cy="17" r="5.5" style="stroke:${tmColour(n.template)}"/>`}
        <text class="x-label" x="14" y="21">${tspans(n.lines, 14, 16)}</text>
        <text class="x-sub" x="14" y="${21 + n.lines.length * 16 + 1}">${esc(bits.join('  '))}<title>${esc(`${nOf(n.count, 'option')}${n.failedGroup ? ' that fail the gate' : `, ${passes(n.passing)} the gate`}${n.gapHere ? `, ${nOf(n.gapCount || 1, 'gap')}` : ''}`)}</title></text>`;
    }
    case 'gap': {
      const g = n.g;
      return `<rect class="ground-fill" width="${w}" height="${h}" rx="10"/>
        <rect class="card" width="${w}" height="${h}" rx="10"/>
        <title>${esc(`${g.supply_passing ? `${nOf(g.supply_passing, 'open option')} of this kind ${passes(g.supply_passing)} the gate` : 'Nothing open of this kind passes the gate'}${g.gap_level ? ` · ${g.gap_level}` : ''}`)}</title>
        <text class="g-k" x="16" y="24">▨ ${g.gap_level === 'likely gap' || !g.supply_passing ? 'Gap' : 'Thin'} · ✓ ${g.supply_passing || 0}</text>
        <text class="g-name" x="16" y="46">${tspans(n.lines, 16, 17)}</text>
        <text class="g-go" x="16" y="${46 + n.lines.length * 17 + 16}">Plan →</text>`;
    }
    case 'firstread': {
      const c = n.cmp;
      return `<rect class="card" width="${w}" height="${h}" rx="10"/>
        <g class="seal" transform="translate(22,24)" aria-hidden="true"><rect x="-7" y="-3" width="14" height="11" rx="2"/><path d="M-4,-3 v-3 a4,4 0 0 1 8,0 v3"/></g>
        <text class="fr-k" x="38" y="28">First read<title>${esc(`Sealed ${clock(c.first_read.at)}; it cannot be edited`)}</title></text>
        <text class="fr-t" x="20" y="56">${tspans(n.lines, 20, 21)}</text>
        <line class="fr-rule" x1="20" x2="${w - 20}" y1="${58 + n.lines.length * 21 - 6}" y2="${58 + n.lines.length * 21 - 6}"/>
        ${(() => { let yy = 58 + n.lines.length * 21 + 12; return n.rows.map((r) => { const out = `<text class="fr-rk ${r.cls}" x="20" y="${yy}">${esc(r.k)}</text><text class="fr-rv ${r.cls}" x="92" y="${yy}">${tspans(r.lines, 92, 16)}</text>`; yy += r.lines.length * 16 + 6; return out; }).join(''); })()}`;
    }
    case 'sealed': {
      const count = ctx.openCount;
      const cy = Math.min(150, h / 2 - 30);
      const msg = n.stage === 'first_read' ? 'Seal your first read to open' : 'Sealed';
      const sub = '';
      return `<rect class="ground-fill" width="${w}" height="${h}" rx="14"/>
        <rect class="card" width="${w}" height="${h}" rx="14"/>
        <g class="seal big" transform="translate(${w / 2},${cy})" aria-hidden="true"><rect x="-11" y="-4" width="22" height="17" rx="3"/><path d="M-6.5,-4 v-5 a6.5,6.5 0 0 1 13,0 v5"/></g>
        <text class="sd-t" x="${w / 2}" y="${cy + 46}" text-anchor="middle">${esc(msg)}</text>
        ${count ? `<text class="sd-c" x="${w / 2}" y="${cy + 70}" text-anchor="middle">${count} open asks<title>Open asks from Manifund and grantmaking.ai</title></text>` : ''}`;
    }
    default: return '';
  }
}

function ariaFor(n, ctx) {
  switch (n.kind) {
    case 'word': return `Your words (${KIND_LABEL[n.st.kind] || n.st.kind}): ${n.st.text}`;
    case 'template': return `Threat model: ${n.data.text}. ${n.data.status === 'candidate' ? `Tool inference, match ${pct(n.data.score)}%` : `Status: ${n.data.status}`}. Open details.`;
    case 'step': return `Step: ${n.own ? n.data.description || n.data.text : n.data.text}. ${n.focus ? 'The crux being asked now.' : `You ${STANCE_LABEL[n.data.state] || n.data.state}.`} Open details.`;
    case 'option': {
      const sm = optionSummary(n.r);
      return `${n.rank ? `Option ${n.rank}` : 'Close fit outside the shortlist'}: ${n.r.opportunity.title}. Quality gate: ${n.passed ? 'passed' : 'failed'}. Fit ${pct(n.r.fit.score)}. Ask ${sm.ask}. ${nOf(sm.verified, 'verified record')}, ${nOf(sm.supported, 'claim')} supported by tool research, ${sm.claimed} only claimed. Open details.`;
    }
    case 'gap': return `Gap: ${n.g.title}. ${n.g.step_label}. Open the plan.`;
    case 'warn': return n.lines.join(' ');
    case 'more': return n.open ? 'Show fewer options on this route' : `Show ${n.hidden} more options on this route`;
    case 'terminal': return `Options via the step ${n.lines.join(' ')}: ${nOf(n.count, 'option')}, ${passes(n.passing)} the gate${n.gapHere ? ', and empty ground' : ''}. Select to light their routes.`;
    case 'firstread': return `Your first read, sealed: ${n.cmp.first_read.text}. Open the comparison.`;
    case 'sealed': return `Funding options are sealed until you record your first read. ${ctx.openCount || ''} open asks considered.`;
    default: return n.text || '';
  }
}

// ---------------------------------------------------------------- geometry and animation
function stationX(n) { return n.x + (n.disputed ? 30 : 16); }
function linkPath(l, P) {
  const g = (id) => { const n = S.L.byId[id]; const p = P.get(id) || n; return { ...n, x: p.x, y: p.y }; };
  if (l.kind === 'line') {
    const t = g(l.from);
    const st = l.stations.map(g);
    if (!st.length) return '';
    const x0 = t.x + t.w, y0 = t.y + t.h / 2;
    const spine = st[0].x + 16;
    let d = `M${x0},${y0} C${x0 + 50},${y0} ${spine - 46},${st[0].y + 22} ${spine - 14},${st[0].y + 22} L${spine},${st[0].y + 22}`;
    let std = '';
    for (let i = 0; i < st.length; i++) {
      const s = st[i];
      const cy = s.y + 22;
      if (i > 0) d += ` L${spine},${cy - (s.disputed ? 16 : 0)}`;
      if (s.disputed) {
        if (i === 0) d += ` M${spine},${cy - 16}`;
        d += ` C${spine},${cy - 6} ${spine + 14},${cy - 8} ${spine + 14},${cy} C${spine + 14},${cy + 8} ${spine},${cy + 6} ${spine},${cy + 16}`;
        std += `M${spine},${cy - 16} L${spine},${cy + 16} `;
      }
    }
    return { d, std };
  }
  const a = g(l.from), b = g(l.to);
  let x1, y1, x2, y2;
  if (l.kind === 'matched' || l.kind === 'own') { x1 = a.x + a.w; y1 = a.y + Math.min(a.h / 2, 46); x2 = b.x; y2 = b.y + b.h / 2; }
  else if (l.kind === 'fr') {
    const xa = a.x + a.w, ya = a.y + a.h - 24, xb = b.x + b.w, yb = b.y + 22;
    return { d: `M${xa},${ya} C${xa + 26},${ya} ${xb + 26},${yb} ${xb},${yb}` };
  }
  else if (l.kind === 'bundle') { x1 = a.x + Math.min(a.w, 44 + (a.labelW || a.w) + 10); y1 = a.y + 22; x2 = b.x - 6; y2 = b.y + 17; }
  else if (l.kind === 'position') { x1 = a.x + a.w; y1 = a.y + Math.min(a.h / 2, 46); x2 = stationX(b) - 8; y2 = b.y + 22; }
  else { x1 = a.x + Math.min(a.w, 44 + (a.labelW || a.w) + 10); y1 = a.y + 22; x2 = b.x; y2 = b.y + Math.min(28, b.h / 2); }
  const mx = (x1 + x2) / 2;
  return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` };
}

function drawLinks(P) {
  for (const l of S.L.links) {
    const el = S.linkEls.get(l.id);
    if (!el) continue;
    const { d, std } = linkPath(l, P) || {};
    if (!d) continue;
    {
      const title = l.kind === 'fr' ? 'In your first read: the same kind of work' : l.kind === 'bundle' ? `${nOf(l.count, 'option')} via this step, ${passes(l.passing)} the gate` : l.kind === 'matched' ? `Tool inference: matched on ${l.phrases.map((p) => `“${p}”`).join(', ')}` : l.kind === 'addresses' ? `${l.passed ? 'Gate passed' : 'Gate failed'} · via ${l.intervention || 'this step'} · fit contribution ${pct(l.weight)}` : l.kind === 'position' ? 'Your words on this step' : l.kind === 'gap' ? 'No gate-passing option here' : '';
      if (!el.firstChild) el.innerHTML = `${l.kind === 'line' ? '<path class="std"/>' : ''}<path class="halo"/><path class="main"><title></title></path>`;
      const t = el.querySelector('title');
      if (t && t.textContent !== title) t.textContent = title;
    }
    el.querySelectorAll('.main,.halo').forEach((p) => p.setAttribute('d', d));
    if (el.dataset.draw) el.querySelector('.main')?.setAttribute('pathLength', '1');
    if (l.kind === 'line') el.querySelector('.std').setAttribute('d', std || '');
  }
}

function placeNodes(P) {
  for (const n of S.L.nodes) {
    const rec = S.nodeEls.get(n.id);
    const p = P.get(n.id) || n;
    if (rec) rec.el.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
  }
}

function tweenTo(L) {
  const from = new Map();
  for (const n of L.nodes) from.set(n.id, S.pos.get(n.id) || { x: n.x, y: n.y });
  const to = new Map(L.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
  cancelAnimationFrame(S.anim);
  const dur = reducedMotion() ? 0 : 620;
  const t0 = performance.now();
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const step = (now) => {
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    const e = ease(t);
    const P = new Map();
    for (const [id, b] of to) { const a = from.get(id); P.set(id, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }); }
    placeNodes(P); drawLinks(P);
    for (const [id, p] of P) S.pos.set(id, p);
    if (t < 1) S.anim = requestAnimationFrame(step);
  };
  S.anim = requestAnimationFrame(step);
  if (!dur) step(t0 + 1);
}

// ---------------------------------------------------------------- highlighting
function hover(id) {
  // while the demo persona plays, a resting pointer must not dim the map
  if (id && document.body.dataset.demo === 'running') return;
  S.hover = id; highlight();
}
export function highlight() {
  if (!S.L) return;
  const focusId = S.hover || S.ctx.selected;
  const c = focusId && S.L.byId[focusId] ? connected(S.L, focusId) : null;
  const filter = S.ctx.filterIds;
  for (const [id, rec] of S.nodeEls) {
    rec.el.classList.toggle('hl', !!c && c.nodes.has(id));
    rec.el.classList.toggle('dim', (!!c && !c.nodes.has(id)) || (!c && !!filter && id.startsWith('o:') && !filter.has(id)));
    rec.el.classList.toggle('hover', S.hover === id);
  }
  for (const [id, el] of S.linkEls) {
    el.classList.toggle('hl', !!c && c.links.has(id));
    el.classList.toggle('dim', !!c && !c.links.has(id));
  }
}
export function setHover(id) { hover(id); }

// ---------------------------------------------------------------- pan and zoom
function applyView() {
  const { x, y, k } = S.view;
  S.vp.setAttribute('transform', `translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${k.toFixed(4)})`);
  const heads = $('#band-heads', S.host);
  if (heads) {
    heads.innerHTML = BANDS.map((b) => {
      const left = x + b.x * k, width = b.w * k;
      const c = S.ctx.bandCounts?.[b.id];
      const tip = { words: `${c} statements, verbatim`, steps: `${c} where you differ`, options: `${c} shortlisted` }[b.id];
      return `<h2 class="bh${width < 70 ? ' sr' : ''}" style="left:${left.toFixed(1)}px;width:${width.toFixed(1)}px"><span class="bh-t"><span class="bh-n" aria-hidden="true">${b.n}</span>${esc(b.title)}${c ? `<span class="bh-c${b.id === 'steps' ? ' dif' : ''}" title="${esc(tip)}">${b.id === 'steps' ? '≠ ' : ''}${c}<span class="sr"> ${esc(tip.replace(/^\d+ /, ''))}</span></span>` : ''}</span></h2>`;
    }).join('');
  }
  drawMini();
}
function rect() { return S.host.getBoundingClientRect(); }
export function zoomAt(f, cx, cy) {
  const r = rect();
  cx ??= r.width / 2; cy ??= r.height / 2;
  const k = Math.max(0.18, Math.min(2.6, S.view.k * f));
  const ratio = k / S.view.k;
  S.view = clampView({ k, x: cx - (cx - S.view.x) * ratio, y: cy - (cy - S.view.y) * ratio });
  S.userMoved = true;
  applyView();
}
function panBy(dx, dy) { S.view = clampView({ ...S.view, x: S.view.x + dx, y: S.view.y + dy }); S.userMoved = true; applyView(); }
// The map can never be pushed off the screen: at least a strip of it always stays in view, so there is always a way back.
function clampView(v) {
  if (!S.L) return v;
  // keep real places in view, not just empty ground: bound by the nodes, not the whole extent
  if (S.boundsFor !== S.L) {
    const ns = S.L.nodes.filter((n) => n.kind !== 'heading');
    S.bounds = ns.length ? { x: Math.min(...ns.map((n) => n.x)), y: Math.min(...ns.map((n) => n.y)), r: Math.max(...ns.map((n) => n.x + n.w)), b: Math.max(...ns.map((n) => n.y + n.h)) } : null;
    S.boundsFor = S.L;
  }
  const B = S.bounds;
  const r = rect(), E = B ? { x: B.x, y: B.y, w: B.r - B.x, h: B.b - B.y } : S.L.extent, m = Math.min(160, r.width / 3, r.height / 3);
  const left = v.x + E.x * v.k, right = v.x + (E.x + E.w) * v.k, top = v.y + E.y * v.k, bottom = v.y + (E.y + E.h) * v.k;
  let { x, y } = v;
  if (right < m) x += m - right; else if (left > r.width - m) x -= left - (r.width - m);
  if (bottom < m) y += m - bottom; else if (top > r.height - m) y -= top - (r.height - m);
  // and at least one place on screen: if none is, bring the nearest one just inside the edge
  const ns = S.L.nodes.filter((n) => n.kind !== 'heading');
  const sc = (n) => ({ cx: x + (n.x + n.w / 2) * v.k, cy: y + (n.y + n.h / 2) * v.k });
  if (ns.length && !ns.some((n) => { const c = sc(n); return c.cx > 0 && c.cx < r.width && c.cy > 0 && c.cy < r.height; })) {
    const mid = { cx: r.width / 2, cy: r.height / 2 };
    const near = ns.map((n) => ({ n, c: sc(n) })).sort((a, b) => Math.hypot(a.c.cx - mid.cx, a.c.cy - mid.cy) - Math.hypot(b.c.cx - mid.cx, b.c.cy - mid.cy))[0].c;
    x += Math.min(Math.max(near.cx, m), r.width - m) - near.cx;
    y += Math.min(Math.max(near.cy, m), r.height - m) - near.cy;
  }
  return { ...v, x, y };
}

function wirePanZoom() {
  const el = S.host;
  const pts = new Map();
  let last = null, pinch = null, moved = 0, downOnBg = false, onNode = false, captured = false;
  el.addEventListener('wheel', (e) => {
    if (e.target.closest('.minimap,.zoom')) return;
    e.preventDefault();
    const r = rect();
    // trackpad: two fingers pan, pinch (sent as Ctrl + wheel) zooms. A mouse wheel (whole notches, no sideways
    // movement) zooms about the pointer, as on a map; Shift + wheel pans sideways.
    const notch = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY) && e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0);
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0045), e.clientX - r.left, e.clientY - r.top);
    else if (e.shiftKey) panBy(-(e.deltaX || e.deltaY), 0);
    else if (notch) zoomAt(e.deltaY > 0 ? 1 / 1.15 : 1.15, e.clientX - r.left, e.clientY - r.top);
    else panBy(-e.deltaX, -e.deltaY);
  }, { passive: false });
  // a drag pans from anywhere on the map, nodes included; a click without a drag still opens the node
  el.addEventListener('pointerdown', (e) => {
    downOnBg = false;
    if (e.button > 0 || e.target.closest('.minimap,.zoom,button,a')) return;
    onNode = !!e.target.closest('.node');
    downOnBg = !onNode;
    S.dragged = false;
    captured = !onNode;
    if (captured) el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    last = { x: e.clientX, y: e.clientY }; moved = 0;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; }
    el.classList.add('grabbing');
  });
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = rect();
      zoomAt(d / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch.d = d;
      return;
    }
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) { S.dragged = true; if (!captured) { captured = true; try { el.setPointerCapture(e.pointerId); } catch { /* pointer gone */ } } }
    if (onNode && moved <= 6) return;
    last = { x: e.clientX, y: e.clientY };
    panBy(dx, dy);
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) { el.classList.remove('grabbing'); if (downOnBg && moved < 4 && e.type === 'pointerup') emit('background'); downOnBg = false; }
    if (pts.size === 1) last = [...pts.values()][0];
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('dblclick', (e) => { if (!e.target.closest('.node,.minimap,.zoom,button,a')) autoFrame({ all: true }); });
  el.addEventListener('pointercancel', up);
  document.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input,textarea,select,[contenteditable],#panel,#railpanel,#dock') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (matchMedia('(max-width: 760px)').matches) return;
    const k = e.key;
    if (k === '+' || k === '=') { zoomAt(1.2); e.preventDefault(); }
    else if (k === '-' || k === '_') { zoomAt(1 / 1.2); e.preventDefault(); }
    else if (k === '0') { autoFrame({ all: true }); e.preventDefault(); }
    else if ((e.target === el || e.target === document.body) && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) {
      const s = 60;
      panBy(k === 'ArrowLeft' ? s : k === 'ArrowRight' ? -s : 0, k === 'ArrowUp' ? s : k === 'ArrowDown' ? -s : 0);
      e.preventDefault();
    }
  });
}

/** Keyboard movement between nodes: up and down within a band, left and right along links. */
function nodeKey(e, id) {
  const n = S.L?.byId[id];
  if (!n) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('node', id, e); return; }
  const focusNode = (nid) => { const rec = S.nodeEls.get(nid); if (rec) { rec.el.focus({ preventScroll: true }); ensureVisible(nid); } };
  const inBand = S.L.nodes.filter((m) => m.band === n.band && m.kind !== 'heading').sort((a, b) => a.y - b.y);
  const i = inBand.indexOf(n);
  if (e.key === 'ArrowDown' && inBand[i + 1]) { e.preventDefault(); focusNode(inBand[i + 1].id); }
  else if (e.key === 'ArrowUp' && inBand[i - 1]) { e.preventDefault(); focusNode(inBand[i - 1].id); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const right = e.key === 'ArrowRight';
    const cands = [];
    for (const l of S.L.links) {
      if (l.kind === 'line') { if (right && l.from === id) cands.push(l.stations[0]); if (!right && l.stations.includes(id)) cands.push(l.from); continue; }
      if (right && l.from === id) cands.push(l.to);
      if (!right && l.to === id) cands.push(l.from);
    }
    const best = cands.map((c) => S.L.byId[c]).filter(Boolean).sort((a, b) => Math.abs(a.y - n.y) - Math.abs(b.y - n.y))[0];
    if (best) focusNode(best.id);
    else {
      const bi = BANDS.findIndex((b) => b.id === n.band) + (right ? 1 : -1);
      const band = BANDS[bi];
      const near = band && S.L.nodes.filter((m) => m.band === band.id && m.kind !== 'heading').sort((a, b) => Math.abs(a.y - n.y) - Math.abs(b.y - n.y))[0];
      if (near) focusNode(near.id);
    }
  }
}

function insets() {
  const r = rect();
  const ins = { top: 52, left: 64, right: 16, bottom: 16 }; // left gutter keeps the zoom stack and key off the funder's words
  const dock = document.querySelector('#dock:not([hidden])');
  if (dock && getComputedStyle(dock).position === 'absolute' && !dock.classList.contains('mini')) {
    const d = dock.getBoundingClientRect();
    if (d.left > r.left + r.width / 2) ins.right = Math.max(ins.right, r.right - d.left + 16);
  }
  const rp = document.querySelector('#railpanel[data-open="true"]');
  if (rp && rp.offsetWidth < r.width * 0.75) ins.left = Math.max(ins.left, rp.offsetWidth + 16);
  const panel = document.querySelector('#panel[data-open="true"]');
  if (panel && panel.offsetWidth < r.width * 0.8) ins.right = Math.max(ins.right, panel.offsetWidth + 16);
  return { ...ins, w: r.width, h: r.height };
}

/** With a panel open, move the left edge of the view to a band boundary so no band is shown as scraps. */
function snapToBand(target, keepId) {
  if (!document.querySelector('#panel[data-open="true"], #railpanel[data-open="true"]')) return target;
  const I = insets();
  const k = target.k;
  const left = (6 - target.x) / k;
  if (left <= BANDS[0].x - 22 + 4) return target; // the map's own left edge is in view: nothing is cut
  // the first band whose right edge lies past the screen's left edge (the view may start in a gap between bands)
  const band = BANDS.find((b) => left < b.x + b.w + 22);
  if (!band) return target;
  // keep the given place in view; with none given, keep the options band (what a panel is usually about)
  const ob = BANDS[BANDS.length - 1];
  const keep = (keepId && S.L?.byId[keepId]) || { x: ob.x, w: ob.w };
  const fits = (x) => x + (keep.x + keep.w) * k <= I.w - I.right + 1 && x + keep.x * k >= I.left - 1;
  const edge = 6; // align to the screen edge so the band before is wholly off-screen, not shown as scraps
  const atStart = edge - (band.x - 22) * k; // show the whole band
  const next = BANDS[BANDS.indexOf(band) + 1];
  const atNext = next ? edge - (next.x - 22) * k : null; // or start cleanly at the next one
  // of the clean positions that keep it in view, take the one nearest to where the camera was going
  const ok = [atStart, atNext].filter((x) => x != null && fits(x));
  if (!ok.length) return target;
  ok.sort((a, b) => Math.abs(a - target.x) - Math.abs(b - target.x));
  return { ...target, x: ok[0] };
}
function animateView(target) {
  cancelAnimationFrame(S.camAnim);
  const from = { ...S.view };
  const dur = reducedMotion() ? 0 : 700;
  const t0 = performance.now();
  const ease = (t) => 1 - (1 - t) ** 3;
  const step = (now) => {
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    const e = ease(t);
    S.view = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k + (target.k - from.k) * e };
    applyView();
    if (t < 1) S.camAnim = requestAnimationFrame(step);
  };
  S.camAnim = requestAnimationFrame(step);
  if (!dur) step(t0 + 1);
  return target;
}

/** Frame the map. all: fit everything; focus: a node id to keep in view; bandsTo: rightmost band to include. */
export function autoFrame({ all = false, focus = null, bandsTo = null, minK = 0.56, overview = false, floor = 0.3 } = {}) {
  if (!S.L) return;
  const I = insets();
  const aw = Math.max(200, I.w - I.left - I.right), ah = Math.max(200, I.h - I.top - I.bottom);
  const E = S.L.extent;
  let x0 = E.x, x1 = E.x + E.w;
  if (bandsTo) { const b = BANDS.find((bb) => bb.id === bandsTo); x1 = b.x + b.w + 40; }
  const y0 = E.y + 40, y1 = E.y + E.h;
  let k = Math.min(1.1, aw / (x1 - x0), ah / (y1 - y0));
  let cy = (y0 + y1) / 2;
  if ((y1 - y0) * k <= ah) cy = y0 - 40 + ah / k / 2; // content shorter than the screen: anchor it to the top like a page
  const kW = Math.min(1.1, aw / (x1 - x0));
  if (!all && k < minK) {
    k = Math.max(Math.min(kW, minK), Math.min(kW, 0.9));
    const f = focus && S.L.byId[focus];
    const visH = ah / k;
    cy = f ? Math.min(Math.max(f.y + f.h / 2, y0 + visH / 2), y1 - visH / 2) : y0 + visH / 2;
  }
  if (all && k < 0.5 && !overview) { k = Math.min(kW, 0.95); cy = y0 + ah / k / 2; } // too tall to fit: fit the width, read from the top
  if (overview && k < floor) { k = Math.min(kW, floor + 0.12); cy = y0 + ah / k / 2; }
  let cx = (x0 + x1) / 2;
  // a panel beside the map: keep text readable and keep the right-hand bands (routes and options) in view
  const panelOpen = !!document.querySelector('#panel[data-open="true"]');
  if (all && panelOpen && !overview && k < 0.72) {
    k = 0.72;
    cx = x1 - aw / k / 2;
    cy = y0 + ah / k / 2;
  }
  S.userMoved = false;
  S.fitView = null;
  return animateView(snapToBand({ k, x: I.left + aw / 2 - cx * k, y: I.top + ah / 2 - cy * k }, null));
}

export function ensureVisible(id, { centre = false } = {}) {
  const n = S.L?.byId[id];
  if (!n) return;
  const I = insets();
  const { x, y, k } = S.view;
  const sx = x + n.x * k, sy = y + n.y * k, sw = n.w * k, sh = n.h * k;
  const inView = sx >= I.left && sx + sw <= I.w - I.right && sy >= I.top && sy + sh <= I.h - I.bottom;
  if (inView && !centre) return;
  const aw = I.w - I.left - I.right, ah = I.h - I.top - I.bottom;
  if (centre || k < 0.5) {
    const kk = Math.max(k, 0.7);
    animateView({ k: kk, x: I.left + aw / 2 - (n.x + n.w / 2) * kk, y: I.top + ah / 2 - (n.y + n.h / 2) * kk });
    return;
  }
  // the smallest move that brings the place into view, so the map does not lurch
  const pad = 24;
  let dx = 0, dy = 0;
  if (sw + 2 * pad > aw) dx = I.left + pad - sx;
  else if (sx < I.left + pad) dx = I.left + pad - sx;
  else if (sx + sw > I.w - I.right - pad) dx = I.w - I.right - pad - (sx + sw);
  if (sh + 2 * pad > ah) dy = I.top + pad - sy;
  else if (sy < I.top + pad) dy = I.top + pad - sy;
  else if (sy + sh > I.h - I.bottom - pad) dy = I.h - I.bottom - pad - (sy + sh);
  animateView(snapToBand({ k, x: x + dx, y: y + dy }, id));
}

// ---------------------------------------------------------------- minimap
function drawMini() {
  const mm = $('#minimap', S.host);
  if (!mm || !S.L) return;
  const r = rect();
  const E = S.L.extent;
  const { x, y, k } = S.view;
  const vis = { x: -x / k, y: -y / k, w: r.width / k, h: r.height / k };
  const covers = vis.x <= E.x + 10 && vis.y <= E.y + 50 && vis.x + vis.w >= E.x + E.w - 10 && vis.y + vis.h >= E.y + E.h - 10;
  // shown when asked for, or automatically once the user has zoomed in and sees less than a third of the map
  const zoomedIn = S.userMoved && (vis.w * vis.h) / (E.w * E.h) < 0.33;
  mm.hidden = !(S.miniOn || zoomedIn) || r.width < 700 || document.querySelector('#railpanel[data-open="true"]') !== null || document.body.dataset.stage !== 'results';
  if (mm.hidden) return;
  const W = 168, s = W / E.w, H = Math.min(150, E.h * s);
  const svg = $('#mini-svg', mm);
  svg.setAttribute('viewBox', `${E.x} ${E.y} ${E.w} ${E.h}`);
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
  const fill = (n) => (n.kind === 'template' || n.kind === 'step' ? tmColour(n.template) : n.kind === 'option' ? (n.passed ? 'var(--pass)' : 'var(--fail)') : null);
  svg.innerHTML = BANDS.map((b) => `<rect class="mm-band" x="${b.x - 16}" y="${E.y + 30}" width="${b.w + 32}" height="${E.h - 40}" rx="24"/>`).join('')
    + S.L.nodes.filter((n) => n.kind !== 'heading').map((n) => (n.kind === 'step'
      ? `<circle cx="${n.x + 16}" cy="${n.y + 22}" r="14" style="fill:${fill(n)}"/>`
      : `<rect class="mm-${n.kind}" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14"${fill(n) ? ` style="fill:${fill(n)}"` : ''}/>`)).join('')
    + `<rect class="mm-view" x="${vis.x}" y="${vis.y}" width="${vis.w}" height="${vis.h}" rx="16"/>`;
}
function miniJump(e) {
  const svg = $('#mini-svg', S.host);
  const move = (ev) => {
    const b = svg.getBoundingClientRect();
    const E = S.L.extent;
    const s = b.width / E.w;
    const wx = E.x + (ev.clientX - b.left) / s, wy = E.y + (ev.clientY - b.top) / s;
    const r = rect();
    S.view = { ...S.view, x: r.width / 2 - wx * S.view.k, y: r.height / 2 - wy * S.view.k };
    applyView();
  };
  e.preventDefault();
  move(e);
  const mm = $('#minimap', S.host);
  mm.setPointerCapture(e.pointerId);
  const mv = (ev) => move(ev);
  mm.addEventListener('pointermove', mv);
  mm.addEventListener('pointerup', () => mm.removeEventListener('pointermove', mv), { once: true });
}

export function focusNodeEl(id) { const rec = S.nodeEls.get(id); if (rec) rec.el.focus({ preventScroll: true }); }
export const canvasState = S;
export { WORLD_W, tmIndex };
