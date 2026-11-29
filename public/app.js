// ThesisMap front end. Plain JS, no build step. All applicant text is escaped before rendering.
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n == null || isNaN(n) ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}m` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const link = (u, text) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const state = { session: null, results: null, filter: null, demo: false, statuses: {}, status: null };

// ---------- views ----------
function show(view) {
  for (const v of ['chat', 'results', 'data', 'log', 'eval']) $(`#view-${v}`).classList.toggle('hidden', v !== view);
}

async function renderStatus() {
  const s = state.status = await api('/api/status');
  const asOf = s.data.generated_at ? new Date(s.data.generated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
  $('#statusbar').innerHTML = [
    `<span class="pill ${s.data.count ? 'on' : 'off'}">${s.data.count} open opportunities · Manifund ${s.data.sources?.manifund?.count ?? 0}, grantmaking.ai ${s.data.sources?.grantmaking_ai?.count ?? 0} · fetched ${esc(asOf)}</span>`,
    `<span class="pill on">${s.library.templates} threat-model templates</span>`,
    `<span class="pill ${s.llm.enabled ? 'on' : 'off'}" title="${esc(s.llm.reason || s.llm.model || '')}">LLM assist ${s.llm.enabled ? 'on' : 'off (deterministic matcher)'}</span>`,
    `<span class="pill ${s.reliability.configured ? 'on' : 'off'}" title="${esc(s.reliability.note)}">Reliability API ${s.reliability.configured ? 'connected' : 'not connected'}</span>`,
    `<span class="pill ${s.private.applications || s.private.talent ? 'on' : 'off'}">Private stack: ${s.private.applications} applications, ${s.private.talent} people (local only)</span>`,
  ].join('');
}

// ---------- conversation ----------
async function startSession(persona = null) {
  state.results = null; state.filter = null; state.statuses = {};
  state.session = await api('/api/sessions', { method: 'POST', body: { persona } });
  store.set('thesismap.session', state.session.id);
  show('chat');
  renderChat();
}

async function send(input) {
  if (!state.session) return;
  $('#send').disabled = true;
  try {
    state.session = await api(`/api/sessions/${state.session.id}/reply`, { method: 'POST', body: input });
  } catch (e) { alert(e.message); }
  $('#send').disabled = false;
  $('#input').value = '';
  renderChat();
  if (state.session.stage === 'results') await loadResults();
}

function lastTool() { return [...state.session.turns].reverse().find((t) => t.role === 'tool'); }

function renderChat() {
  const s = state.session;
  const chat = $('#chat');
  chat.innerHTML = s.turns.map((t, i) => renderTurn(t, i === s.turns.length - 1 || t === lastTool())).join('');
  chat.scrollTop = chat.scrollHeight;
  const lt = lastTool();
  const p = lt?.progress;
  if (p) { $('#progress .bar').style.width = `${Math.round((100 * p.step) / p.of)}%`; $('#progress .label').textContent = `Step ${p.step} of ${p.of}${lt.card?.type === 'crux' ? ` · question ${lt.card.n} of ${lt.card.of} on cruxes` : ''} · any question can be skipped`; }
  // chips
  const chips = $('#chips');
  chips.innerHTML = (lt?.chips || []).map((c) => `<button type="button" data-choice="${esc(c.choice)}">${esc(c.label)}</button>`).join('');
  chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => send({ choice: b.dataset.choice, text: $('#input').value })));
  const confirmStage = s.stage === 'confirm';
  $('#composer .row').classList.toggle('hidden', confirmStage || s.stage === 'results');
  if (s.stage === 'results') chips.innerHTML = '<button type="button" id="see-results" class="primary">See your map and shortlist</button>';
  $('#see-results')?.addEventListener('click', loadResults);
  if (confirmStage) wireConfirm();
  if (s.stage === 'summary') wireSummary();
  renderWords();
}

function renderTurn(t, live) {
  if (t.role === 'funder') return `<div class="msg funder">${esc(t.text)}</div>`;
  let html = `<div class="msg tool">${esc(t.text)}`;
  if (t.card?.type === 'crux') {
    const c = t.card;
    html += `<div class="card"><div class="small muted">${esc(c.template_name)} · step: ${esc(c.step_label)}</div><div class="standard">${esc(c.standard_view)}</div>
      <div class="small">Source: ${c.source ? link(c.source.url, `${c.source.title}${c.source.author ? ` (${c.source.author})` : ''}`) : 'library'}</div>
      <div class="small muted" style="margin-top:.3rem">The crux: ${esc(c.question)}</div></div>`;
    if (t.followup) html += `<span class="follow">${esc(t.followup)}</span>`;
  }
  if (t.departure && t.sub === 'challenge') {
    html += t.departure.source ? `<span class="hint">Who argues this: ${link(t.departure.source, t.departure.source_title || t.departure.source)}</span>` : '';
  }
  if (t.card?.type === 'template_confirm') {
    const opts = t.card.options;
    html += `<div class="card"><div class="infer">Tool inference</div>${opts.map((o) => `
      <div class="tmpl-opt" data-id="${esc(o.id)}"><div class="name">${esc(o.name)} <span class="muted small">match ${Math.round(o.score * 100)}%</span></div>
      <div class="small muted">${esc(o.one_line || '')}</div>
      <div class="small">${o.phrases.length ? `Your words: ${o.phrases.map((p) => `<span class="quote">${esc(p)}</span>`).join('')}` : '<span class="muted">No direct overlap with your words.</span>'}</div>
      ${o.why ? `<div class="small muted">Why (model): ${esc(o.why)}</div>` : ''}
      ${live ? `<div class="seg" role="group" aria-label="Does ${esc(o.name)} fit?">${['fits', 'partly', 'no'].map((v) => `<button type="button" data-v="${v}" class="${state.statuses[o.id] === v ? 'sel' : ''}">${{ fits: 'Fits', partly: 'Partly', no: "Doesn't fit" }[v]}</button>`).join('')}</div>` : ''}
      </div>`).join('')}
      ${live ? `<div style="margin-top:.6rem;display:flex;gap:.4rem;flex-wrap:wrap"><button type="button" class="primary" id="confirm-go">Continue</button><button type="button" id="confirm-own">None fit: use my own chain</button></div>` : ''}</div>`;
  }
  if (t.card?.type === 'summary' && live) html += `<div class="card" id="summary-card">${summaryHtml()}</div>`;
  if (t.hint) html += `<span class="hint">${esc(t.hint)}</span>`;
  return html + '</div>';
}

