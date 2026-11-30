// Rail panels: they slide over the left of the canvas and never replace the map.
import { $, $$, esc, link, money, when, api, toast } from './util.js';

let A = {};
export function initViews(actions) { A = actions; }

function shell(id, kicker, title, intro, body) {
  return `<div class="rp-bar"><div><div class="sh-k">${esc(kicker)}</div><h2 class="rp-title" id="rp-title" tabindex="-1">${esc(title)}</h2></div>
    <button type="button" class="icon-btn" id="rp-close" aria-label="Close and return to the map" title="Back to the map (Esc)"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8"/></svg></button></div>
    <div class="rp-scroll" data-view="${id}">${intro ? `<p class="rp-intro">${intro}</p>` : ''}${body}</div>`;
}
function mount(html) {
  const el = $('#railpanel');
  el.innerHTML = html;
  el.dataset.open = 'true';
  $('#rp-close').addEventListener('click', () => A.closeRail());
  $('#rp-title').focus({ preventScroll: true });
  return el;
}

// ---------------------------------------------------------------- decision log
export async function openLog(state) {
  mount(shell('log', 'Decision log', 'Every session, what was shown, what was chosen', '', '<p class="empty">Loading…</p>'));
  let sessions = [];
  try { sessions = await api('/api/sessions'); } catch (e) { toast(e.message, 'error'); }
  const cur = state.session;
  const decisions = cur?.decisions || [];
  const shown = cur?.shown?.at(-1);
  const curHtml = cur ? `<section class="rp-sec"><h3>This session</h3>
    <div class="stat-row"><div class="stat"><span class="stat-n">${cur.statements.filter((x) => x.kind !== 'first_read').length}</span><span class="stat-l">statements in your words${cur.first_read ? ', plus your first read' : ''}</span></div>
      <div class="stat"><span class="stat-n">${shown?.items?.length ?? 0}</span><span class="stat-l">options shown</span></div>
      <div class="stat"><span class="stat-n">${decisions.length}</span><span class="stat-l">decisions</span></div>
      <div class="stat"><span class="stat-n">${money(decisions.filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0))}</span><span class="stat-l">recorded as fund</span></div></div>
    ${cur.first_read ? `<p class="lg-fr"><span class="sh-k">First read · sealed ${esc(when(cur.first_read.at))}</span><blockquote class="said">${esc(cur.first_read.text)}</blockquote></p>` : ''}
    ${decisions.length ? `<table class="tbl"><thead><tr><th>When</th><th>Option</th><th>Decision</th><th class="num">Amount</th><th class="num">Tool rank</th><th>Gate</th><th>Your note</th></tr></thead><tbody>${decisions.map((d) => `<tr><td>${esc(when(d.at, { timeStyle: 'short' }))}</td><td><button type="button" class="linkish" data-oid="${esc(d.opportunity_id)}">${esc(d.title)}</button></td><td><span class="badge dec-${esc(d.decision)}">${esc(d.decision)}</span></td><td class="num">${d.amount ? money(d.amount) : '—'}</td><td class="num">${d.tool_rank ?? '—'}</td><td>${d.gate_passed == null ? '—' : d.gate_passed ? '<span class="gate-chip pass">passed</span>' : '<span class="gate-chip fail">failed</span>'}</td><td>${d.note ? `<q>${esc(d.note)}</q>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No decisions yet. Open an option on the map and choose fund, maybe or pass.</p>'}
    <p class="rp-actions"><a class="btn primary" id="export-session" href="/api/sessions/${esc(cur.id)}/export" download="thesismap-${esc(cur.id)}.json">Export this session's log (JSON)</a></p></section>` : '';
  // sessions abandoned at the first question hold nothing; list them as a count, not rows
  const listed = sessions.filter((s) => s.stage !== "goal" || s.id === cur?.id || s.decisions);
  const nHidden = sessions.length - listed.length;
  const hiddenNote = nHidden ? `<p class="sec-note">${nHidden} session${nHidden === 1 ? '' : 's'} closed before the first answer ${nHidden === 1 ? 'is' : 'are'} not listed; ${nHidden === 1 ? 'it is' : 'they are'} still in the exports.</p>` : '';
  const all = `<section class="rp-sec"><h3>All sessions on this machine</h3><!--hidden--><p class="sec-note">Stored locally in <code>data/local/sessions/</code>. Each keeps the stated beliefs, the first read, what was shown and what was chosen.</p>
    <p class="rp-actions"><a class="btn ghost" id="export-all-json" href="/api/log/export?format=json" download="thesismap-log.json">Export all (JSON)</a> <a class="btn ghost" id="export-all-csv" href="/api/log/export?format=csv" download="thesismap-log.csv">Export decisions (CSV)</a></p>
    <table class="tbl"><thead><tr><th>Session</th><th>Started</th><th>Stage</th><th class="num">Decisions</th><th></th></tr></thead><tbody>
    ${listed.map((s) => `<tr${cur?.id === s.id ? ' class="cur"' : ''}><td><code>${esc(s.id)}</code>${s.persona ? ' <span class="badge quiet">demo</span>' : ''}${cur?.id === s.id ? ' <span class="badge verified">open now</span>' : ''}</td><td>${esc(when(s.created_at))}</td><td>${esc(s.stage.replace(/_/g, ' '))}</td><td class="num">${s.decisions}</td><td class="row-act">${cur?.id === s.id ? '' : `<button type="button" class="ghost sm" data-open="${esc(s.id)}">Open on the map</button>`} <a class="sm" href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json">Export</a></td></tr>`).join('')}
    </tbody></table></section>`;
  const el = $('#railpanel .rp-scroll[data-view="log"]');
  if (!el) return; // closed or replaced while loading
  el.innerHTML = curHtml + all.replace('<!--hidden-->', hiddenNote);
  $$('[data-open]', el).forEach((b) => b.addEventListener('click', () => { A.closeRail(); A.resume(b.dataset.open); }));
  $$('[data-oid]', el).forEach((b) => {
    b.addEventListener('click', () => { A.closeRail(); A.openOption(b.dataset.oid); });
    // tie the log back to the map: hovering a decision lights its option and routes beside the panel
    b.closest('tr')?.addEventListener('pointerenter', () => A.hover(`o:${b.dataset.oid}`));
    b.closest('tr')?.addEventListener('pointerleave', () => A.hover(null));
    b.addEventListener('focus', () => A.hover(`o:${b.dataset.oid}`));
    b.addEventListener('blur', () => A.hover(null));
  });
}

// ---------------------------------------------------------------- data and connections
export async function openData(state) {
  await A.refreshStatus();
  const s = state.status;
  const origin = location.origin;
  const setup = (t) => (t ? `<details class="setup"><summary>Set-up</summary>${esc(t)}</details>` : '');
  const conn = (name, on, line, note, priv = false) => `<div class="conn${priv ? ' priv' : ''}"><div class="conn-h"><span class="dot ${on ? 'on' : 'off'}" aria-hidden="true"></span><b>${esc(name)}</b>${priv ? '<span class="badge priv">your data · local</span>' : ''}</div><p>${line}</p>${note ? `<p class="muted sm">${note}</p>` : ''}</div>`;
  const html = shell('data', 'Your data & connections', 'Where the map draws from, and where it can connect',
    'ThesisMap is a layer that other grantmaking software can call, not a replacement for it. Public sources are connected through their official APIs; anything private stays on this machine.',
    `<section class="rp-sec"><h3>Connections</h3><div class="conns">
      ${conn('Manifund', true, `Connected · public API · ${s.data.sources?.manifund?.count ?? 0} open AI safety proposals`, link('https://manifund.org/docs', 'API docs'))}
      ${conn('grantmaking.ai', true, `Connected · public API · ${s.data.sources?.grantmaking_ai?.count ?? 0} open funding asks, with public grant records`, link('https://app.grantmaking.ai/resources/api', 'API docs'))}
      ${conn('Claude assist', s.llm.enabled, s.llm.enabled ? 'On: reads free text and runs research agents' : 'Off: every step uses the deterministic matcher and rules', setup(s.llm.reason || s.llm.model || ''))}
      ${conn('Reliability API', s.reliability.configured, s.reliability.configured ? 'Connected' : 'Not connected yet', setup(s.reliability.note))}
      ${conn('Your application stack', s.private.applications > 0, `${s.private.applications} applications loaded · evaluated with the same gate and fit · shown on the map with the “your data · local” badge`, 'Upload below, or push from your own system via <code>POST /api/v1/rank</code>.', true)}
      ${s.private.applications ? `<div class="conn priv"><p>Your uploads are ranked with the same gate and fit as public listings.</p><button type="button" class="ghost sm" id="show-private">Show them on the map</button></div>` : ''}
      ${conn('Your talent pool', s.private.talent > 0, `${s.private.talent} people loaded · matched to gaps on this machine only`, '', true)}
      ${conn("Other funders' stacks", false, 'Not built yet. The network idea: each funder connects their own stack through the same endpoints, so more options surface for everyone.', '')}
      </div><p class="sec-note">Data fetched ${esc(when(s.data.generated_at))} · ${s.data.count} open opportunities after merging duplicates.</p></section>
    <section class="rp-sec"><h3>Upload your own applications <span class="badge priv">private · local</span></h3>
      <p>CSV or JSON. Columns: <code>title, applicant, organisation, website, summary, amount_min, amount_ideal, track_record, prior_funding, prior_funding_verified, tags</code>. Everything is treated as claimed by the applicant except columns ending in <code>_verified</code>, which you vouch for. Stored in <code>data/local/private/</code>, never committed or sent anywhere.</p>
      <div class="up"><label class="btn ghost" for="up-apps">Choose a file</label><input type="file" id="up-apps" accept=".csv,.json" class="sr"><button type="button" class="ghost sm" id="clr-apps">Remove all</button><a href="/sample-applications.csv" download class="sm">Example CSV (made-up rows)</a></div>
      <p class="sec-note" id="up-apps-msg" role="status"></p></section>
    <section class="rp-sec"><h3>Upload your talent list <span class="badge priv">private · local</span></h3>
      <p>CSV or JSON with <code>name, role, skills, notes</code>. Used only to match people to gaps on this machine.</p>
      <div class="up"><label class="btn ghost" for="up-talent">Choose a file</label><input type="file" id="up-talent" accept=".csv,.json" class="sr"><button type="button" class="ghost sm" id="clr-talent">Remove all</button><a href="/sample-talent.csv" download class="sm">Example CSV (made-up rows)</a></div>
      <p class="sec-note" id="up-talent-msg" role="status"></p></section>
    <section class="rp-sec"><h3>Integration endpoints</h3><p class="sec-note">For other grantmaking tools. All JSON; see <code>docs/integration.md</code>.</p>
      <dl class="endpoints">
        <div><dt><span class="verb">GET</span> <code>${esc(origin)}/api/v1/templates</code></dt><dd>The threat-model library and intervention taxonomy.</dd></div>
        <div><dt><span class="verb">POST</span> <code>${esc(origin)}/api/v1/match</code></dt><dd><code>{"statements": ["how the funder thinks AI goes wrong", …]}</code></dd></div>
        <div><dt><span class="verb">POST</span> <code>${esc(origin)}/api/v1/rank</code></dt><dd><code>{"funder": {…}, "opportunities": [your records], "include_public": true}</code></dd></div>
        <div><dt><span class="verb">GET</span> <code>${esc(origin)}/api/log/export?format=csv</code></dt><dd>The decision log.</dd></div>
      </dl></section>`);
  const el = mount(html);
  const up = async (sel, url, msg) => {
    const f = $(sel, el).files[0];
    if (!f) return;
    try {
      const r = await api(url, { method: 'POST', body: { format: f.name.endsWith('.json') ? 'json' : 'csv', content: await f.text() } });
      $(msg, el).textContent = `Loaded ${r.count} rows. They will be evaluated the next time the map is ranked.`;
      await A.refreshStatus();
      A.privateChanged();
    } catch (e) { $(msg, el).textContent = e.message; }
  };
  $('#show-private', el)?.addEventListener('click', () => { A.closeRail(); A.showPrivate(); });
  $('#up-apps', el).addEventListener('change', () => up('#up-apps', '/api/private/applications', '#up-apps-msg'));
  $('#up-talent', el).addEventListener('change', () => up('#up-talent', '/api/private/talent', '#up-talent-msg'));
  $('#clr-apps', el).addEventListener('click', async () => { await api('/api/private/applications', { method: 'DELETE' }); $('#up-apps-msg', el).textContent = 'Removed.'; await A.refreshStatus(); A.privateChanged(); });
  $('#clr-talent', el).addEventListener('click', async () => { await api('/api/private/talent', { method: 'DELETE' }); $('#up-talent-msg', el).textContent = 'Removed.'; await A.refreshStatus(); A.privateChanged(); });
}

// ---------------------------------------------------------------- evaluation
// Tie the back-test to this funder's map: which shortlisted options pass only on the small-ask waiver.
function mapTie(state) {
  const V = state?.view;
  if (!V) return '';
  const waived = V.shortlist.filter((x) => x.gate.passed && x.gate.little_public_record && !(x.gate.verified_signals || []).length);
  return `<section class="rp-sec tie"><h3>On your map</h3>
    <p>${waived.length ? `<b>${waived.length} of your ${V.shortlist.length} shortlisted options</b> ${waived.length === 1 ? 'passes' : 'pass'} the gate only because their minimum ask is small, with no verified record. The back-test below is the evidence for that rule; read the “Minimum ask &lt;10k” row.` : `None of your ${V.shortlist.length} shortlisted options relies on the small-ask waiver: each has a verified record or a check that counts.`}</p>
    ${waived.length ? `<button type="button" class="ghost sm" id="tie-show" data-ids="${esc(JSON.stringify(waived.map((x) => x.id)))}">Show them on the map</button>` : ''}</section>`;
}
function rate(g) { return g ? `${g.rate != null ? `${Math.round(g.rate * 100)}%` : '—'} <span class="muted">(${g.delivered ?? 0} of ${g.n ?? 0}${g.ci ? `; 95% CI ${Math.round(g.ci[0] * 100)}–${Math.round(g.ci[1] * 100)}%` : ''})</span>` : '—'; }
function bar(g, base) {
  if (!g || g.rate == null) return '';
  const ci = g.ci ? `<span class="ci" style="left:${g.ci[0] * 100}%;width:${(g.ci[1] - g.ci[0]) * 100}%"></span>` : '';
  return `<span class="rbar" role="img" aria-label="${Math.round(g.rate * 100)}%">${ci}<span class="rv" style="left:${g.rate * 100}%"></span>${base != null ? `<span class="rb" style="left:${base * 100}%" title="Base rate"></span>` : ''}</span>`;
}
export async function openEval(state) {
  mount(shell('eval', 'Evaluation', 'How far to trust the gate and the ranking', '', '<p class="empty">Loading…</p>'));
  let e;
  try { e = await api('/api/eval'); } catch (err) { const t = $('#railpanel .rp-scroll[data-view="eval"]'); if (t) t.innerHTML = `<p class="empty">${esc(err.message)}</p>`; return; }
  const target = $('#railpanel .rp-scroll[data-view="eval"]');
  if (!target) return;
  const b = e.backtest, o = e.overrides, a = e.ablation;
  const base = b?.counts?.delivered != null ? b.counts.delivered / Math.max(1, b.counts.delivered + b.counts.no_report) : null;
  const row = (label, g) => `<tr><td>${esc(label)}</td><td class="num">${rate(g)}</td><td class="barcell">${bar(g, base)}</td></tr>`;
  target.innerHTML = `
  ${mapTie(state)}
  <section class="rp-sec"><h3>Back-test of the quality gate</h3>
    ${b ? `<p>Would the gate have picked the grants that went on to deliver? Historical Manifund AI safety grants, with the gate run on the signals available when each project started.</p>
    <details class="rule"><summary>How delivery is measured</summary><p>${esc(b.label_rule)}</p></details>
    ${base != null ? `<p class="lead-stat"><span class="stat-n">${Math.round(base * 100)}%</span> of funded grants with a known outcome delivered a report (${b.counts.delivered} of ${b.counts.delivered + b.counts.no_report}). Read the rates below against this base rate, marked as a line on each bar.</p>` : ''}
    <table class="tbl"><thead><tr><th>Group</th><th class="num">Delivered a report</th><th class="barcell">Rate with 95% interval</th></tr></thead><tbody>
      ${row('Gate passes (signals as of the project start)', b.by_gate?.pass)}${row('Gate fails', b.by_gate?.fail)}${row('Any verified prior signal', b.by_prior_signal?.yes)}${row('No verified prior signal', b.by_prior_signal?.no)}
      ${Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => row(`Minimum ask ${k}`, v)).join('')}
    </tbody></table>
    <p class="sec-note">${b.counts.funded_ai_safety_grants ?? '—'} funded AI safety grants: ${b.counts.delivered} delivered, ${b.counts.no_report} no report, ${b.counts.in_progress} in progress. Excluded: ${b.counts.not_funded_excluded ?? 0} not funded, ${b.counts.funded_non_grant_excluded ?? 0} prizes and impact certificates. Run ${esc(when(b.generated_at))}.</p>
    <details><summary>Limitations</summary><ul class="claims">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '<p class="empty">Not run yet: <code>node scripts/backtest.js</code>.</p>'}
  </section>
  <section class="rp-sec"><h3>Where funders override the tool</h3>
    ${o.decisions < 5 ? `<p>Not enough decisions yet to say where funders override the tool: ${o.decisions} recorded across real sessions (demo runs excluded). This fills in as funders fund, park and pass on options; it compares their choices with the tool's rank and gate.</p>` : `<div class="stat-row"><div class="stat"><span class="stat-n">${o.sessions}</span><span class="stat-l">real sessions (demo excluded)</span></div><div class="stat"><span class="stat-n">${o.decisions}</span><span class="stat-l">decisions: ${o.fund} fund, ${o.maybe} maybe, ${o.pass} pass</span></div><div class="stat"><span class="stat-n">${o.fund_gate_failed}</span><span class="stat-l">funded despite failing the gate</span></div><div class="stat"><span class="stat-n">${o.fund_in_top5}</span><span class="stat-l">funded from the tool's top 5</span></div></div>
    <p>Funded from outside the shortlist: ${o.fund_outside_shortlist}. Passed on a top-3 option: ${o.pass_in_top3}. Mean tool rank of funded ${o.mean_rank_funded ?? '—'}, of passed ${o.mean_rank_passed ?? '—'}.</p>
    ${o.caveat ? `<p class="sec-note">${esc(o.caveat)}</p>` : ''}
    ${o.notes.length ? `<ul class="claims">${o.notes.map((n) => `<li>${esc(n.decision)} on “${esc(n.title)}” (rank ${n.rank ?? '—'}): <q>${esc(n.note)}</q></li>`).join('')}</ul>` : ''}`}
  </section>
  <section class="rp-sec"><h3>Blind comparison with experienced grantmakers</h3>
    <p>Download options without any tool score, have a grantmaker rate them (would fund; can use the money well), then upload the sheet to see agreement with the gate and the fit ranking. The key stays on this machine.</p>
    <div class="up"><a class="btn ghost" href="/api/eval/blind-set?n=20" download="thesismap-blind-set.csv">Download a blind set of 20</a><label class="btn ghost" for="up-ratings">Upload ratings</label><input type="file" id="up-ratings" accept=".csv" class="sr"><span id="ratings-msg" class="sec-note" role="status"></span></div>
    ${e.blind_ratings.length ? `<ul class="claims">${e.blind_ratings.map((r) => `<li>${esc(r.rater)}, ${r.n} items: rank agreement with fit ${r.spearman_fit_vs_would_fund ?? '—'}; gate agreement ${r.gate_agreement != null ? `${Math.round(r.gate_agreement * 100)}%` : '—'}</li>`).join('')}</ul>` : '<p class="empty">No ratings yet.</p>'}
  </section>
  <section class="rp-sec"><h3>Against a plain chat model</h3>
    ${a ? `<p>${esc(a.note)}</p><ul class="claims">${a.results.map((r) => `<li>${esc(r.persona ? 'Demo persona' : r.session)}: <b>${r.matched_open_listing} of ${r.suggestions}</b> chat suggestions match an open listing; ${r.matched_and_pass_gate} of those pass the gate; ${r.overlap_with_shortlist} overlap with ThesisMap's shortlist (which has ${r.thesismap_shortlist_pass_gate} gate-passing options, each with sourced claims).</li>`).join('')}</ul>` : '<p class="empty">Not run: needs a Claude key (<code>THESISMAP_ANTHROPIC_API_KEY</code>), then <code>node scripts/ablation.js</code>.</p>'}
  </section>`;
  $('#tie-show')?.addEventListener('click', (ev) => { A.closeRail(); A.filterOptions(JSON.parse(ev.currentTarget.dataset.ids), 'the options that pass the gate only because their ask is small'); });
  $('#up-ratings')?.addEventListener('change', async () => {
    const f = $('#up-ratings').files[0]; if (!f) return;
    try {
      const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater: f.name } });
      $('#ratings-msg').textContent = r.error || `Imported ${r.n} ratings.`;
      setTimeout(openEval, 900);
    } catch (err) { $('#ratings-msg').textContent = err.message; }
  });
}
