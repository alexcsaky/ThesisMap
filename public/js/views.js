// Rail panels: they slide over the left of the canvas and never replace the map.
// Show, not tell: numbers and marks on the page, explanations one hover (title) or tap (<details>) away.
import { $, $$, esc, link, money, when, api, toast } from './util.js';

let A = {};
export function initViews(actions) { A = actions; }

function shell(id, kicker, title, intro, body) {
  return `<div class="rp-bar"><div>${kicker ? `<div class="sh-k">${esc(kicker)}</div>` : ''}<h2 class="rp-title" id="rp-title" tabindex="-1">${esc(title)}</h2></div>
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
const LOADING = '<p class="empty loading" role="status"><span class="spin" aria-hidden="true"></span>Loading</p>';
const LOCK = '<svg class="lock" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const DL = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
// today: the time only; otherwise day and month
const short = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? when(iso, { hour: '2-digit', minute: '2-digit' }) : when(iso, { day: 'numeric', month: 'short' });
};

// ---------------------------------------------------------------- decision log
export async function openLog(state) {
  mount(shell('log', '', 'Decision log', '', LOADING));
  let sessions = [];
  try { sessions = await api('/api/sessions'); } catch (e) { toast(e.message, 'error'); }
  const cur = state.session;
  const decisions = cur?.decisions || [];
  const shown = cur?.shown?.at(-1);
  const stat = (n, l, t) => `<div class="stat"${t ? ` title="${esc(t)}"` : ''}><span class="stat-n">${n}</span><span class="stat-l">${l}</span></div>`;
  const curHtml = cur ? `<section class="rp-sec"><h3>This session</h3>
    <div class="stat-row">${stat(cur.statements.filter((x) => x.kind !== 'first_read').length, 'your words', `Statements in your words${cur.first_read ? ', plus your first read' : ''}`)}${stat(shown?.items?.length ?? 0, 'shown', 'Options shown')}${stat(decisions.length, 'decisions')}${stat(money(decisions.filter((d) => d.decision === 'fund').reduce((a, d) => a + (d.amount || 0), 0)), 'to fund', 'Recorded as fund')}</div>
    ${cur.first_read ? `<div class="lg-fr"><span class="sh-k" title="Sealed before any recommendation was shown; it cannot be edited">${LOCK} First read · ${esc(when(cur.first_read.at))}</span><blockquote class="said">${esc(cur.first_read.text)}</blockquote></div>` : ''}
    ${decisions.length ? `<table class="tbl"><thead><tr><th>When</th><th>Option</th><th>Decision</th><th class="num">Amount</th><th class="num" title="Tool rank">Rank</th><th>Gate</th><th>Note</th></tr></thead><tbody>${decisions.map((d) => `<tr><td>${esc(when(d.at, { timeStyle: 'short' }))}</td><td><button type="button" class="linkish" data-oid="${esc(d.opportunity_id)}" data-content>${esc(d.title)}</button></td><td><span class="badge dec-${esc(d.decision)}">${esc(d.decision)}</span></td><td class="num">${d.amount ? money(d.amount) : '—'}</td><td class="num">${d.tool_rank ?? '—'}</td><td>${d.gate_passed == null ? '—' : `<span class="gate-chip ${d.gate_passed ? 'pass' : 'fail'}" title="${d.gate_passed ? 'Passed the gate' : 'Failed the gate'}"><span class="sr">${d.gate_passed ? 'passed' : 'failed'}</span></span>`}</td><td>${d.note ? `<q>${esc(d.note)}</q>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No decisions yet: open an option on the map.</p>'}
    <p class="rp-actions"><a class="btn primary" id="export-session" href="/api/sessions/${esc(cur.id)}/export" download="thesismap-${esc(cur.id)}.json" title="This session's log as JSON">${DL} Export session</a></p></section>` : '';
  // sessions abandoned at the first question hold nothing; list them as a count, not rows. Demo runs fold away.
  const listed = sessions.filter((s) => s.stage !== 'goal' || s.id === cur?.id || s.decisions);
  const nHidden = sessions.length - listed.length;
  const real = listed.filter((s) => !s.persona || s.id === cur?.id);
  const demo = listed.filter((s) => s.persona && s.id !== cur?.id);
  const tr = (s) => `<tr${cur?.id === s.id ? ' class="cur"' : ''}><td><code>${esc(s.id)}</code>${s.persona && cur?.id === s.id ? ' <span class="badge quiet">demo</span>' : ''}${cur?.id === s.id ? ' <span class="badge verified">open</span>' : ''}</td><td title="${esc(when(s.created_at))}">${esc(short(s.created_at))}</td><td>${esc(s.stage.replace(/_/g, ' '))}</td><td class="num">${s.decisions}</td><td class="row-act">${cur?.id === s.id ? '' : `<button type="button" class="ghost sm" data-open="${esc(s.id)}" title="Open on the map">Open</button>`} <a class="icon-link" href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json" title="Export this session (JSON)" aria-label="Export ${esc(s.id)}">${DL}</a></td></tr>`;
  const table = (rows) => `<table class="tbl"><thead><tr><th>Session</th><th>Started</th><th>Stage</th><th class="num" title="Decisions">#</th><th></th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table>`;
  const all = `<section class="rp-sec"><h3>All sessions <span class="badge priv" title="Stored locally in data/local/sessions/: stated beliefs, first read, what was shown and what was chosen">local</span>${nHidden ? ` <span class="muted sm" title="${esc(`${nHidden} session${nHidden === 1 ? '' : 's'} closed before the first answer; still in the exports`)}">+${nHidden} empty</span>` : ''}</h3>
    <p class="rp-actions"><a class="btn ghost sm" id="export-all-json" href="/api/log/export?format=json" download="thesismap-log.json" title="Every session (JSON)">${DL} All (JSON)</a> <a class="btn ghost sm" id="export-all-csv" href="/api/log/export?format=csv" download="thesismap-log.csv" title="All decisions (CSV)">${DL} Decisions (CSV)</a></p>
    ${table(real)}
    ${demo.length ? `<details class="more"><summary>Demo runs (${demo.length})</summary>${table(demo)}</details>` : ''}</section>`;
  const el = $('#railpanel .rp-scroll[data-view="log"]');
  if (!el) return; // closed or replaced while loading
  el.innerHTML = curHtml + all;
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
  const conn = (name, on, line, note, priv = false, tip = '') => `<div class="conn${priv ? ' priv' : ''}"${tip ? ` title="${esc(tip)}"` : ''}><div class="conn-h"><span class="dot ${on ? 'on' : 'off'}" aria-hidden="true"></span><b>${esc(name)}</b>${priv ? '<span class="badge priv">your data · local</span>' : ''}</div><p>${line}</p>${note ? `<p class="muted sm">${note}</p>` : ''}</div>`;
  const ep = (verb, path, what, body = '') => `<div title="${esc(`${origin}${path}${body ? ` · body ${body}` : ''}`)}"><dt><span class="verb">${verb}</span> <code>${esc(path)}</code></dt><dd>${esc(what)}</dd></div>`;
  const fmt = (cols, note) => `<details class="setup"><summary>Format</summary>CSV or JSON: <code>${esc(cols)}</code>. ${esc(note)}</details>`;
  const html = shell('data', '', 'Data & connections', '',
    `<section class="rp-sec"><h3>Sources <span class="muted sm" title="${esc(`Data fetched ${when(s.data.generated_at)}; ${s.data.count} open opportunities after merging duplicates`)}">${s.data.count} open · ${esc(when(s.data.generated_at, { day: 'numeric', month: 'short' }))}</span></h3><div class="conns">
      ${conn('Manifund', true, `<b>${s.data.sources?.manifund?.count ?? 0}</b> open · ${link('https://manifund.org/docs', 'public API', 'src')}`, '', false, 'Connected through the public API: open AI safety proposals')}
      ${conn('grantmaking.ai', true, `<b>${s.data.sources?.grantmaking_ai?.count ?? 0}</b> open · ${link('https://app.grantmaking.ai/resources/api', 'public API', 'src')}`, '', false, 'Connected through the public API: open funding asks, with public grant records')}
      ${conn('Claude assist', s.llm.enabled, s.llm.enabled ? 'On' : 'Off · rules only', setup(s.llm.reason || s.llm.model || ''), false, s.llm.enabled ? 'Reads free text and runs research agents' : 'Every step uses the deterministic matcher and rules')}
      ${conn('Reliability API', s.reliability.configured, s.reliability.configured ? 'Connected' : 'Off', setup(s.reliability.note))}
      ${conn('Your applications', s.private.applications > 0, `<b>${s.private.applications}</b> loaded${s.private.applications ? ' <button type="button" class="linkish" id="show-private">Show on map</button>' : ''}`, '<code>POST /api/v1/rank</code>', true, 'Evaluated with the same gate and fit as public listings; shown on the map with the “your data · local” badge. Upload below, or push from your own system.')}
      ${conn('Your talent pool', s.private.talent > 0, `<b>${s.private.talent}</b> loaded`, '', true, 'Matched to gaps on this machine only')}
      ${conn("Other funders' stacks", false, 'Planned', '', false, 'The network idea: each funder connects their own stack through the same endpoints, so more options surface for everyone.')}
      </div></section>
    <section class="rp-sec"><h3>Upload applications <span class="badge priv" title="Stored in data/local/private/; never committed or sent anywhere">private · local</span></h3>
      <div class="up"><label class="btn ghost" for="up-apps">Choose file</label><input type="file" id="up-apps" accept=".csv,.json" class="sr"><button type="button" class="ghost sm" id="clr-apps">Remove all</button><a href="/sample-applications.csv" download class="sm" title="Made-up rows">Example CSV</a></div>
      ${fmt('title, applicant, organisation, website, summary, amount_min, amount_ideal, track_record, prior_funding, prior_funding_verified, tags', 'Everything counts as claimed by the applicant except columns ending in _verified, which you vouch for.')}
      <p class="sec-note" id="up-apps-msg" role="status"></p></section>
    <section class="rp-sec"><h3>Upload talent <span class="badge priv" title="Used only to match people to gaps on this machine">private · local</span></h3>
      <div class="up"><label class="btn ghost" for="up-talent">Choose file</label><input type="file" id="up-talent" accept=".csv,.json" class="sr"><button type="button" class="ghost sm" id="clr-talent">Remove all</button><a href="/sample-talent.csv" download class="sm" title="Made-up rows">Example CSV</a></div>
      ${fmt('name, role, skills, notes', 'Used only to match people to gaps on this machine.')}
      <p class="sec-note" id="up-talent-msg" role="status"></p></section>
    <section class="rp-sec"><h3 title="All JSON; see docs/integration.md">API for other grantmaking software</h3>
      <dl class="endpoints">
        ${ep('GET', '/api/v1/templates', 'Threat models and taxonomy')}
        ${ep('POST', '/api/v1/match', 'Beliefs to threat models', '{"statements": ["how the funder thinks AI goes wrong", …]}')}
        ${ep('POST', '/api/v1/rank', 'Gate and fit for your records', '{"funder": {…}, "opportunities": [your records], "include_public": true}')}
        ${ep('GET', '/api/log/export?format=csv', 'Decision log')}
      </dl></section>`);
  const el = mount(html);
  const up = async (sel, url, msg) => {
    const f = $(sel, el).files[0];
    if (!f) return;
    try {
      const r = await api(url, { method: 'POST', body: { format: f.name.endsWith('.json') ? 'json' : 'csv', content: await f.text() } });
      $(msg, el).textContent = `✓ ${r.count} rows`;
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
    <p class="lead-stat" title="${esc(waived.length ? 'Shortlisted options that pass the gate only because their minimum ask is small, with no verified record. The back-test below is the evidence for that rule: see the “Minimum ask <10k” row.' : 'Each shortlisted option has a verified record or a check that counts.')}"><span class="stat-n">${waived.length}/${V.shortlist.length}</span> <span><span class="badge partly basis w">waived</span> pass on a small ask alone</span></p>
    ${waived.length ? `<button type="button" class="ghost sm" id="tie-show" data-ids="${esc(JSON.stringify(waived.map((x) => x.id)))}">Show on map</button>` : ''}</section>`;
}
function rate(g) { return g ? `${g.rate != null ? `${Math.round(g.rate * 100)}%` : '—'} <span class="muted"${g.ci ? ` title="${esc(`95% CI ${Math.round(g.ci[0] * 100)}–${Math.round(g.ci[1] * 100)}%`)}"` : ''}>${g.delivered ?? 0}/${g.n ?? 0}</span>` : '—'; }
function bar(g, base) {
  if (!g || g.rate == null) return '';
  const ci = g.ci ? `<span class="ci" style="left:${g.ci[0] * 100}%;width:${(g.ci[1] - g.ci[0]) * 100}%"></span>` : '';
  return `<span class="rbar" role="img" aria-label="${Math.round(g.rate * 100)}%${g.ci ? `, 95% interval ${Math.round(g.ci[0] * 100)} to ${Math.round(g.ci[1] * 100)}%` : ''}">${ci}<span class="rv" style="left:${g.rate * 100}%"></span>${base != null ? `<span class="rb" style="left:${base * 100}%" title="Base rate"></span>` : ''}</span>`;
}
const GROUP = { pass: ['Gate passes', 'Gate run on the signals as of the project start'], fail: ['Gate fails', ''], yes: ['Verified prior', 'Any verified prior signal'], no: ['No verified prior', 'No verified prior signal'] };
export async function openEval(state) {
  mount(shell('eval', '', 'Evaluation', '', LOADING));
  let e;
  try { e = await api('/api/eval'); } catch (err) { const t = $('#railpanel .rp-scroll[data-view="eval"]'); if (t) t.innerHTML = `<p class="empty">${esc(err.message)} · close and reopen to retry</p>`; return; }
  const target = $('#railpanel .rp-scroll[data-view="eval"]');
  if (!target) return;
  const b = e.backtest, o = e.overrides, a = e.ablation;
  const base = b?.counts?.delivered != null ? b.counts.delivered / Math.max(1, b.counts.delivered + b.counts.no_report) : null;
  const row = (label, g, tip = '') => `<tr${tip ? ` title="${esc(tip)}"` : ''}><td>${esc(label)}</td><td class="num">${rate(g)}</td><td class="barcell">${bar(g, base)}</td></tr>`;
  const st = (n, l, t) => `<div class="stat"${t ? ` title="${esc(t)}"` : ''}><span class="stat-n">${n}</span><span class="stat-l">${esc(l)}</span></div>`;
  target.innerHTML = `
  ${mapTie(state)}
  <section class="rp-sec"><h3 title="Would the gate have picked the grants that went on to deliver? Historical Manifund AI safety grants, with the gate run on the signals available when each project started.">Gate back-test</h3>
    ${b ? `${base != null ? `<p class="lead-stat" title="Funded grants with a known outcome that delivered a report. The dashed line on each bar marks it."><span class="stat-n">${Math.round(base * 100)}%</span><span>base rate · ${b.counts.delivered}/${b.counts.delivered + b.counts.no_report} delivered</span></p>` : ''}
    <table class="tbl"><thead><tr><th>Group</th><th class="num" title="Delivered a report">Delivered</th><th class="barcell" title="Rate with 95% interval; dashed line is the base rate">95% interval</th></tr></thead><tbody>
      ${row(GROUP.pass[0], b.by_gate?.pass, GROUP.pass[1])}${row(GROUP.fail[0], b.by_gate?.fail)}${row(GROUP.yes[0], b.by_prior_signal?.yes, GROUP.yes[1])}${row(GROUP.no[0], b.by_prior_signal?.no, GROUP.no[1])}
      ${Object.entries(b.by_ask || {}).filter(([, v]) => v?.n).map(([k, v]) => row(`Ask ${k}`, v, `Minimum ask ${k}`)).join('')}
    </tbody></table>
    <details class="more"><summary>Method and limits</summary><p class="sec-note">${esc(b.label_rule)}</p><p class="sec-note">${b.counts.funded_ai_safety_grants ?? '—'} funded AI safety grants: ${b.counts.delivered} delivered, ${b.counts.no_report} no report, ${b.counts.in_progress} in progress. Excluded: ${b.counts.not_funded_excluded ?? 0} not funded, ${b.counts.funded_non_grant_excluded ?? 0} prizes and impact certificates. Run ${esc(when(b.generated_at))}.</p><ul class="claims">${(b.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '<p class="empty">Not run: <code>node scripts/backtest.js</code></p>'}
  </section>
  <section class="rp-sec"><h3 title="Compares funders' choices with the tool's rank and gate, across real sessions (demo runs excluded)">Funder overrides</h3>
    ${o.decisions < 5 ? `<p class="empty">${o.decisions}/5 real decisions so far</p>` : `<div class="stat-row">${st(o.sessions, 'sessions', 'Real sessions (demo excluded)')}${st(o.decisions, 'decisions', `${o.fund} fund, ${o.maybe} maybe, ${o.pass} pass`)}${st(o.fund_gate_failed, 'funded, gate failed', 'Funded despite failing the gate')}${st(o.fund_in_top5, 'funded from top 5', "Funded from the tool's top 5")}${st(o.fund_outside_shortlist, 'funded outside', 'Funded from outside the shortlist')}${st(o.pass_in_top3, 'passed a top 3', 'Passed on a top-3 option')}</div>
    <p class="sec-note">Mean rank: funded ${o.mean_rank_funded ?? '—'} · passed ${o.mean_rank_passed ?? '—'}</p>
    ${o.caveat ? `<details class="more"><summary>Caveat</summary><p class="sec-note">${esc(o.caveat)}</p></details>` : ''}
    ${o.notes.length ? `<ul class="claims">${o.notes.map((n) => `<li>${esc(n.decision)} on “${esc(n.title)}” (rank ${n.rank ?? '—'}): <q>${esc(n.note)}</q></li>`).join('')}</ul>` : ''}`}
  </section>
  <section class="rp-sec"><h3 title="Download options without any tool score, have a grantmaker rate them (would fund; can use the money well), then upload the sheet to see agreement with the gate and the fit ranking. The key stays on this machine.">Blind check with grantmakers</h3>
    <div class="up"><a class="btn ghost" href="/api/eval/blind-set?n=20" download="thesismap-blind-set.csv" title="20 options, no tool scores">${DL} Blind set (20)</a><label class="btn ghost" for="up-ratings">Upload ratings</label><input type="file" id="up-ratings" accept=".csv" class="sr"><span id="ratings-msg" class="sec-note" role="status"></span></div>
    ${e.blind_ratings.length ? `<ul class="claims">${e.blind_ratings.map((r) => `<li>${esc(r.rater)}, ${r.n} items: rank agreement with fit ${r.spearman_fit_vs_would_fund ?? '—'}; gate agreement ${r.gate_agreement != null ? `${Math.round(r.gate_agreement * 100)}%` : '—'}</li>`).join('')}</ul>` : ''}
  </section>
  <section class="rp-sec"><h3>Against a plain chat model</h3>
    ${a ? `<ul class="claims">${a.results.map((r) => `<li>${esc(r.persona ? 'Demo persona' : r.session)}: <b>${r.matched_open_listing} of ${r.suggestions}</b> chat suggestions match an open listing; ${r.matched_and_pass_gate} of those pass the gate; ${r.overlap_with_shortlist} overlap with ThesisMap's shortlist (which has ${r.thesismap_shortlist_pass_gate} gate-passing options, each with sourced claims).</li>`).join('')}</ul><details class="more"><summary>Method</summary><p class="sec-note">${esc(a.note)}</p></details>` : '<p class="empty">Needs a Claude key (<code>THESISMAP_ANTHROPIC_API_KEY</code>), then <code>node scripts/ablation.js</code></p>'}
  </section>`;
  $('#tie-show')?.addEventListener('click', (ev) => { A.closeRail(); A.filterOptions(JSON.parse(ev.currentTarget.dataset.ids), 'Passing on a small ask alone'); });
  $('#up-ratings')?.addEventListener('change', async () => {
    const f = $('#up-ratings').files[0]; if (!f) return;
    try {
      const r = await api('/api/eval/ratings', { method: 'POST', body: { content: await f.text(), rater: f.name } });
      $('#ratings-msg').textContent = r.error || `✓ ${r.n} ratings`;
      setTimeout(() => openEval(state), 900);
    } catch (err) { $('#ratings-msg').textContent = err.message; }
  });
}