function wireConfirm() {
  document.querySelectorAll('.tmpl-opt').forEach((el) => {
    el.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
      state.statuses[el.dataset.id] = b.dataset.v;
      el.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('sel', x === b));
    }));
  });
  $('#confirm-go')?.addEventListener('click', () => send({ statuses: state.statuses }));
  $('#confirm-own')?.addEventListener('click', () => send({ choice: 'own_chain', statuses: state.statuses }));
}
function wireSummary() { /* summary card is read-only; corrections go through the text box */ }

const KIND = { goal: 'What you want to change', worry: 'How it goes wrong', crux: 'Your view on a step', crux_reason: 'Your reasoning', past_grants: 'Glad and regretted grants', grant_size: 'Grant size', budget: 'Budget', constraints: 'Constraints', correction: 'Your correction', first_read: 'First read (locked)' };

function summaryHtml() {
  const s = state.session;
  const lib = state.library;
  const tname = (id) => (id === 'own-chain' ? 'Your own chain' : lib?.templateById?.[id]?.name || id);
  const q = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<span class="quote">${esc(x.text)}</span>`).join(' ');
  const tm = s.funder.templates.map((t) => `<li>${esc(tname(t.id))}: <b>${esc(t.status.replace('_', ' '))}</b>${Object.keys(t.steps).length ? ` · positions on ${Object.keys(t.steps).length} step(s)` : ''}</li>`).join('');
  const m = s.funder.money;
  const c = s.funder.constraints || {};
  return `<div class="small"><b>You want to change:</b> ${q('goal')}</div>
    <div class="small" style="margin-top:.3rem"><b>How it goes wrong, in your words:</b> ${q('worry')}</div>
    <div class="infer" style="margin-top:.5rem">Tool inferences</div>
    <ul class="small">${tm}<li>Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); total budget ${money(m.total_budget)}</li>
    <li>Filters applied: ${esc((c.applied || []).join('; ') || 'none')}${c.not_applied?.length ? `; noted but not machine-applied: ${c.not_applied.map((x) => `<span class="quote">${esc(x)}</span>`).join(' ')}` : ''}</li></ul>`;
}

function renderWords() {
  const s = state.session;
  const words = s.statements.map((st) => `<div class="word"><div class="k">${esc(KIND[st.kind] || st.kind)} · ${new Date(st.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div><div class="t">“${esc(st.text)}”</div></div>`).join('');
  const inf = s.inferences.map((i) => `<div class="inference"><b>${esc(i.label)}</b> ${esc(i.text)}</div>`).join('');
  $('#words').innerHTML = (words || '<p class="muted small">Nothing yet.</p>') + (inf ? `<h3 style="margin-top:1rem">Tool inferences</h3>${inf}` : '');
}

// ---------- results ----------
async function loadResults() {
  show('results');
  $('#shortlist').innerHTML = '<p class="muted">Ranking…</p>';
  try { state.results = await api(`/api/sessions/${state.session.id}/results`); }
  catch (e) { $('#shortlist').innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  state.session = await api(`/api/sessions/${state.session.id}`);
  state.filter = null;
  renderResults();
}

function renderResults() {
  const r = state.results;
  renderCompare(r.comparison);
  const fb = $('#fallback-banner');
  fb.classList.toggle('hidden', !r.fallback_used);
  fb.innerHTML = '<b>No option that fits passed the quality gate.</b> These are the closest fits, flagged: possibly low quality, but the only close matches. Read the gate results before relying on any of them.';
  renderMap(r.map);
  renderList();
  $('#failed').innerHTML = r.gate_failed_close.length ? r.gate_failed_close.map((x, i) => optHtml(x, i, true)).join('') : '<p class="muted small">None.</p>';
  wireOptions($('#failed'));
  renderGaps(r.gaps);
  renderPortfolio(r.portfolio);
}

function renderCompare(c) {
  if (!c) { $('#compare').innerHTML = ''; return; }
  const named = c.named.length ? `<ul class="small">${c.named.map((n) => `<li><b>${esc(n.title)}</b> (matched on ${esc(n.matched_on)}): ${esc(n.why)}</li>`).join('')}</ul>` : '<p class="small muted">No specific open listing matched the projects or organisations you named.</p>';
  const li = (arr, perItemWhy) => (arr.length ? `<ul class="small">${arr.map((x) => `<li><b>${esc(x.name)}</b>${x.tool_options ? ` · ${x.tool_options} shortlisted` : ''}${perItemWhy && x.why ? `<br><span class="muted">${esc(x.why)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="small muted">None.</p>');
  $('#compare').innerHTML = `<h2>Your first read, and where the tool agrees and differs</h2>
    <div class="small">Recorded ${new Date(c.first_read.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, before you saw any recommendation: <span class="quote">${esc(c.first_read.text)}</span></div>
    ${c.amount_note ? `<div class="small muted">${esc(c.amount_note)}</div>` : ''}
    <div class="compare-grid"><div><h4>Agree: kinds of work in both</h4>${li(c.agree)}</div><div><h4>Tool suggests, you did not mention</h4><div class="small muted">Each addresses a step in your threat models.</div>${li(c.tool_only, false)}</div><div><h4>You mentioned, tool does not shortlist</h4>${li(c.funder_only, true)}</div></div>
    <h4 style="margin:.7rem 0 .2rem;font-size:.85rem">Specific projects you named</h4>${named}`;
}

// Map layout: four columns, nodes stacked, cubic edges.
function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  return lines;
}
function renderMap(map) {
  const COLS = [{ x: 8, w: 190, title: 'Your words' }, { x: 232, w: 150, title: 'Threat models' }, { x: 416, w: 168, title: 'Steps' }, { x: 618, w: 200, title: 'Options' }];
  const maxLines = [14, 3, 3, 3];
  const chars = [30, 22, 25, 30];
  const ys = [34, 34, 34, 34];
  const pos = {};
  const ordered = [...map.nodes].sort((a, b) => a.col - b.col);
  // order steps under their template, options by rank
  for (const n of ordered) {
    const c = n.col;
    let label = n.kind === 'belief' ? `“${n.text}”` : n.kind === 'option' ? `${n.rank}. ${n.text}` : n.text;
    let lines = wrap(label, chars[c]);
    if (lines.length > maxLines[c]) { lines = lines.slice(0, maxLines[c]); lines[lines.length - 1] = lines[lines.length - 1].replace(/.{0,2}$/, '…'); }
    const h = 12 + lines.length * 14;
    pos[n.id] = { x: COLS[c].x, y: ys[c], w: COLS[c].w, h, lines, n };
    ys[c] += h + (n.kind === 'step' ? 6 : 12);
  }
  const H = Math.max(...ys) + 10;
  const W = 826;
  let svg = `<svg width="100%" style="min-width:${Math.round(W * 0.85)}px" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map from your beliefs to options">`;
  COLS.forEach((c) => { svg += `<text class="colhead" x="${c.x}" y="18">${c.title}</text>`; });
  for (const [i, e] of map.edges.entries()) {
    const a = pos[e.from], b = pos[e.to];
    if (!a || !b) continue;
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
    const mx = (x1 + x2) / 2;
    svg += `<path class="edge ${e.kind}" data-i="${i}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"><title>${esc(e.intervention ? `via ${e.intervention}` : e.phrases ? `matched on: ${e.phrases.join(', ')}` : e.kind)}</title></path>`;
  }
  for (const p of Object.values(pos)) {
    const n = p.n;
    const cls = ['node', n.kind, n.state || '', n.fallback || (n.kind === 'option' && !n.passed) ? 'fb' : '', n.private ? 'priv' : ''].join(' ');
    const tip = n.kind === 'step' ? `${n.description || n.text}\nYour position: ${n.state}${n.reasoning ? ` (${n.reasoning})` : ''}` : n.kind === 'template' ? `${n.one_line}\nStatus: ${n.status}` : n.text;
    svg += `<g class="${cls}" data-id="${esc(n.id)}" tabindex="0"><title>${esc(tip)}</title><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="7"/>`;
    p.lines.forEach((l, k) => { svg += `<text x="${p.x + 8}" y="${p.y + 17 + k * 14}">${esc(l)}</text>`; });
    svg += '</g>';
  }
  svg += '</svg>';
  const el = $('#map');
  el.innerHTML = map.nodes.length ? svg : '<p class="muted" style="padding:1rem">No map yet.</p>';
  el.querySelectorAll('.node').forEach((g) => {
    const act = () => selectNode(g.dataset.id);
    g.addEventListener('click', act);
    g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(); } });
  });
}

