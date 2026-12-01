// Data and connections: what is connected, private uploads that stay on this machine, and the integration endpoints.
import { $, $$, esc, link, num, fmtDateTime, relTime, plural, privateBadge, copyText } from '../util.js';
import { icon } from '../icons.js';
import { api, state, loadStatus, STATUS_UNAVAILABLE, loadLibrary } from '../api.js';
import { toast } from '../shell.js';

const PREVIEW_LINES = 40;
const APP_COLS = ['title', 'applicant', 'organisation', 'website', 'summary', 'amount_min', 'amount_ideal', 'track_record', 'prior_funding', 'prior_funding_verified', 'tags'];
const TALENT_COLS = ['name', 'role', 'skills', 'notes'];

// ---------- connections ----------
// Status by shape and colour: connected is a filled check, anything else a hollow dashed ring with a word.
function statusPill(kind, text) { return `<span class="dc-pill ${kind}">${icon(kind === 'on' ? 'check' : kind === 'none' ? 'minus' : 'x')}${esc(text)}</span>`; }
function connCard({ mono, cls = '', name, kind, pill, tip = '', rows = [], setup = [], foot = '' }) {
  const dl = (list) => `<dl class="dc-conn-rows">${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  return `<article class="dc-conn ${cls}">
    <div class="dc-conn-top"${tip ? ` title="${esc(tip)}"` : ''}><span class="dc-logo" aria-hidden="true">${mono}</span><div class="dc-conn-t"><h3>${esc(name)}</h3><span class="dc-kind">${kind}</span></div>${pill}</div>
    ${rows.length ? dl(rows) : ''}
    ${setup.length ? `<details class="disclose dc-setup"><summary>Setup</summary>${dl(setup)}</details>` : ''}
    ${foot ? `<div class="dc-conn-foot">${foot}</div>` : ''}
  </article>`;
}
function connectionsHtml(st) {
  const down = st.unavailable ? `<p class="callout warn" role="status">${icon('warn')}Status unavailable: reload to try again</p>` : '';
  const src = st.data.sources || {};
  const fAt = st.data.listings_fetched_at || st.data.generated_at;
  const fetched = fAt ? `<span title="${esc(st.data.generated_at && st.data.generated_at !== fAt ? `Data file built ${fmtDateTime(st.data.generated_at)}` : fmtDateTime(fAt))}">${esc(relTime(fAt))}</span>` : '—';
  const mf = src.manifund || {}, gm = src.grantmaking_ai || {};
  const apiRow = (u) => (u ? `<code class="dc-url" title="${esc(u)}">${esc(u.replace(/^https?:\/\//, ''))}</code>` : '—');
  const refresh = '<code title="Refresh the listings">npm run ingest</code>';
  const cards = [
    connCard({ mono: 'M', name: 'Manifund', kind: 'Public API', pill: statusPill(mf.count ? 'on' : 'off', mf.count ? 'Connected' : 'Not connected'),
      tip: 'Open AI safety proposals and their platform records: money already moved, earlier projects, reports. Read only.',
      rows: [['Open asks', `<b class="tnum">${num(mf.count ?? 0)}</b>`], ['Fetched', fetched]],
      setup: [['Endpoint', apiRow(mf.api)], ['Refresh', refresh], ...(mf.docs ? [['Docs', link(mf.docs, 'API docs')]] : [])] }),
    connCard({ mono: 'g', name: 'grantmaking.ai', kind: 'Public API', pill: statusPill(gm.count ? 'on' : 'off', gm.count ? 'Connected' : 'Not connected'),
      tip: 'Open funding asks, with public grant records used as verified prior funding. Read only.',
      rows: [['Open asks', `<b class="tnum">${num(gm.count ?? 0)}</b>`], ['Fetched', fetched]],
      setup: [['Endpoint', apiRow(gm.api)], ['Refresh', refresh], ...(gm.docs ? [['Docs', link(gm.docs, 'API docs')]] : [])] }),
    connCard({ mono: icon('shieldCheck'), name: 'Reliability API', kind: 'Background checks', pill: statusPill(st.reliability.configured ? 'on' : 'off', st.reliability.configured ? 'Connected' : 'Not connected'),
      tip: 'Background checks on the organisations and bodies behind each option, shown beside the gate and cached for 14 days.',
      setup: [['Set', '<code>RELIABILITY_API_URL</code> <code>RELIABILITY_API_KEY</code>']] }),
    connCard({ mono: icon('sparkle'), name: 'Claude', kind: 'Optional model', pill: statusPill(st.llm.enabled ? 'on' : 'off', st.llm.enabled ? 'Connected' : 'Not connected'),
      tip: st.llm.enabled ? 'Research agents gather evidence with public APIs first, then Claude judges it.' : 'No key on this server. Every step has a deterministic fallback.',
      setup: st.llm.enabled && st.llm.model ? [['Model', `<code>${esc(st.llm.model)}</code>`]] : [['Set', '<code>THESISMAP_ANTHROPIC_API_KEY</code>']] }),
    null, null,
    connCard({ mono: icon('link'), cls: 'future', name: "Other funders' stacks", kind: 'Next integration point', pill: statusPill('none', 'Not built'),
      tip: 'Each funder connects their own application stack and talent pool through the same endpoints, so an option found in one stack can be surfaced, with permission, to another. The endpoints below are the shape that layer would call.' }),
  ];
  const group = (title, list, cls = '', after = '') => `<div class="dc-group ${cls}"><div class="dc-group-h"><h3>${esc(title)}</h3></div><div class="dc-conns-row">${list.join('')}</div>${after}</div>`;
  const merged = st.data.count != null && (mf.count || 0) + (gm.count || 0) !== st.data.count
    ? `<p class="dc-merged" title="Listings that appear on both platforms are merged into one option">${icon('layers')}${num(st.data.count)} open after merging duplicates</p>` : '';
  return down + group('Sources', cards.slice(0, 2), '', merged) + group('Services', [cards[3], cards[2], cards[6]], 'is-optional');
}

// ---------- private uploads ----------
function slotHtml({ id, title, ic, count, unit, cols, sample, what }) {
  return `<article class="card dc-slot" id="slot-${id}" data-slot="${id}">
    <div class="card-head"><span class="dc-slot-ic">${icon(ic)}</span><h2>${esc(title)}</h2>${privateBadge()}<span class="spacer"></span><span class="dc-count" data-count>${count ? `<b class="tnum">${num(count)}</b> ${esc(unit)}` : 'Empty'}</span></div>
    <div class="card-body">
      <p class="dc-what">${what}</p>
      <div class="dc-drop" data-drop tabindex="-1"><input type="file" accept=".csv,.json,text/csv,application/json" class="sr-only" id="file-${id}" data-file>
        <span class="dc-drop-ic">${icon('upload')}</span>
        <div class="dc-drop-t"><b>Drop CSV or JSON</b><span>or <label for="file-${id}" class="dc-pick" tabindex="0" role="button" title="Replaces what is loaded">choose file</label></span></div>
      </div>
      <details class="disclose dc-spec"><summary>Columns <span class="faint">${num(cols.length)}</span></summary><div class="dc-cols">${cols.map((c) => `<code>${esc(c)}</code>`).join('')}</div></details>
    </div>
    <div class="card-foot dc-slot-foot"><a href="${esc(sample)}" download title="Made-up rows">${icon('download')}Example CSV</a><span class="spacer"></span><button class="btn sm ghost danger" data-clear ${count ? '' : 'disabled'}>${icon('x')}Remove all</button></div>
  </article>`;
}

// ---------- endpoints ----------
function exampleStatements() {
  // The goal and worry statements, as the thesis matched them, so the live response agrees with the Thesis screen.
  const worries = (state.session?.statements || []).filter((x) => x.kind === 'goal' || x.kind === 'worry').map((x) => x.text);
  return worries.length ? { from: 'thesis', list: worries } : { from: 'neutral', list: ['I worry that AI systems trained to look safe in testing will behave differently once they are deployed widely and nobody checks them.'] };
}
function exampleFunder() {
  const f = state.session?.funder;
  const known = new Set((state.library?.templates || []).map((t) => t.id));
  // The API ranks against library threat models; a thesis on the funder's own chain alone falls back to the library example.
  if (f?.templates?.some((t) => known.has(t.id) && t.status !== 'rejected')) {
    const c = f.constraints || {};
    const constraints = Object.fromEntries(Object.entries({ exclude_interventions: c.exclude_interventions, exclude_keywords: c.exclude_keywords, organisations_only: c.organisations_only, max_ask_usd: c.max_ask_usd }).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)));
    return { from: 'thesis', funder: { templates: f.templates.filter((t) => t.status !== 'rejected' && known.has(t.id)).map((t) => ({ id: t.id, status: t.status, steps: t.steps || {} })), ...(f.money ? { money: f.money } : {}), ...(Object.keys(constraints).length ? { constraints } : {}) } };
  }
  const t = state.library?.templates?.[0];
  return { from: 'library', funder: { templates: t ? [{ id: t.id, status: 'confirmed', steps: {} }] : [] } };
}
function endpoints() {
  const st = exampleStatements();
  const fu = exampleFunder();
  return [
    { id: 'templates', method: 'GET', path: '/api/v1/templates', title: 'Threat models', ic: 'book',
      desc: 'The threat-model templates (causal steps, cruxes with the standard argument and common departures, interventions per step, sources) and the intervention taxonomy. Use it to label applications in your own system with the same vocabulary.',
      returns: '<code>templates[]</code>, <code>interventions[]</code>' },
    { id: 'match', method: 'POST', path: '/api/v1/match', title: 'Match words', ic: 'quote',
      desc: 'Send what a funder says about how AI goes wrong; get back every template with a score and the funder\'s phrases it rests on. Stateless: nothing is stored.',
      body: { statements: st.list },
      bodyNote: st.from === 'thesis' ? ['Your words', 'The example statements are your thesis’s goal and worry statements, verbatim'] : ['Example', 'A neutral example sentence. Start a thesis and this uses your own words, verbatim'],
      returns: '<code>matches[]</code>: template, name, score, evidence (statement and phrases), method' },
    { id: 'rank', method: 'POST', path: '/api/v1/rank', title: 'Rank options', ic: 'shieldCheck',
      desc: 'Send a funder (threat models, money, constraints) and, if you like, your own applications in <code>opportunities</code>; get the shortlist with gate checks first and fit reasons second, and whether the fallback was used. Your records are ranked in memory and not stored.',
      body: { funder: fu.funder, include_public: true },
      bodyNote: fu.from === 'thesis' ? ['Your thesis', 'The example funder is built from your current thesis: its threat models and stances, money and constraints'] : ['Example', 'A minimal example funder: the first threat model in the library, confirmed. Start a thesis and this uses yours'],
      returns: '<code>counts</code>, <code>fallback_used</code>, <code>shortlist[]</code> with <code>gate.checks[]</code> and <code>fit.paths[]</code>' },
    { id: 'log', method: 'GET', path: '/api/log/export?format=json', title: 'Decision log', ic: 'decisions', formats: true,
      desc: "Every thesis on this machine: the funder's beliefs verbatim, the tool's inferences, the first read, what was shown with the settings used, and each decision. CSV gives one row per decision for a spreadsheet or another system.",
      returns: 'JSON: <code>format</code>, <code>sessions[]</code> · CSV: one row per decision' },
  ];
}

const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
function curlFor(ep, path, origin) {
  if (ep.method === 'GET') return `curl ${shq(origin + path)}`;
  return `curl -X POST ${shq(origin + path)} \\\n  -H 'Content-Type: application/json' \\\n  -d ${shq(JSON.stringify(ep.body, null, 2))}`;
}
function jsFor(ep, path, origin) {
  if (ep.method === 'GET') return `const res = await fetch(${JSON.stringify(origin + path)});\nconst data = await res.${path.includes('format=csv') ? 'text' : 'json'}();`;
  const body = JSON.stringify(ep.body, null, 2).replace(/\n/g, '\n  ');
  return `const res = await fetch(${JSON.stringify(origin + path)}, {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify(${body}),\n});\nconst data = await res.json();`;
}

/** Light syntax colouring of JSON or shell text; every piece is escaped. */
function highlight(text, lang) {
  if (lang === 'csv' || lang === 'text') return esc(text);
  const re = lang === 'json'
    ? /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g
    : /("(?:\\.|[^"\\])*"|'(?:[^'\\]|\\.|'\\'')*')|\b(curl|const|await|fetch|method|headers|body|JSON|stringify)\b|(-X|-H|-d)\b/g;
  let out = ''; let last = 0; let m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    if (lang === 'json') {
      if (m[1]) out += m[2] ? `<span class="tk-k">${esc(m[1])}</span>${esc(m[2])}` : `<span class="tk-s">${esc(m[1])}</span>`;
      else if (m[3]) out += `<span class="tk-n">${esc(m[3])}</span>`;
      else out += `<span class="tk-l">${esc(m[4])}</span>`;
    } else if (m[1]) out += `<span class="tk-s">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="tk-k">${esc(m[2])}</span>`;
    else out += `<span class="tk-l">${esc(m[3])}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB`);

