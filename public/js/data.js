// Companion document: your data and connections. Public sources with fetch dates, private uploads kept on this
// machine (badged "your data · local"), and /api/v1/* presented as integration points for other software.
import { $, esc, link, api, fmtDateTime, toast, labelTables } from './util.js';
import { state, loadStatus } from './state.js';
import { renderColophon } from './app.js';

export async function renderData(main) {
  const nav = main.dataset.nav;
  const s = await loadStatus();
  if (main.dataset.nav !== nav) return;
  renderColophon();
  const origin = location.origin;
  const src = s.data.sources || {};
  main.innerHTML = `<div class="companion view-in">
    <header class="doc-head">
      <p class="kicker"><span class="acc">ThesisMap</span> · Companion document</p>
      <h1 class="doc-title">Your data and connections</h1>
      <p class="doc-dek">ThesisMap is a layer other grantmaking software can call, not a replacement for it. Public listings come in through official APIs; your own applications and talent list stay on this machine and are evaluated the same way.</p>
    </header>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">1</span> Connected sources</h2>
      <div class="table-wrap"><table class="data conn"><thead><tr><th>Source</th><th>Status</th><th>What it provides</th><th>As of</th></tr></thead><tbody>
        <tr><td><b>Manifund</b><br>${link(src.manifund?.docs || 'https://manifund.org/docs', 'API documentation')}</td><td><span class="st on">Connected</span><br><span class="faint small">public API</span></td><td>${esc(src.manifund?.count ?? 0)} open AI safety proposals; money moved on the platform (verified)</td><td class="num">${esc(fmtDateTime(s.data.generated_at))}</td></tr>
        <tr><td><b>grantmaking.ai</b><br>${link(src.grantmaking_ai?.docs || 'https://app.grantmaking.ai/resources/api', 'API documentation')}</td><td><span class="st on">Connected</span><br><span class="faint small">public API</span></td><td>${esc(src.grantmaking_ai?.count ?? 0)} open funding asks, with third-party grant records (verified, with source links)</td><td class="num">${esc(fmtDateTime(s.data.generated_at))}</td></tr>
        <tr><td><b>Reliability API</b></td><td><span class="st ${s.reliability.configured ? 'on' : 'off'}">${s.reliability.configured ? 'Connected' : 'Not connected'}</span></td><td>${s.reliability.configured ? esc(s.reliability.note) : 'Checks the organisations behind each application against an external reliability service. Not connected on this server.'}</td><td>—</td></tr>
        <tr><td><b>Claude</b></td><td><span class="st ${s.llm.enabled ? 'on' : 'off'}">${s.llm.enabled ? 'On' : 'Off'}</span></td><td>${s.llm.enabled ? `Reads free-text answers and runs web research (${esc(s.llm.model || '')})` : 'Off on this server: every step uses public records and fixed rules.'}</td><td>—</td></tr>
        <tr><td><b>Your application stack</b> <span class="tag local">your data · local</span></td><td><span class="st ${s.private.applications ? 'on' : 'off'}">${esc(s.private.applications)} loaded</span></td><td>Your own applications, ranked alongside public ones</td><td>—</td></tr>
        <tr><td><b>Your talent pool</b> <span class="tag local">your data · local</span></td><td><span class="st ${s.private.talent ? 'on' : 'off'}">${esc(s.private.talent)} loaded</span></td><td>People matched to gaps in your brief</td><td>—</td></tr>
        <tr><td><b>Other funders' stacks</b></td><td><span class="st off">Not built</span></td><td>Each funder connects their own stack through the same endpoints, so the network can surface more options</td><td>—</td></tr>
      </tbody></table></div>
      ${(() => { const m = Number(src.manifund?.count) || 0; const g = Number(src.grantmaking_ai?.count) || 0; const n = Number(s.data.count) || 0; const dup = m + g - n; return m + g ? `<p class="small sans">The two platforms list ${m + g} asks between them${dup > 0 ? `; ${dup} appear on both and are merged` : ''}, leaving ${n} open asks that every brief draws on.</p>` : ''; })()}
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">2</span> Your applications <span class="tag local">your data · local</span></h2>
      <p>CSV or JSON with the columns <code>title, applicant, organisation, website, summary, amount_min, amount_ideal, track_record, prior_funding, prior_funding_verified, tags</code>. Everything is treated as claimed by the applicant except columns ending in <code>_verified</code>, which you vouch for. Stored in <code>data/local/private/</code> on this machine; never committed, never sent anywhere.</p>
      <div class="upload"><label class="btn" for="up-apps">Choose a file…</label><input type="file" id="up-apps" accept=".csv,.json" class="sr-only"><button type="button" class="btn quiet" id="clr-apps">Remove all</button><a class="small sans" href="/sample-applications.csv" download>Example CSV (made-up rows)</a></div>
      <p class="small sans muted" id="up-apps-msg" role="status"></p>
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">3</span> Your talent list <span class="tag local">your data · local</span></h2>
      <p>CSV or JSON with <code>name, role, skills, notes</code>. Used only on this machine, to match people to the gaps in your brief.</p>
      <div class="upload"><label class="btn" for="up-talent">Choose a file…</label><input type="file" id="up-talent" accept=".csv,.json" class="sr-only"><button type="button" class="btn quiet" id="clr-talent">Remove all</button><a class="small sans" href="/sample-talent.csv" download>Example CSV (made-up rows)</a></div>
      <p class="small sans muted" id="up-talent-msg" role="status"></p>
    </section>

    <section class="doc-sec"><h2 class="doc-h2"><span class="sec-n">4</span> Integration points</h2>
      <p>Other grantmaking software can call the same engine that produced your brief. All endpoints take and return JSON; they are stateless and keep nothing. See <code>docs/integration.md</code>.</p>
      <dl class="endpoints">
        <div><dt><span class="verb">GET</span> <code>${esc(origin)}/api/v1/templates</code></dt><dd>The threat-model library and the taxonomy of kinds of work.</dd></div>
        <div><dt><span class="verb">POST</span> <code>${esc(origin)}/api/v1/match</code></dt><dd>Match a funder’s statements to threat models. Body: <code>{"statements": ["how the funder thinks AI goes wrong", …]}</code></dd></div>
        <div><dt><span class="verb">POST</span> <code>${esc(origin)}/api/v1/rank</code></dt><dd>Quality gate, then fit, over public listings and your own records. Body: <code>{"funder": {…}, "opportunities": [your records], "include_public": true}</code></dd></div>
        <div><dt><span class="verb">GET</span> <code>${esc(origin)}/api/log/export?format=csv</code></dt><dd>Every decision recorded on this machine.</dd></div>
      </dl>
      <div class="tryit">
        <p class="label">Try the match endpoint</p>
        <p class="small">Type how someone thinks AI goes wrong. The request goes to <code>POST /api/v1/match</code> on this server, the same call another tool would make.</p>
        <form id="try-form" autocomplete="off">
          <label class="sr-only" for="try-text">A statement to match</label>
          <textarea id="try-text" rows="3" placeholder="For example: labs will deploy models that only pretend to be aligned"></textarea>
          <button type="submit" class="btn">Match these words</button>
        </form>
        <div id="try-out" aria-live="polite"></div>
      </div>
      <details class="tech-note"><summary class="sans small">Technical note for whoever runs this server</summary>
        <p class="small">Claude is switched on with <code>THESISMAP_ANTHROPIC_API_KEY</code>; the reliability service with <code>RELIABILITY_API_URL</code> and <code>RELIABILITY_API_KEY</code>. Private uploads and decision logs are stored in <code>data/local/</code>, which is never committed. Gate and fit settings are in <code>config/ranking.json</code>.</p>
      </details>
    </section>
  </div>`;
  labelTables(main);
  $('#try-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#try-text').value.trim();
    if (!text) return;
    const out = $('#try-out');
    out.innerHTML = '<p class="small faint">Matching…</p>';
    const body = { statements: [text] };
    try {
      const r = await api('/api/v1/match', { method: 'POST', body });
      const hits = (r.matches || []).filter((m) => m.score > 0).sort((a, b) => b.score - a.score);
      out.innerHTML = `${hits.length ? `<ol class="try-list">${hits.map((m) => `<li><b>${esc(m.name)}</b> <span class="faint num">match ${Math.round(m.score * 100)}%</span>${m.evidence?.[0]?.phrases?.length ? `<br><span class="small">on the words ${m.evidence[0].phrases.map((ph) => `<mark class="phrase">“${esc(ph)}”</mark>`).join(' ')}</span>` : ''}${m.why ? `<br><span class="small muted">${esc(m.why)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="small">No threat model in the library matches those words.</p>'}
        <p class="small faint">Method: ${esc([...new Set((r.matches || []).map((m) => m.method))].join(', ') || 'keywords')}.</p>
        <details class="tech-note"><summary class="sans small">The request and response</summary><pre class="json">POST /api/v1/match\n${esc(JSON.stringify(body, null, 2))}\n\n${esc(JSON.stringify(r, null, 2).slice(0, 2400))}${JSON.stringify(r).length > 2400 ? '\n…' : ''}</pre></details>`;
    } catch (err) { out.innerHTML = `<p class="small">The call failed: ${esc(err.message)}</p>`; }
  });
  // Check a file before it goes to the server: a malformed upload would otherwise replace good data or break
  // the ranking. Uploads replace what is loaded; the message says so.
  const check = (name, content, talent) => {
    const need = talent ? 'name' : 'title';
    if (/\.json$/i.test(name)) {
      let rows;
      try { rows = JSON.parse(content); } catch { return 'it is not valid JSON.'; }
      if (!Array.isArray(rows)) return 'it should be a JSON list of records, one per application or person.';
      if (!rows.length) return 'it has no records.';
      const bad = rows.findIndex((r) => !r || typeof r !== 'object' || Array.isArray(r) || !String(r[need] ?? '').trim());
      return bad >= 0 ? `record ${bad + 1} has no “${need}”.` : null;
    }
    const lines = content.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return 'it needs a header row and at least one row of data.';
    const head = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    if (!head.includes(need)) return `the header row has no “${need}” column.`;
    if ((content.match(/"/g) || []).length % 2) return 'a quotation mark is not closed, so rows would run together.';
    return null;
  };
  const up = async (inputSel, url, msgSel) => {
    const input = $(inputSel);
    const f = input.files[0];
    if (!f) return;
    const talent = url.includes('talent');
    const content = await f.text();
    input.value = '';
    const problem = check(f.name, content, talent);
    if (problem) { $(msgSel).textContent = `Not loaded: ${f.name} could not be used because ${problem} Nothing already loaded was changed.`; return; }
    const before = talent ? state.status?.private?.talent || 0 : state.status?.private?.applications || 0;
    try {
      const r = await api(url, { method: 'POST', body: { format: /\.json$/i.test(f.name) ? 'json' : 'csv', content } });
      $(msgSel).textContent = `Loaded ${r.count} ${r.count === 1 ? 'row' : 'rows'} from ${f.name}${before ? `, replacing the ${before} loaded before` : ''}. ${talent ? 'They are matched to the gaps in your next brief.' : 'They are ranked alongside public options in your next brief.'}`;
      await loadStatus(); renderColophon();
    } catch (e) { $(msgSel).textContent = `Could not load ${f.name}: ${e.message}`; }
  };
  $('#up-apps').addEventListener('change', () => up('#up-apps', '/api/private/applications', '#up-apps-msg'));
  $('#up-talent').addEventListener('change', () => up('#up-talent', '/api/private/talent', '#up-talent-msg'));
  $('#clr-apps').addEventListener('click', async () => { await api('/api/private/applications', { method: 'DELETE' }); $('#up-apps-msg').textContent = 'Removed from this machine.'; await loadStatus(); renderColophon(); toast('Applications removed'); });
  $('#clr-talent').addEventListener('click', async () => { await api('/api/private/talent', { method: 'DELETE' }); $('#up-talent-msg').textContent = 'Removed from this machine.'; await loadStatus(); renderColophon(); toast('Talent list removed'); });
  void state;
}