function connected(id) {
  const { edges } = state.results.map;
  const nodes = new Set([id]), es = new Set();
  const walk = (dir) => {
    const frontier = [id];
    const seen = new Set([id]);
    while (frontier.length) {
      const cur = frontier.pop();
      edges.forEach((e, i) => {
        const [from, to] = dir === 'down' ? [e.from, e.to] : [e.to, e.from];
        if (from === cur && !seen.has(to)) {
          // From a belief, don't walk sideways into other beliefs' edges.
          seen.add(to); nodes.add(to); es.add(i); frontier.push(to);
        } else if (from === cur) es.add(i);
      });
    }
  };
  walk('down'); walk('up');
  return { nodes, edges: es };
}

function selectNode(id) {
  const el = $('#map');
  if (state.filter?.id === id) { clearFilter(); return; }
  const c = connected(id);
  el.classList.add('filtering');
  el.querySelectorAll('.node').forEach((g) => { g.classList.toggle('hl', c.nodes.has(g.dataset.id)); g.classList.toggle('sel', g.dataset.id === id); });
  el.querySelectorAll('path.edge').forEach((p) => p.classList.toggle('hl', c.edges.has(Number(p.dataset.i))));
  const optIds = [...c.nodes].filter((n) => n.startsWith('o:')).map((n) => n.slice(2));
  const node = state.results.map.nodes.find((n) => n.id === id);
  state.filter = { id, optIds, label: node.kind === 'belief' ? `your words “${node.text.slice(0, 60)}${node.text.length > 60 ? '…' : ''}”` : `${node.kind} “${node.text}”` };
  $('#map-clear').classList.remove('hidden');
  renderList();
}
function clearFilter() {
  state.filter = null;
  const el = $('#map');
  el.classList.remove('filtering');
  el.querySelectorAll('.hl,.sel').forEach((x) => x.classList.remove('hl', 'sel'));
  $('#map-clear').classList.add('hidden');
  renderList();
}

function renderList() {
  const r = state.results;
  let list = r.shortlist;
  const note = $('#filter-note');
  if (state.filter) {
    list = list.filter((x) => state.filter.optIds.includes(x.id));
    note.classList.remove('hidden');
    note.innerHTML = `Filtered to options connected to ${esc(state.filter.label)}. <button class="ghost small" id="fclear">Show all</button>`;
    $('#fclear').addEventListener('click', clearFilter);
  } else note.classList.add('hidden');
  $('#list-count').textContent = `${list.length} shown · ${r.counts.passing_close} pass the gate of ${r.counts.close_matches} close matches · ${r.counts.total} open opportunities considered`;
  $('#shortlist').innerHTML = list.length ? list.map((x, i) => optHtml(x, r.shortlist.indexOf(x))).join('') : '<p class="muted">No shortlisted option connects to this node. See the gaps below.</p>';
  wireOptions($('#shortlist'));
}

