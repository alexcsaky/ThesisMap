// 09 Custody: who holds what. Public listings (held by the platforms), what is held for the funder on this
// machine (private stack, talent pool, session records), and the external services the tool may call.
// Then the integration points other grantmaking software can call. ThesisMap is a layer, not a replacement.
import { $, esc, link, dateTime, plural, api, skeleton, claimedMark, statusMark, privMark } from '../util.js';
import { state, loadStatus } from '../state.js';

let el = null;
let token = 0;
let sessionsCount = null;
const msgs = { apps: '', talent: '' };

export function render(root) {
  el = root;
  const my = ++token;
  el.className = 'view';
  if (state.status) paint(); else el.innerHTML = `${headHtml()}${skeleton(8)}`;
  Promise.all([loadStatus(), api('/api/sessions').then((l) => { const real = l.filter((x) => !x.persona); sessionsCount = { all: l.length, demo: l.length - real.length, signed: real.filter((x) => x.stage === 'results' || x.decisions > 0).length }; }).catch(() => {})])
    .then(() => { if (my === token && location.hash.startsWith('#/custody')) paint(); })
    .catch((e) => { if (my === token && location.hash.startsWith('#/custody') && !state.status) el.innerHTML = `${headHtml()}<div class="banner fail"><b>Status could not be loaded.</b> ${esc(e.message)}</div>`; });
}

function headHtml() {
  return `<div class="page-head"><div>
    <div class="kicker">Section 09 · Record</div>
    <h1>Custody</h1>
    <p class="lede">Who holds each piece of information, where it lives, and what leaves this machine. Public listings stay with the platforms that publish them; your own applications, talent list and records stay here.</p>
  </div></div>`;
}