function endpointHtml(ep) {
  return `<article class="card dc-ep" id="ep-${ep.id}" data-ep="${ep.id}">
    <div class="dc-ep-head"><span class="dc-method ${ep.method.toLowerCase()}">${ep.method}</span><code class="dc-path" data-path>${esc(ep.path)}</code>
      <button class="btn ghost sm icon" data-copy-path aria-label="Copy URL" title="Copy URL">${icon('copy')}</button>
      <h3 class="dc-ep-name" title="${esc(ep.desc.replace(/<[^>]+>/g, ''))}">${icon(ep.ic)}${esc(ep.title)}</h3><span class="spacer"></span>
      ${ep.bodyNote ? `<span class="dc-ep-tag" title="${esc(ep.bodyNote[1])}">${icon(ep.bodyNote[0] === 'Example' ? 'info' : 'quote')}${esc(ep.bodyNote[0])}</span>` : ''}
      ${ep.formats ? '<div class="seg" role="group" aria-label="Format"><button type="button" data-fmt="json" aria-pressed="true">JSON</button><button type="button" data-fmt="csv" aria-pressed="false">CSV</button></div>' : ''}</div>
    <div class="dc-ep-code">
      <div class="dc-term">
        <div class="dc-term-bar"><div class="dc-term-tabs" role="tablist" aria-label="Example request"><button role="tab" aria-selected="true" data-lang="curl">cURL</button><button role="tab" aria-selected="false" data-lang="js">JavaScript</button></div>
          <button class="dc-term-btn" data-copy aria-label="Copy request" title="Copy request">${icon('copy')}<span>Copy request</span></button></div>
        <pre class="dc-pre" data-req data-content tabindex="0"></pre>
        ${ep.body ? `<details class="dc-edit"><summary>${icon('terminal')}Edit body</summary><label class="sr-only" for="body-${ep.id}">Request body (JSON)</label><textarea class="dc-body" id="body-${ep.id}" data-body spellcheck="false" rows="8"></textarea><div class="dc-body-err" data-body-err role="alert"></div></details>` : ''}
        <div class="dc-term-run"><span class="dc-hint" title="Returns">${icon('arrowRight')}${ep.returns}</span><button class="btn sm dc-send" data-send>${icon('play')}Send request</button></div>
      </div>
      <div class="dc-resp hidden" data-resp aria-live="polite"></div>
    </div>
  </article>`;
}