function optHtml(x, i, failedList = false) {
  const o = x.opportunity;
  const g = x.gate, f = x.fit;
  const decision = [...(state.session?.decisions || [])].reverse().find((d) => d.opportunity_id === x.id);
  const checks = g.checks.map((c) => `<div class="check ${c.result === 'n/a' ? 'na' : c.result}"><span class="ic">${{ pass: '✓', fail: '✗', unknown: '?', 'n/a': '–' }[c.result]}</span><span><b>${esc(c.label)}.</b> ${esc(c.reason)}</span></div>`).join('');
  const paths = f.paths.length ? f.paths.slice(0, 2).map((p) => `<div class="path">Addresses <b>${esc(p.step_label)}</b> in ${esc(p.template_name)} via ${esc(p.intervention_name.toLowerCase())}${p.step_state !== 'unanswered' ? ` <span class="muted">(you: ${esc(p.step_state.replace('_', ' '))})</span>` : ''}<br><span class="muted">${p.evidence.length ? `Words in listing: ${esc(p.evidence.join(', '))}` : ''}${p.structure ? `${p.evidence.length ? '<br>' : ''}Structured reading (${Math.round(p.structure.mean * 100)}%${p.structure.spread != null ? ` ± ${Math.round(p.structure.spread * 50)}` : ''}): <span class="quote">${esc(p.structure.span || '')}</span>` : ''}</span></div>`).join('') : '<div class="muted">No step in your threat models matched.</div>';
  const claimsHtml = (o.claims || []).filter((c) => c.text).map((c) => `<li><span class="badge claimed">claimed by applicant</span> <b>${esc(c.label)}:</b> ${esc(c.text)} ${c.source_url ? link(c.source_url, '[source]') : ''}</li>`).join('');
  const s = o.signals || {};
  const verifiedHtml = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].map((v) => `<li><span class="badge ${v.status === 'verified' ? 'verified' : 'claimed'}">${esc(v.status)}</span> ${esc(v.text)}${v.verified_by ? ` <span class="muted">(${esc(v.verified_by)})</span>` : ''} ${v.source_url ? link(v.source_url, '[source]') : ''}</li>`).join('');
  const rel = (x.reliability || []).map((r) => `<li>${esc(r.name)} <span class="muted">(${esc(r.role)})</span>: ${r.status === 'complete' ? `${esc(r.label)} ${r.report_url ? link(r.report_url, '[report]') : ''}` : esc(r.status === 'little_public_record' ? 'little public record' : r.label)}</li>`).join('');
  const relNote = (x.reliability || []).length ? `<ul>${rel}</ul>` : '<div class="muted">Little public record: no organisation or cited bodies to check.</div>';
  return `<article class="opt ${x.fallback ? 'fb' : ''}" data-id="${esc(x.id)}">
    <div class="head"><div><span class="rank">${i + 1}</span><span class="title">${link(o.source_url, o.title)}</span></div>
      <div>${o.private ? '<span class="badge priv">your data · local</span>' : `<span class="badge src">${esc(o.source_label)}</span>`}</div></div>
    <div class="meta">${o.who?.org ? `Organisation: ${esc(o.who.org.name)}` : `Listed by: ${esc(o.who?.name || 'unknown')}`} · Ask ${money(o.amount?.min)}${o.amount?.ideal && o.amount.ideal !== o.amount.min ? ` to ${money(o.amount.ideal)}` : ''} <span class="badge verified" title="Platform field: what they are asking for">${esc(o.amount?.status || '')}</span>${(o.also_listed || []).map((a) => ` · also on ${link(a.url, a.source)}`).join('')}${o.closes_at ? ` · closes ${new Date(o.closes_at).toLocaleDateString('en-GB')}` : ''}</div>
    ${x.fallback ? '<div class="banner warn small" style="margin:.3rem 0">Possibly low quality, but the only close match: this option failed the quality gate.</div>' : ''}
    <div class="small"><span class="badge claimed">claimed by applicant</span> ${esc(o.what)}</div>
    <div class="two">
      <div class="box"><h5>Quality gate <span class="badge ${g.passed ? 'pass' : 'fail'}">${g.passed ? 'passed' : 'failed'}</span></h5>${checks}</div>
      <div class="box"><h5>Fit to your threat models <span>${Math.round(f.score * 100)}</span></h5><div class="fitbar"><span style="width:${Math.min(100, Math.round(f.score * 100))}%"></span></div>${paths}<div class="path muted">Size: ${esc(f.size_reason)}</div></div>
    </div>
    <details class="claims"><summary>Claims, verified records and reliability</summary>
      <div><b>Verified records</b>${verifiedHtml ? `<ul>${verifiedHtml}</ul>` : '<div class="muted">None found.</div>'}</div>
      <div><b>What the applicant says</b><ul>${claimsHtml}</ul></div>
      <div><b>Reliability checks</b> <span class="muted small">(run on organisations and on bodies the application cites; in the background)</span>${relNote}</div>
      <div class="muted small">Fetched ${o.fetched_at ? new Date(o.fetched_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'n/a'} from ${o.source_url ? link(o.source_url, o.source_label) : esc(o.source_label)}.</div>
    </details>
    ${researchHtml(x)}
    ${failedList ? '' : `<div class="decide">${decision ? `<span class="decided">You chose: ${esc(decision.decision)}${decision.amount ? ` ${money(decision.amount)}` : ''}</span>` : ''}
      <button class="small" data-d="fund">Fund</button><button class="small" data-d="maybe">Maybe</button><button class="small" data-d="pass">Pass</button>
      <input class="amt" type="text" inputmode="numeric" placeholder="Amount" aria-label="Amount"><input class="note" type="text" placeholder="Why (optional)" aria-label="Note"></div>`}
  </article>`;
}