function paint() {
  const s = state.status;
  if (!s) return;
  const focusId = document.activeElement?.id;
  const src = s.data?.sources || {};
  const mf = src.manifund || {}, ga = src.grantmaking_ai || {};
  el.innerHTML = `${headHtml()}
  <section class="sec" aria-labelledby="cu-hold">
    <div class="sec-head"><span class="no">1</span><h2 id="cu-hold">Holdings</h2><span class="aside">Three custodians, kept apart</span></div>
    <div class="custody">
      <section aria-labelledby="cu-pub">
        <h3 id="cu-pub">Public record</h3>
        <div class="who-holds">Held by the platforms · read through their official APIs</div>
        <div class="asset"><div class="nm"><span>Manifund</span><span class="tnum">${plural(mf.count ?? 0, 'listing')}</span></div>
          <div class="ds">Open AI safety proposals, public API. ${link(mf.docs || 'https://manifund.org/docs', 'API documentation')}</div></div>
        <div class="asset"><div class="nm"><span>grantmaking.ai</span><span class="tnum">${plural(ga.count ?? 0, 'listing')}</span></div>
          <div class="ds">Open funding asks, with public grant records. ${link(ga.docs || 'https://app.grantmaking.ai/resources/api', 'API documentation')}</div></div>
        <div class="asset"><div class="nm"><span>Last fetched</span><span class="tnum">${esc(dateTime(s.data?.generated_at))}</span></div>
          <div class="ds">${plural(s.data?.count ?? 0, 'open opportunity', 'open opportunities')} after merging listings that appear on both platforms. Each fetch is cached with its URL and date in <code>data/cache/</code>.</div></div>
        <div class="asset"><div class="nm"><span>How it is held</span></div>
          <div class="ds">Applicant text is kept as short excerpts with a link back to the listing, never as full copies, and is marked ${claimedMark()}. Only platform records, such as money already moved or an earlier grant, are marked ${statusMark('verified')}.</div></div>
      </section>

      <section aria-labelledby="cu-local">
        <h3 id="cu-local">Held for you, on this machine</h3>
        <div class="who-holds">Stored in <code>data/local/</code> · never committed or sent anywhere</div>
        <div class="asset"><div class="nm"><span>Your application stack</span>${privMark()}</div>
          <div class="ds"><b class="tnum">${plural(s.private?.applications ?? 0, 'application')}</b> loaded. Ranked alongside the public listings in your next pipeline.</div></div>
        <div class="asset"><div class="nm"><span>Your talent pool</span>${privMark()}</div>
          <div class="ds"><b class="tnum">${plural(s.private?.talent ?? 0, 'person', 'people')}</b> loaded. Used only to suggest people for unfilled mandates, on this machine.</div></div>
        <div class="asset"><div class="nm"><span>Session records and minutes</span>${privMark()}</div>
          <div class="ds">${sessionsCount != null ? `<b class="tnum">${plural(sessionsCount.all, 'session')}</b> (${sessionsCount.demo} demo-funder replays; of the rest, ${sessionsCount.signed} signed, the others unfinished drafts) in` : 'Kept in'} <code>data/local/sessions/</code>: your words verbatim, the sealed first read, what was shown and every decision. <a href="#/minutes">See the minutes</a>.</div></div>
      </section>

      <section aria-labelledby="cu-ext">
        <h3 id="cu-ext">External services</h3>
        <div class="who-holds">Called only when configured on this machine</div>
        <div class="asset"><div class="nm"><span>Claude</span><span class="cu-state ${s.llm?.enabled ? 'on' : ''}"><span class="dot ${s.llm?.enabled ? 'on' : ''}"></span>${s.llm?.enabled ? 'On' : 'Off'}</span></div>
          <div class="ds">${s.llm?.enabled ? `Model ${esc(s.llm.model || '')}.` : esc(s.llm?.reason || 'No key set.')}</div>
          <div class="ds"><b>What is sent:</b> when on, your interview replies (to match threat models and read your position on each challenge), and listing text with public evidence when research is run on an option. When off, nothing is sent and every step uses deterministic rules.</div></div>
        <div class="asset"><div class="nm"><span>Reliability API</span><span class="cu-state ${s.reliability?.configured ? 'on' : ''}"><span class="dot ${s.reliability?.configured ? 'on' : ''}"></span>${s.reliability?.configured ? 'Connected' : 'Not connected'}</span></div>
          <div class="ds">${esc(s.reliability?.note || '')}</div>
          <div class="ds"><b>What is sent:</b> when connected and a check is requested for an option, the name of the applicant organisation and of bodies the application cites, with a website where known. Results come back as an external signal for the quality gate.</div></div>
      </section>
    </div>
  </section>

  <section class="sec" aria-labelledby="cu-up">
    <div class="sec-head"><span class="no">2</span><h2 id="cu-up">Deposit your own records</h2>${privMark()}<span class="aside">Uploading replaces the current list</span></div>
    <div class="cu-uploads">
      <div class="cu-upload">
        <h3>Applications</h3>
        <p class="small">CSV or JSON. Columns: <code>title, applicant, organisation, website, summary, amount_min, amount_ideal, track_record, prior_funding, prior_funding_verified, tags</code>. Everything is treated as ${claimedMark()} except columns ending in <code>_verified</code>, which you vouch for. Stored in <code>data/local/private/</code>.</p>
        <div class="upload">
          <label class="btn sm cu-file" for="up-apps">Choose a file to upload<input type="file" id="up-apps" accept=".csv,.json,text/csv,application/json" class="sr"></label>
          <button type="button" class="btn sm" id="clr-apps" aria-label="Remove all applications"${s.private?.applications ? '' : ' disabled'}>Remove all</button>
          <a class="small" href="/sample-applications.csv" download>Example CSV (made-up rows)</a>
        </div>
        <p class="small cu-msg" id="up-apps-msg" role="status">${esc(msgs.apps)}</p>
      </div>
      <div class="cu-upload">
        <h3>Talent list</h3>
        <p class="small">CSV or JSON with <code>name, role, skills, notes</code>. Used only to match people to unfilled mandates on this machine. Stored in <code>data/local/private/</code>.</p>
        <div class="upload">
          <label class="btn sm cu-file" for="up-talent">Choose a file to upload<input type="file" id="up-talent" accept=".csv,.json,text/csv,application/json" class="sr"></label>
          <button type="button" class="btn sm" id="clr-talent" aria-label="Remove all talent"${s.private?.talent ? '' : ' disabled'}>Remove all</button>
          <a class="small" href="/sample-talent.csv" download>Example CSV (made-up rows)</a>
        </div>
        <p class="small cu-msg" id="up-talent-msg" role="status">${esc(msgs.talent)}</p>
      </div>
    </div>
  </section>

  <section class="sec" aria-labelledby="cu-int">
    <div class="sec-head"><span class="no">3</span><h2 id="cu-int">Integration points</h2><span class="aside">JSON over HTTP · see <code>docs/integration.md</code></span></div>
    <p class="cu-intro">ThesisMap is a layer that other grantmaking software can call, not a replacement for it. Your application system can send its records for ranking, read the threat-model library, and take the decision log back. Private records sent here are processed on this machine and not forwarded.</p>
    <div class="cu-endpoints">${endpointsHtml()}</div>
    <div class="try">
      <div class="kicker" style="margin-bottom:6px">Try one: <code>POST /api/v1/match</code></div>
      <p class="plain">Send a funder's statements as another system would, and see the threat models they match, with the phrases each match rests on. Nothing is stored.</p>
      <label class="sr" for="try-text">Statement to match</label>
      <textarea id="try-text" rows="3" placeholder="For example: models learn to look aligned in testing, then pursue their own goals once deployed."></textarea>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><button class="btn sm" type="button" id="try-go">Send request</button><span class="plain" id="try-status" role="status"></span></div>
      <div id="try-out"></div>
    </div>
    <div class="infer cu-future"><span class="infer-label">Future · not built</span>Other funders' stacks: each funder would connect their own applications and talent pool through these same endpoints, so that, with permission, an option found in one funder's stack could be surfaced to another.</div>
  </section>`;
  wire();
  if (focusId && $(`#${focusId}`)) $(`#${focusId}`).focus();
}