function wireEndpoint(card, ep, origin) {
  let lang = 'curl', path = ep.path, full = false, lastText = null, lastLang = 'json';
  const req = $('[data-req]', card), resp = $('[data-resp]', card);
  const code = () => (lang === 'curl' ? curlFor(ep, path, origin) : jsFor(ep, path, origin));
  const drawReq = () => { req.innerHTML = highlight(code(), 'shell'); $('[data-path]', card).textContent = path; };
  drawReq();
  // Editable body: try your own input; the examples and the request follow it.
  const bodyEl = $('[data-body]', card);
  if (bodyEl) {
    bodyEl.value = JSON.stringify(ep.body, null, 2);
    bodyEl.addEventListener('input', () => {
      const err = $('[data-body-err]', card);
      try { ep.body = JSON.parse(bodyEl.value); err.textContent = ''; bodyEl.removeAttribute('aria-invalid'); drawReq(); $('[data-send]', card).disabled = false; }
      catch (e2) { err.textContent = `Fix the JSON: ${e2.message}`; bodyEl.setAttribute('aria-invalid', 'true'); $('[data-send]', card).disabled = true; }
    });
  }
  $$('[data-lang]', card).forEach((b) => b.addEventListener('click', () => { lang = b.dataset.lang; $$('[data-lang]', card).forEach((x) => x.setAttribute('aria-selected', String(x === b))); drawReq(); }));
  $$('[data-lang]', card).forEach((b) => b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const o = $$('[data-lang]', card).find((x) => x !== b); o.focus(); o.click(); } }));
  $$('[data-fmt]', card).forEach((b) => b.addEventListener('click', () => { path = `/api/log/export?format=${b.dataset.fmt}`; $$('[data-fmt]', card).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawReq(); }));
  $('[data-copy]', card).addEventListener('click', async () => { toast((await copyText(code())) ? 'Request copied' : 'Could not copy', { kind: 'info', ms: 1800 }); });
  $('[data-copy-path]', card).addEventListener('click', async () => { toast((await copyText(origin + path)) ? 'URL copied' : 'Could not copy', { kind: 'info', ms: 1800 }); });

  const drawResp = (meta) => {
    const lines = lastText.split('\n');
    const cut = !full && lines.length > PREVIEW_LINES;
    const shown = cut ? lines.slice(0, PREVIEW_LINES).join('\n') : lastText;
    resp.innerHTML = `<div class="dc-resp-bar"><span class="dc-code ${meta.ok ? 'ok' : 'err'}">${esc(meta.status)} ${esc(meta.statusText)}</span><span>${esc(meta.ms)} ms</span><span>${esc(kb(meta.bytes))}</span><span>${num(lines.length)} lines</span><span class="spacer"></span><button class="dc-term-btn" data-copy-resp>${icon('copy')}<span>Copy</span></button></div>
      <pre class="dc-pre resp${cut ? ' cut' : ''}" data-content tabindex="0">${highlight(shown, lastLang)}</pre>
      ${lines.length > PREVIEW_LINES ? `<div class="dc-resp-more"><button class="link-btn" data-more>${full ? `Show ${PREVIEW_LINES} lines` : `Show all ${num(lines.length)}`}</button></div>` : ''}`;
    $('[data-more]', resp)?.addEventListener('click', () => { full = !full; drawResp(meta); });
    $('[data-copy-resp]', resp).addEventListener('click', async () => { toast((await copyText(lastText)) ? 'Response copied' : 'Could not copy', { kind: 'info', ms: 1800 }); });
  };
  $('[data-send]', card).addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.innerHTML = `${icon('refresh')}Sending…`;
    resp.classList.remove('hidden'); resp.classList.add('loading');
    const t0 = performance.now();
    try {
      const res = await fetch(path, ep.method === 'GET' ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ep.body) });
      const raw = await res.text();
      const ms = Math.round(performance.now() - t0);
      const isJson = (res.headers.get('content-type') || '').includes('json');
      try { lastText = isJson ? JSON.stringify(JSON.parse(raw), null, 2) : raw; } catch { lastText = raw; }
      lastLang = isJson ? 'json' : 'csv';
      full = false;
      drawResp({ ok: res.ok, status: res.status, statusText: res.statusText || (res.ok ? 'OK' : 'Error'), ms, bytes: new Blob([raw]).size });
    } catch (err) {
      resp.innerHTML = `<div class="dc-fail">${icon('warn')}<span>Request failed: ${esc(err.message)}. Try again.</span></div>`;
    }
    resp.classList.remove('loading');
    btn.disabled = false; btn.innerHTML = `${icon('play')}Send request`;
  });
}