const VERDICT_CLASS = { supported: 'researched', 'partly supported': 'partly', contradicted: 'fail', 'not found': 'src', 'could not check': 'src' };
const VERDICT_LABEL = { supported: 'supported by tool research', 'partly supported': 'partly supported', contradicted: 'contradicted', 'not found': 'not found', 'could not check': 'could not check' };
function researchSummary(R) {
  if (!R || !R.ran_at) return `<span class="muted">Not researched yet${R?.state && R.state !== 'not run' ? ` (${esc(R.state)})` : ''}.</span>`;
  const t = R.claims?.tally || {};
  const bits = [];
  if (R.claims) bits.push(`Claims: ${t.supported || 0} supported, ${t['partly supported'] || 0} partly, ${t.contradicted || 0} contradicted, ${t['not found'] || 0} not found, ${t['could not check'] || 0} unchecked`);
  if (R.delivery) bits.push(`Past delivery: ${esc(R.delivery.status)}${R.delivery.rate != null ? ` (${R.delivery.delivered}/${R.delivery.delivered + R.delivery.no_report})` : ''}`);
  if (R.review?.budget?.percentile != null) bits.push(`Ask at ${R.review.budget.percentile}th percentile of comparable grants`);
  if (R.review?.overall_median != null) bits.push(`Reviewer panel median ${R.review.overall_median}/5`);
  return esc(bits.join(' · '));
}
function researchHtml(x) {
  const R = x.research;
  const head = `<div class="research-sum small"><b>Tool research:</b> ${researchSummary(R)} <button class="small ghost run-research" data-id="${esc(x.id)}">${R?.ran_at ? 'Re-run' : 'Run research'}</button></div>`;
  if (!R?.ran_at) return head;
  const claims = (R.claims?.claims || []).map((c) => `<li><span class="badge ${VERDICT_CLASS[c.verdict] || 'src'}">${esc(VERDICT_LABEL[c.verdict] || c.verdict)}</span> <span class="badge claimed">claimed by applicant</span> <span class="quote">${esc(c.span)}</span><br><span class="muted">${esc(c.reason)} (${esc(c.method)})</span>${c.evidence?.length ? `<ul>${c.evidence.map((e) => `<li class="small">${esc(e.tool)}: ${esc(e.detail)} ${link(e.url, '[source]')}</li>`).join('')}</ul>` : ''}</li>`).join('');
  const d = R.delivery;
  const delivery = d ? `<div><b>Past delivery</b> <span class="muted">(${esc(d.method || '')}${d.matched_by ? `; linked by ${esc(d.matched_by)}` : ''})</span><div>${esc(d.summary)} ${d.profile_url ? link(d.profile_url, '[Manifund profile]') : ''}</div>${(d.past || []).length ? `<ul>${d.past.map((p) => `<li>${link(p.url, p.title)} · ${esc(p.created)} · <b>${esc(p.label)}</b>${p.updates ? ` · ${p.updates} update${p.updates > 1 ? 's' : ''}` : ''}${p.final_report ? `<br><span class="muted">Final report (${esc(p.final_report.date)}, self-reported): ${esc(p.final_report.excerpt)}</span>` : ''}${p.comparison ? `<br>Promises vs report: <b>${esc(p.comparison.verdict)}</b>. ${esc(p.comparison.reason)}` : ''}</li>`).join('')}</ul>` : ''}</div>` : '';
  const st = R.structure;
  const structure = st?.steps?.length ? `<div><b>Theory of change, read into steps</b> <span class="muted">(${esc(st.method)})</span><ol>${st.steps.map((x2) => `<li><span class="quote">${esc(x2.span)}</span>${x2.maps_to.map((m) => `<br><span class="muted">→ ${esc(m.label)} (${esc(m.template)}), ${Math.round(m.confidence * 100)}%</span>`).join('')}</li>`).join('')}</ol></div>` : '';
  const rv = R.review;
  const review = rv ? `<div><b>Review evidence</b> <span class="muted">(${esc(rv.method)})</span><ul>
    <li>Budget: ${esc(rv.budget?.note || 'n/a')}</li>
    <li>Prior work: ${esc(rv.prior_art?.note || 'n/a')}${(rv.prior_art?.similar_listings || []).map((l) => `<br><span class="muted">Similar listing:</span> ${link(l.url, l.title)}`).join('')}${(rv.prior_art?.similar_papers || []).map((pp) => `<br><span class="muted">Similar paper:</span> ${link(pp.url, `${pp.title} (${pp.year})`)}`).join('')}</li>
    <li>Plan specificity (rule-based): ${rv.specificity?.score}/5 · ${rv.specificity?.milestones} milestone mentions, ${rv.specificity?.numbers} quantities, ${rv.specificity?.success_criteria ? 'states success criteria' : 'no success criteria'}</li>
    ${rv.criteria ? Object.entries(rv.criteria).map(([k, v]) => `<li>${esc(k.replace(/_/g, ' '))}: median ${v.median}/5 (range ${v.min} to ${v.max})${v.notes.filter((n) => n.quote).slice(0, 1).map((n) => `<br><span class="quote">${esc(n.quote)}</span> <span class="muted">${esc(n.reason)}</span>`).join('')}</li>`).join('') : ''}
  </ul></div>` : '';
  return `${head}<details class="claims"><summary>Research details: claims checked, past delivery, structured reading, review evidence</summary>
    <div class="muted small">Ran ${new Date(R.ran_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}${R.llm ? ` with ${esc(R.llm)}` : ' without Claude (evidence tools and rules only)'}. "Supported by tool research" means the tool found public evidence; it is weaker than a platform record and you should open the source.</div>
    ${claims ? `<div><b>Claims checked</b><ul>${claims}</ul></div>` : '<div class="muted">No checkable claims found.</div>'}
    ${delivery}${structure}${review}</details>`;
}

function wireOptions(root) {
  root.querySelectorAll('.run-research').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Queued (runs in the background)';
    await api(`/api/research/${encodeURIComponent(b.dataset.id)}`, { method: 'POST' });
    const poll = setInterval(async () => {
      const r = await api(`/api/research/${encodeURIComponent(b.dataset.id)}`);
      b.textContent = r.state === 'running' ? 'Researching…' : r.state;
      if (r.state === 'done' || r.state === 'error') { clearInterval(poll); for (const list of [state.results.shortlist, state.results.gate_failed_close]) { const it = list.find((x) => x.id === b.dataset.id); if (it) it.research = r; } renderList(); }
    }, 5000);
  }));
  root.querySelectorAll('.opt').forEach((el) => {
    el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', async () => {
      const amtRaw = el.querySelector('.amt')?.value || '';
      const m = amtRaw.match(/([\d.,]+)\s*(k|m)?/i);
      const amount = m ? parseFloat(m[1].replace(/,/g, '')) * (m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : 1) : null;
      state.session = await api(`/api/sessions/${state.session.id}/decision`, { method: 'POST', body: { opportunity_id: el.dataset.id, decision: b.dataset.d, amount, note: el.querySelector('.note')?.value || '' } });
      renderList();
    }));
  });
}