function endpointsHtml() {
  const o = location.origin;
  const eps = [
    ['GET', '/api/v1/templates', 'The threat-model library: causal steps, cruxes with the standard argument and common departures, interventions per step, sources; and the intervention taxonomy.'],
    ['POST', '/api/v1/match', 'Send a funder\'s statements (<code>{"statements": [...]}</code>); returns each threat model with a score and the phrases it rests on.'],
    ['POST', '/api/v1/rank', 'Send a funder profile and your own opportunity records (<code>include_public</code> to add the public listings); returns the shortlist with each gate check and fit reason, and whether the fallback was used.'],
    ['GET', '/api/log/export?format=csv', 'The decision log for every session, one row per decision. <code>format=json</code> for the full record.'],
    ['GET', '/api/sessions/:id/export', 'One session: beliefs verbatim, inferences labelled, the sealed first read, what was shown with the configuration used, and the decisions.'],
    ['GET', '/api/opportunities?q=', 'Search every open opportunity by title, organisation, applicant or summary; <code>researched=claude</code> keeps those researched with Claude.'],
    ['GET', '/api/sessions/:id/opportunities/:opportunityId', 'One opportunity ranked against a funder\'s mandate: diligence, fit, research and what would change the view.'],
  ];
  return eps.map(([m, p, d]) => `<div class="endpoint"><span class="m">${m}</span><span class="p">${esc(o + p)}</span><span class="d">${d}</span></div>`).join('');
}

async function tryMatch() {
  const text = $('#try-text').value.trim();
  if (!text) { $('#try-status').textContent = 'Type a statement first.'; return; }
  $('#try-status').textContent = 'Sending…';
  const t0 = performance.now();
  try {
    const r = await api('/api/v1/match', { method: 'POST', body: { statements: [text] } });
    $('#try-status').textContent = `Answered in ${Math.round(performance.now() - t0)} ms (${esc(r.matches[0]?.method || 'keywords')}).`;
    const hits = r.matches.filter((m) => m.score > 0);
    $('#try-out').innerHTML = hits.length ? `<div class="table-wrap" style="margin-top:10px"><table class="ledger stack"><thead><tr><th>Threat model</th><th class="r">Match</th><th>Phrases it rests on</th></tr></thead><tbody>${hits.map((m) => `<tr><td data-l="Threat model"><b>${esc(m.name)}</b></td><td data-l="Match" class="r num">${Math.round(m.score * 100)}%</td><td data-l="Phrases">${m.evidence.flatMap((e) => e.phrases).map((ph) => `<span class="quote">“${esc(ph)}”</span>`).join(', ') || '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-line" style="margin-top:8px">No threat model in the library matched those words.</p>';
  } catch (e) { $('#try-status').textContent = `The request failed: ${e.message}`; }
}

function wire() {
  $('#try-go')?.addEventListener('click', tryMatch);
  const up = async (inputSel, url, key, one, many) => {
    const input = $(inputSel);
    const f = input.files[0];
    if (!f) return;
    $(`${inputSel}-msg`).textContent = 'Uploading…';
    try {
      const content = await f.text();
      const r = await api(url, { method: 'POST', body: { format: /\.json$/i.test(f.name) ? 'json' : 'csv', content } });
      msgs[key] = `Loaded ${plural(r.count, one, many)} from ${f.name}. ${key === 'apps' ? 'They will be assessed in your next pipeline.' : 'They will be matched in your next view of unfilled mandates.'}`;
    } catch (e) { msgs[key] = `Upload failed: ${e.message}`; }
    await refresh();
  };
  const clear = async (url, key) => {
    try { await api(url, { method: 'DELETE' }); msgs[key] = 'Removed from this machine.'; }
    catch (e) { msgs[key] = `Could not remove: ${e.message}`; }
    await refresh();
    $(key === 'apps' ? '#up-apps' : '#up-talent')?.focus(); // the Remove button is now disabled; keep focus nearby
  };
  $('#up-apps')?.addEventListener('change', () => up('#up-apps', '/api/private/applications', 'apps', 'application', 'applications'));
  $('#up-talent')?.addEventListener('change', () => up('#up-talent', '/api/private/talent', 'talent', 'person', 'people'));
  $('#clr-apps')?.addEventListener('click', () => clear('/api/private/applications', 'apps'));
  $('#clr-talent')?.addEventListener('click', () => clear('/api/private/talent', 'talent'));
}

async function refresh() {
  try { await loadStatus(); } catch { /* keep the last status */ }
  if (location.hash.startsWith('#/custody')) paint();
}