// ---------- render ----------
// ---------- ranking settings (read-only view of config/ranking.json) ----------
function settingsHtml(cfg) {
  if (!cfg?.gate || !cfg?.fit) return '';
  const g = cfg.gate, f = cfg.fit;
  const usd = (n) => (n == null ? '—' : `$${Number(n).toLocaleString('en-GB')}`);
  const row = (k, v, note = '') => `<div class="dc-set-row"${note ? ` title="${esc(note)}"` : ''}><dt>${esc(k)}</dt><dd><b class="tnum">${v}</b></dd></div>`;
  const SIG = { verified_prior_grant: 'Verified prior grant', platform_donations: 'Money moved on the platform', public_endorsement: 'Public named endorsement', reliability_score: 'Reliability score', hackathon_origin: 'Hackathon origin', research_supported_claim: 'Claim supported by tool research', delivered_past_project: 'Delivered a past grant' };
  const STANCE = { agree: 'Agrees', partly: 'Partly differs', depart: 'Differs', reject_framing: 'Rejects the framing', unanswered: 'Not asked', emphasised: 'Stressed' };
  return `<section class="dc-sec" id="dc-settings" aria-labelledby="dc-set-h">
    <div class="section-head"><h2 id="dc-set-h">Ranking settings</h2><span class="sub dc-ro" title="Read on every request; edit config/ranking.json to tune. Each value is explained in docs/ranking.md">${icon('lock')}Read only · set in <code>config/ranking.json</code></span></div>
    <div class="dc-sets">
      <div class="card dc-set"><div class="card-head"><h2>${icon('shieldCheck')}Gate</h2></div><dl class="card-body">
        ${row('Max ask, no record', esc(usd(g.max_ask_without_verified_record_usd)), 'Largest ask without a verified record; above this, unproven teams fail')}
        ${row('Ask / verified funding', `${esc(g.max_ask_to_largest_verified_funding_ratio)}×`, 'Ask against the largest verified funding, at most')}
        ${row('Signals needed', esc(g.min_verified_track_record_signals), `Track-record signals needed; an unknown result counts as ${g.unknown_is}`)}
        ${row('Exception up to', esc(usd(g.small_ask_without_record_usd)), 'Small first asks let through without a record, shown as passed by exception')}
        <div class="dc-set-row" title="Signals that count towards the track-record check"><dt>Track record</dt><dd class="dc-set-tags">${Object.entries(g.track_record_signals || {}).map(([k, on]) => `<span class="badge ${on ? 'outline' : 'neutral'}" title="${esc(`${SIG[k] || k}: ${on ? 'counts' : 'does not count'} as track record`)}">${on ? icon('check') : icon('minus')}${esc(SIG[k] || k)}</span>`).join('')}</dd></div>
      </dl></div>
      <div class="card dc-set"><div class="card-head"><h2>${icon('target')}Fit</h2></div><dl class="card-body">
        <div class="dc-set-row" title="Weight of a step by your stance"><dt>Step weight</dt><dd class="dc-set-tags">${Object.entries(f.step_weight || {}).map(([k, v]) => `<span class="badge outline" title="${esc(`Weight of a step where your stance is “${STANCE[k] || k}”: ×${v}`)}">${esc(STANCE[k] || k)} <b class="tnum">${esc(v)}</b></span>`).join('')}</dd></div>
        ${row('Close match', esc(Math.round((f.close_match_threshold || 0) * 100)), 'Close-match threshold, fit out of 100')}
        ${row('Size weight', esc(f.size_weight), 'Weight of grant size in fit')}
        ${row('Shortlist', esc(cfg.shortlist?.max_options ?? '—'), 'Shortlist length')}
        ${row('Fallback', cfg.fallback?.enabled ? `up to ${esc(cfg.fallback.max_options)}` : 'off', 'When nothing passes the gate: closest fits, flagged')}
      </dl></div>
    </div>
  </section>`;
}