function renderGaps(gaps) {
  if (!gaps?.length) { $('#gaps').innerHTML = '<p class="muted">No clear gaps: every weighted step has gate-passing work.</p>'; return; }
  const talentConnected = state.status?.private?.talent > 0;
  $('#gaps').innerHTML = gaps.map((g) => `<div class="gap">
    <h3>${esc(g.title)}</h3>
    <div class="small muted">${esc(g.template_name)} · step: ${esc(g.step_label)}</div>
    <p class="small">${esc(g.what)}</p>
    <p class="small muted">${esc(g.why_gap)}</p>
    <div class="small"><b>First steps</b><ol>${g.first_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
    <div class="small"><b>Rough cost:</b> ${esc(g.cost)}</div>
    <div class="small" style="margin-top:.4rem"><b>Who could do it:</b> ${esc(g.profile)}</div>
    <div class="small" style="margin-top:.4rem"><b>People and groups to consider</b> <span class="muted">(public sources; suggestions for you to check; no contact details)</span>
      ${g.people.map((p) => `<div class="person"><b>${esc(p.name)}</b>: ${esc(p.basis)} ${link(p.source_url, '[source]')}</div>`).join('') || '<div class="muted">None found in public sources.</div>'}</div>
    ${g.literature ? `<div class="small" style="margin-top:.4rem"><b>Is it really a gap?</b> <span class="badge ${g.gap_level === 'likely gap' ? 'researched' : g.gap_level === 'active elsewhere' ? 'claimed' : 'src'}">${esc(g.gap_level)}</span> ${esc(g.evidence_note)}${g.literature.top_papers.map((pp) => `<br><span class="muted">Paper matching the search (check relevance):</span> ${link(pp.url, `${pp.title} (${pp.year})`)}`).join('')}</div>` : `<div class="small muted" style="margin-top:.4rem">${esc(g.evidence_note || '')}</div>`}
    <div class="small" style="margin-top:.4rem"><button class="small rfp" data-i="${gaps.indexOf(g)}">Draft a request for proposals</button><div class="rfp-out"></div></div>
    <div class="privslot"><b>Your talent pool (private, local only)</b>: ${g.private_talent.connected ? (g.private_talent.matches.length ? g.private_talent.matches.map((m) => `${esc(m.name)}${m.role ? ` (${esc(m.role)})` : ''} <span class="muted">matched on ${esc(m.evidence.join(', '))}</span>`).join('; ') : 'no matches in your list.') : `not connected. <a href="#" class="go-data">Add your talent list</a> to see matches from it here.`}</div>
  </div>`).join('');
  document.querySelectorAll('.rfp').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Drafting…';
    const r = await api(`/api/sessions/${state.session.id}/rfp`, { method: 'POST', body: { index: Number(b.dataset.i) } });
    b.textContent = 'Draft a request for proposals'; b.disabled = false;
    b.nextElementSibling.innerHTML = `<pre class="rfp-text"><b>${esc(r.title)}</b>\n\n${esc(r.body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</pre><div class="muted small">${esc(r.method)}</div>`;
  }));
  document.querySelectorAll('.go-data').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openData(); }));
  void talentConnected;
}

// ---------- portfolio ----------
function renderPortfolio(pf) {
  const el = $('#portfolio');
  if (!pf || pf.status !== 'ok') { el.innerHTML = `<p class="muted">${esc(pf?.note || 'No portfolio.')}</p>`; return; }
  const rows = pf.items.map((it, i) => `<tr><td>${i + 1}</td><td>${link(it.source_url, it.title)}</td><td>${money(it.amount)}${it.co_funding_needed ? ' <span class="badge claimed">co-funding needed</span>' : ''}</td><td>${Math.round(it.fit * 100)}</td><td>${esc(it.others_likely.level)}${it.others_likely.reasons.length ? `<br><span class="muted small">${esc(it.others_likely.reasons.join('; '))}</span>` : ''}</td></tr>`).join('');
  const scen = pf.scenarios.slice(0, 8).map((sc) => `<li>${esc(sc.label)}: <b>${sc.holds} of ${sc.of}</b> grants still hold${sc.drops.length ? `; weaker: ${sc.drops.slice(0, 3).map((d) => esc(d.title)).join(', ')}${sc.drops.length > 3 ? '…' : ''}` : ''}</li>`).join('');
  el.innerHTML = `<div class="small">Budget ${money(pf.budget)} (${esc(pf.budget_source)}) · allocated ${money(pf.allocated)} across ${pf.items.length} grants · ${money(pf.remaining)} left.</div>
    <div class="two"><div><table class="log"><thead><tr><th>#</th><th>Option</th><th>Amount</th><th>Fit</th><th>Others likely to fund</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">No gate-passing option fits the budget.</td></tr>'}</tbody></table></div>
    <div><b class="small">If you are wrong…</b><ul class="small">${scen || '<li class="muted">You took no positions on cruxes, so there is nothing to stress-test.</li>'}</ul>
    <b class="small">Spread</b><ul class="small">${Object.entries(pf.spread).map(([k, v]) => `<li>${esc(k)}: ${money(v)}</li>`).join('')}</ul></div></div>
    <p class="muted small">${esc(pf.method)}</p>`;
}