export async function render(host) {
  const [st, , cfg] = await Promise.all([loadStatus().catch(() => STATUS_UNAVAILABLE), loadLibrary().catch(() => null), api('/api/config').catch(() => null)]);
  const origin = location.origin;
  const eps = endpoints();
  host.innerHTML = `
  <div class="page-head"><div class="titles"><h1>Data and connections</h1></div>
    <div class="actions"><a class="btn" href="#dc-endpoints" data-jump>${icon('terminal')}Endpoints</a><a class="btn" href="#dc-uploads" data-jump>${icon('upload')}Upload data</a></div></div>

  <section class="dc-sec" id="dc-connections" aria-labelledby="dc-con-h">
    <div class="section-head"><h2 id="dc-con-h">Connections</h2><span class="sub">${num(st.library.templates)} threat models · ${num(st.library.interventions)} kinds of work</span></div>
    <div class="dc-conns" id="dc-conns">${connectionsHtml(st)}</div>
  </section>

  <section class="dc-sec" id="dc-uploads" aria-labelledby="dc-up-h">
    <div class="section-head"><h2 id="dc-up-h">Your data</h2><span class="sub" title="Stored on this machine, git-ignored, never sent anywhere">${icon('lock')}<code>data/local/private/</code></span></div>
    <div class="dc-slots">
      ${slotHtml({ id: 'applications', title: 'Your application stack', ic: 'file', count: st.private.applications, unit: st.private.applications === 1 ? 'application' : 'applications', cols: APP_COLS, sample: '/sample-applications.csv', what: '<span title="Ranked with the same gate and fit as public options. Columns ending in _verified are ones you vouch for.">Applications you hold. Treated as <b>claimed by applicant</b>.</span>' })}
      ${slotHtml({ id: 'talent', title: 'Your talent pool', ic: 'users', count: st.private.talent, unit: st.private.talent === 1 ? 'person' : 'people', cols: TALENT_COLS, sample: '/sample-talent.csv', what: '<span title="Used only to suggest people for gaps, on this machine. Never shown with contact details.">People you know, matched to gaps.</span>' })}
    </div>
  </section>

  <section class="dc-sec" id="dc-endpoints" aria-labelledby="dc-ep-h">
    <div class="section-head"><h2 id="dc-ep-h">Integration points</h2><span class="sub" title="JSON over HTTP on this server. Full reference in docs/integration.md"><code>${esc(origin)}</code></span></div>
    <div class="dc-eps">${eps.map(endpointHtml).join('')}</div>
  </section>
  ${settingsHtml(cfg)}`;

  $$('[data-jump]', host).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo($(a.getAttribute('href'), host)); }));
  eps.forEach((ep) => wireEndpoint($(`[data-ep="${ep.id}"]`, host), ep, origin));
  wireSlots(host);
}

function wireSlots(host) {
  const refresh = async () => {
    let st; try { st = await loadStatus(); } catch { st = STATUS_UNAVAILABLE; }
    state.results = null; state.pipeline = null; state.overview = null; // re-rank with the private stack next time
    $('#dc-conns', host).innerHTML = connectionsHtml(st);
    $$('#dc-conns [data-jump]', host).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); jumpTo($('#dc-uploads', host)); }));
    for (const [id, n, one, many] of [['applications', st.private.applications, 'application', 'applications'], ['talent', st.private.talent, 'person', 'people']]) {
      const slot = $(`[data-slot="${id}"]`, host);
      $('[data-count]', slot).innerHTML = n ? `<b class="tnum">${num(n)}</b> ${n === 1 ? one : many}` : 'Empty';
      $('[data-clear]', slot).disabled = !n;
    }
  };
  $$('[data-slot]', host).forEach((slot) => {
    const id = slot.dataset.slot;
    const url = `/api/private/${id}`;
    const drop = $('[data-drop]', slot), file = $('[data-file]', slot);
    const noun = id === 'talent' ? ['person', 'people'] : ['application', 'applications'];
    const upload = async (f) => {
      if (!f) return;
      const format = /\.json$/i.test(f.name) || f.type === 'application/json' ? 'json' : 'csv';
      if (!/\.(csv|json)$/i.test(f.name) && !/csv|json/.test(f.type)) { toast('Choose a CSV or JSON file', { kind: 'error' }); return; }
      slot.classList.add('busy');
      try {
        const r = await api(url, { method: 'POST', body: { format, content: await f.text() } });
        await refresh();
        toast(`Loaded ${plural(r.count, noun[0], noun[1])}`);
      } catch (err) { toast(`Could not load ${f.name}: ${err.message}`, { kind: 'error', ms: 5000 }); }
      slot.classList.remove('busy'); file.value = '';
    };
    file.addEventListener('change', () => upload(file.files[0]));
    $('.dc-pick', slot).addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); if (t === 'drop' || !drop.contains(e.relatedTarget)) drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => upload(e.dataTransfer?.files?.[0]));
    $('[data-clear]', slot).addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try { await api(url, { method: 'DELETE' }); await refresh(); toast(`Removed all ${noun[1]}`); } catch (err) { btn.disabled = false; toast(`Could not remove: ${err.message}`, { kind: 'error' }); }
    });
  });
}

// Scroll to a section and move keyboard focus there, respecting reduced motion.
function jumpTo(t) {
  if (!t) return;
  t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  t.focus({ preventScroll: true });
}