// ---------- evaluation ----------
function rateCell(g) { return g ? `${g.rate != null ? `${Math.round(g.rate * 100)}%` : '—'} <span class="muted">(${g.delivered ?? 0}/${g.n ?? 0}${g.ci ? `; 95% CI ${Math.round(g.ci[0] * 100)}–${Math.round(g.ci[1] * 100)}%` : ''})</span>` : '—'; }
async function openEval() {
  show('eval');
  const e = await api('/api/eval');
  const b = e.backtest, o = e.overrides, a = e.ablation;
  $('#view-eval').innerHTML = `
  <div class="panel"><h2>Back-test of the quality gate</h2>
    ${b ? `<p class="small">Historical Manifund AI safety projects. Outcome: ${esc(b.label_rule)}</p>
    ${b.counts?.delivered != null ? `<p class="small"><b>Base rate:</b> ${Math.round((100 * b.counts.delivered) / Math.max(1, b.counts.delivered + b.counts.no_report))}% of funded grants with a known outcome delivered a report (${b.counts.delivered} of ${b.counts.delivered + b.counts.no_report}). Read the gate's rates against this.</p>` : ''}
    <table class="log"><thead><tr><th>Group</th><th>Delivery rate</th></tr></thead><tbody>
      <tr><td>Gate passes (signals as of the project's start)</td><td>${rateCell(b.by_gate?.pass)}</td></tr>
      <tr><td>Gate fails</td><td>${rateCell(b.by_gate?.fail)}</td></tr>
      <tr><td>Any verified prior signal</td><td>${rateCell(b.by_prior_signal?.yes)}</td></tr>
      <tr><td>No verified prior signal</td><td>${rateCell(b.by_prior_signal?.no)}</td></tr>
      ${Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => `<tr><td>Minimum ask ${esc(k)}</td><td>${rateCell(v)}</td></tr>`).join('')}
    </tbody></table>
    <p class="small muted">${b.counts.funded_ai_safety_grants ?? '—'} funded AI safety grants: ${b.counts.delivered} delivered, ${b.counts.no_report} no report, ${b.counts.in_progress} in progress. Excluded: ${b.counts.not_funded_excluded ?? 0} not funded, ${b.counts.funded_non_grant_excluded ?? 0} prizes and impact certificates. Run ${new Date(b.generated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
    <details><summary class="small">Limitations</summary><ul class="small">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '<p class="muted">Not run yet: <code>node scripts/backtest.js</code>.</p>'}
  </div>
  <div class="panel"><h2>Where funders override the tool</h2>
    <p class="small">${o.sessions} real sessions (demo persona excluded), ${o.decisions} decisions: ${o.fund} fund, ${o.maybe} maybe, ${o.pass} pass. Funded options in the tool's top 5: ${o.fund_in_top5}. Funded despite failing the gate: ${o.fund_gate_failed}. Funded from outside the shortlist: ${o.fund_outside_shortlist}. Passed on a top-3 option: ${o.pass_in_top3}. Mean tool rank of funded ${o.mean_rank_funded ?? '—'}, of passed ${o.mean_rank_passed ?? '—'}.</p>
    ${o.caveat ? `<p class="small muted">${esc(o.caveat)}</p>` : ''}
    ${o.notes.length ? `<ul class="small">${o.notes.map((n) => `<li>${esc(n.decision)} on "${esc(n.title)}" (rank ${n.rank ?? '—'}): <span class="quote">${esc(n.note)}</span></li>`).join('')}</ul>` : ''}
  </div>
  <div class="panel"><h2>Blind comparison with experienced grantmakers</h2>
    <p class="small">Download options without any tool score, have a grantmaker rate them (would fund, can use the money well), then upload the sheet to see agreement with the gate and the fit ranking. The key stays on this machine.</p>
    <p><a href="/api/eval/blind-set?n=20" download="thesismap-blind-set.csv">Download a blind set of 20</a> · <input type="file" id="up-ratings" accept=".csv"> <span id="ratings-msg" class="small muted"></span></p>
    ${e.blind_ratings.length ? `<ul class="small">${e.blind_ratings.map((r) => `<li>${esc(r.rater)}, ${r.n} items: rank agreement with fit ${r.spearman_fit_vs_would_fund ?? '—'}; gate agreement ${r.gate_agreement != null ? `${Math.round(r.gate_agreement * 100)}%` : '—'}</li>`).join('')}</ul>` : '<p class="small muted">No ratings yet.</p>'}
  </div>
  <div class="panel"><h2>Against a plain chat model</h2>
    ${a ? `<p class="small">${esc(a.note)}</p><ul class="small">${a.results.map((r) => `<li>${esc(r.persona ? 'Demo persona' : r.session)}: ${r.matched_open_listing} of ${r.suggestions} chat suggestions match an open listing; ${r.matched_and_pass_gate} of those pass the gate; ${r.overlap_with_shortlist} overlap with ThesisMap's shortlist (which has ${r.thesismap_shortlist_pass_gate} gate-passing options, each with sourced claims).</li>`).join('')}</ul>` : '<p class="small muted">Not run: needs a Claude key (<code>THESISMAP_ANTHROPIC_API_KEY</code>), then <code>node scripts/ablation.js</code>.</p>'}
  </div>`;
  $('#up-ratings')?.addEventListener('change', async () => {
    const f = $('#up-ratings').files[0]; if (!f) return;
    const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater: f.name } });
    $('#ratings-msg').textContent = r.error || `Imported ${r.n} ratings.`;
    setTimeout(openEval, 800);
  });
}

// ---------- data & connections ----------
async function openData() {
  show('data');
  await renderStatus();
  const s = state.status;
  const origin = location.origin;
  $('#view-data').innerHTML = `
  <div class="panel"><h2>Connections</h2>
    <p class="small muted">ThesisMap is a layer other grantmaking software can call, not a replacement for it. Public sources are connected; private stacks stay on this machine.</p>
    <div class="connectors">
      <div class="conn"><h4>Manifund</h4><div class="small">Connected · public API · ${s.data.sources?.manifund?.count ?? 0} open AI safety proposals</div><div class="small muted">${link('https://manifund.org/docs', 'API docs')}</div></div>
      <div class="conn"><h4>grantmaking.ai</h4><div class="small">Connected · public API · ${s.data.sources?.grantmaking_ai?.count ?? 0} open funding asks, with public grant records</div><div class="small muted">${link('https://app.grantmaking.ai/resources/api', 'API docs')}</div></div>
      <div class="conn"><h4>Reliability API</h4><div class="small">${s.reliability.configured ? 'Connected' : 'Not connected (stub)'} · ${esc(s.reliability.note)}</div></div>
      <div class="conn private"><h4>Your application stack</h4><div class="small">${s.private.applications} applications loaded · local only · upload below or push via <code>POST /api/v1/rank</code></div></div>
      <div class="conn private"><h4>Your talent pool</h4><div class="small">${s.private.talent} people loaded · local only · used in gap-finding</div></div>
      <div class="conn"><h4>Other funders' stacks</h4><div class="small muted">Future: each funder connects their own stack through the same endpoints, so the network can surface more options. Not built.</div></div>
    </div></div>
  <div class="panel"><h2>Upload your own applications <span class="badge priv">private · local</span></h2>
    <p class="small">CSV or JSON. Columns: <code>title, applicant, organisation, website, summary, amount_min, amount_ideal, track_record, prior_funding, prior_funding_verified, tags</code>. Everything is treated as claimed by the applicant except columns ending in <code>_verified</code>, which you vouch for. Stored in <code>data/local/private/</code>, never committed or sent anywhere.</p>
    <input type="file" id="up-apps" accept=".csv,.json"> <button id="clr-apps" class="small">Remove all</button> <a href="/sample-applications.csv" download class="small">Example CSV (made-up rows)</a>
    <div id="up-apps-msg" class="small muted"></div></div>
  <div class="panel"><h2>Upload your talent list <span class="badge priv">private · local</span></h2>
    <p class="small">CSV or JSON with <code>name, role, skills, notes</code>. Used only to match people to gaps on this machine.</p>
    <input type="file" id="up-talent" accept=".csv,.json"> <button id="clr-talent" class="small">Remove all</button> <a href="/sample-talent.csv" download class="small">Example CSV (made-up rows)</a>
    <div id="up-talent-msg" class="small muted"></div></div>
  <div class="panel"><h2>Integration endpoints</h2>
    <p class="small muted">For other grantmaking tools. All JSON; see docs/integration.md.</p>
<pre>GET  ${origin}/api/v1/templates          threat-model library and intervention taxonomy
POST ${origin}/api/v1/match              {"statements": ["how the funder thinks AI goes wrong", ...]}
POST ${origin}/api/v1/rank               {"funder": {...}, "opportunities": [your records], "include_public": true}
GET  ${origin}/api/log/export?format=csv decision log</pre></div>`;
  const up = async (inputSel, url, msgSel) => {
    const f = $(inputSel).files[0];
    if (!f) return;
    const content = await f.text();
    const r = await api(url, { method: 'POST', body: { format: f.name.endsWith('.json') ? 'json' : 'csv', content } });
    $(msgSel).textContent = `Loaded ${r.count} rows. They will be evaluated in your next results view.`;
    renderStatus();
  };
  $('#up-apps').addEventListener('change', () => up('#up-apps', '/api/private/applications', '#up-apps-msg'));
  $('#up-talent').addEventListener('change', () => up('#up-talent', '/api/private/talent', '#up-talent-msg'));
  $('#clr-apps').addEventListener('click', async () => { await api('/api/private/applications', { method: 'DELETE' }); $('#up-apps-msg').textContent = 'Removed.'; renderStatus(); });
  $('#clr-talent').addEventListener('click', async () => { await api('/api/private/talent', { method: 'DELETE' }); $('#up-talent-msg').textContent = 'Removed.'; renderStatus(); });
}

// ---------- decision log ----------
async function openLog() {
  show('log');
  const sessions = await api('/api/sessions');
  $('#view-log').innerHTML = `<div class="panel"><h2>Decision log</h2>
    <p class="small muted">Each session's stated beliefs, first read, what was shown and what was chosen. Stored locally in <code>data/local/sessions/</code>.</p>
    <p><a href="/api/log/export?format=json" download="thesismap-log.json">Export all (JSON)</a> · <a href="/api/log/export?format=csv" download="thesismap-log.csv">Export decisions (CSV)</a></p>
    <table class="log"><thead><tr><th>Session</th><th>Started</th><th>Stage</th><th>Decisions</th><th></th></tr></thead><tbody>
    ${sessions.map((s) => `<tr><td>${esc(s.id)}${s.persona ? ' <span class="badge src">demo</span>' : ''}</td><td>${new Date(s.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>${esc(s.stage)}</td><td>${s.decisions}</td><td><button class="small" data-open="${esc(s.id)}">Open</button> <a class="small" href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json">Export</a></td></tr>`).join('')}
    </tbody></table></div>`;
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => resume(b.dataset.open)));
}

async function resume(id) {
  try { state.session = await api(`/api/sessions/${id}`); } catch { return startSession(); }
  store.set('thesismap.session', id);
  if (state.session.stage === 'results') await loadResults(); else { show('chat'); renderChat(); }
}

// ---------- demo persona: plays the scripted answers through the normal reply endpoint ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function typeInto(text) {
  const el = $('#input');
  el.value = '';
  const step = 3;
  for (let i = 0; i < text.length; i += step) { if (!state.demo) return; el.value = text.slice(0, i + step); await sleep(28); }
}
async function playDemo() {
  if (state.demo) return;
  state.demo = true;
  await startSession('demo');
  let guard = 0;
  while (state.session.stage !== 'results' && guard++ < 40 && state.demo) {
    await sleep(state.session.stage === 'crux' ? 3200 : 1800);
    const inp = await api(`/api/sessions/${state.session.id}/persona-next`);
    if (inp.done) break;
    if (state.session.stage === 'confirm') {
      state.statuses = inp.statuses;
      renderChat();
      await sleep(3500);
      await send({ statuses: inp.statuses });
      continue;
    }
    if (inp.text) await typeInto(inp.text);
    if (!state.demo) break;
    await sleep(700);
    await send(inp);
  }
  state.demo = false;
}

// ---------- boot ----------
$('#composer').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#input').value.trim(); if (t) send({ text: t }); });
$('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').requestSubmit(); } });
$('#btn-new').addEventListener('click', () => { state.demo = false; startSession(); });
$('#btn-demo').addEventListener('click', playDemo);
$('#btn-data').addEventListener('click', openData);
$('#btn-log').addEventListener('click', openLog);
$('#btn-eval').addEventListener('click', openEval);
$('#map-clear').addEventListener('click', clearFilter);

(async () => {
  await renderStatus();
  const lib = await api('/api/library');
  state.library = { ...lib, templateById: Object.fromEntries(lib.templates.map((t) => [t.id, t])) };
  const id = store.get('thesismap.session');
  if (id) await resume(id); else await startSession();
})();
