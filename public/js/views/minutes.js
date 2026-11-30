// 07 Minutes: every decision with its time, the funder's reason (verbatim) and the state of the evidence
// when it was taken; the session's audit trail; all sessions on this machine; exports.
// Research is never called "verified": tool research keeps its own verdict labels.
import { $, $$, esc, moneyFull, dateTime, dateOnly, timeOnly, plural, api, toast, skeleton, VERDICT_LABEL , decisionName } from '../util.js';
import { state, resumeSession, templateName } from '../state.js';
import { stopDemo } from '../demo.js';

let el = null;
let token = 0;
let showAll = false;
let showDemos = false; // demo-funder replays are hidden unless asked for (the open one is always shown)
let showDrafts = false; // sessions abandoned before the first read are hidden unless asked for

const STAGE = {
  goal: 'Interview · objectives', worry: 'Interview · beliefs', worry_more: 'Interview · beliefs', confirm: 'Interview · threat models',
  crux: 'Interview · challenges', past: 'Interview · lessons', grant_size: 'Interview · ticket size', budget: 'Interview · budget',
  constraints: 'Interview · constraints', summary: 'Interview · review', first_read: 'Pre-commitment', results: 'Signed · pipeline shown',
};
const stageName = (s) => STAGE[s] || s || '—';
const MARK = { fits: 'fits', partly: 'partly fits', no: 'does not fit' };

export function render(root) {
  el = root;
  const my = ++token;
  const s = state.session;
  el.className = 'view';
  el.innerHTML = `
  <div class="page-head"><div>
    <div class="kicker">Section 07 · Record</div>
    <h1>Minutes</h1>
    <p class="lede">Every decision is minuted with the time it was taken, the funder's reason in their own words, and the state of the evidence at that moment, so a later reader can see what was known when the money was committed.</p>
    ${s ? `<div class="meta"><span>Ref. ${esc(s.id)}</span><span>Opened ${esc(dateTime(s.created_at))}</span><span>${esc(stageName(s.stage))}</span>${s.persona ? '<span>Demo funder (fictional): a scripted replay, so the interview times are compressed</span>' : ''}</div>` : ''}
  </div></div>
  ${s ? sessionHtml(s) : '<div class="empty"><h3>No session open</h3><p>Open a mandate from the rail to begin a record.</p></div>'}
  <section class="sec" aria-labelledby="min-all">
    <div class="sec-head"><span class="no">3</span><h2 id="min-all">All sessions on this machine</h2><span class="aside">Stored in <code>data/local/sessions/</code></span></div>
    <div id="min-sessions">${skeleton(4)}</div>
  </section>
  ${exportHtml(s)}`;
  loadSessions(my);
}

// ---------- part 1: the current session ----------
function sessionHtml(s) {
  const decs = s.decisions || [];
  return `
  <section class="sec" aria-labelledby="min-dec">
    <div class="sec-head"><span class="no">1</span><h2 id="min-dec">Decisions of this session</h2><span class="aside">${decs.length ? `${plural(decs.length, 'decision')} minuted · oldest first` : 'None yet'}</span></div>
    ${decs.length ? decisionsTable(decs) : emptyDecisions(s)}
  </section>
  <section class="sec" aria-labelledby="min-trail">
    <div class="sec-head"><span class="no">2</span><h2 id="min-trail">Audit trail</h2><span class="aside">Key events, in order</span></div>
    ${trailHtml(s)}
  </section>`;
}

function emptyDecisions(s) {
  return `<div class="empty"><h3>No decisions minuted yet</h3>
    <p>Decisions are taken on each committee paper: fund, maybe or pass, with an amount and your reason. Each one is minuted here with the evidence as it stood at the time.</p>
    ${s.first_read ? '<a class="btn primary" href="#/pipeline">Go to the pipeline</a>' : '<p class="small muted">The pipeline opens once the mandate interview is complete and your first read is sealed.</p><a class="btn" href="#/pipeline">Go to the pipeline</a>'}</div>`;
}

function decisionsTable(decs) {
  const rows = decs.map((d, i) => `<tr>
    <td class="min-no"><span class="kicker">Minute ${i + 1}</span></td>
    <td data-l="Time" class="tnum nowrap">${esc(dateTime(d.at))}</td>
    <td data-l="Opportunity"><a class="t-title" href="#/paper/${encodeURIComponent(d.opportunity_id)}">${esc(d.title || d.opportunity_id)}</a>${d.in_shortlist === false ? '<span class="sub">Chosen from outside the shortlist</span>' : ''}</td>
    <td data-l="Decision"><span class="decided-tag ${esc(d.decision)}">${esc(decisionName(d.decision))}</span></td>
    <td data-l="Amount" class="r tnum">${d.amount ? esc(moneyFull(d.amount)) : '<span class="muted">—</span>'}</td>
    <td data-l="Reason" class="min-reason">${d.note ? `<span class="quote">“${esc(d.note)}”</span>` : '<span class="muted">No reason given</span>'}</td>
    <td data-l="Evidence" class="min-ev">${evidenceHtml(d)}</td>
  </tr>`).join('');
  return `<div class="table-wrap"><table class="ledger stack min-table">
    <caption class="sr">Decisions of this session, oldest first</caption>
    <thead><tr><th scope="col">No.</th><th scope="col">Time</th><th scope="col">Opportunity</th><th scope="col">Decision</th><th scope="col" class="r">Amount</th><th scope="col">Funder's reason, verbatim</th><th scope="col">Evidence at the time</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="small muted min-note">Reasons are stored exactly as written. “Verified” counts platform records only; anything the applicant wrote is counted as a claim. Tool research carries its own verdicts and is never counted as verified.</p>`;
}

function researchLine(r) {
  if (!r) return '';
  const t = r.tally || {};
  const parts = Object.keys(VERDICT_LABEL).filter((k) => t[k]).map((k) => `${t[k]} ${VERDICT_LABEL[k]}${k === 'partly supported' && r.reference_only ? (r.reference_only === t[k] ? ' (references only)' : ` (${r.reference_only} references only)`) : ''}`);
  return `<li>Tool research ${esc(dateOnly(r.ran_at))}${r.with_claude ? ' (with Claude)' : ' (rules and public APIs)'}: ${parts.length ? esc(parts.join(', ')) : 'no claims checked'}</li>`;
}

// Where the committee went against the tool: the same definitions the track record uses for overrides.
function overrideOf(d) {
  if (d.decision === 'fund' && d.gate_passed === false) return 'Funded although diligence failed';
  if (d.decision === 'fund' && d.in_shortlist === false) return 'Funded from outside the pipeline';
  if (d.decision === 'pass' && d.tool_rank != null && d.tool_rank <= 3) return `Declined the tool's number ${d.tool_rank}`;
  return null;
}

function evidenceHtml(d) {
  const ov = overrideOf(d);
  const ovLi = ov ? `<li><span class="st partly">override</span> ${esc(ov)}</li>` : '';
  const ev = d.evidence;
  const rank = d.tool_rank != null ? `tool rank ${d.tool_rank}` : 'not ranked in the shortlist shown';
  if (!ev) {
    const gate = d.gate_passed == null ? '<span class="st unknown">diligence unknown</span>' : d.gate_passed ? '<span class="st pass">diligence passed</span>' : '<span class="st fail">diligence failed</span>';
    return `<ul class="min-ev-list">${ovLi}
      <li>${gate} <span class="muted">· ${esc(rank)}</span></li>
      ${d.fallback ? '<li><span class="st fail">fallback</span> possibly low quality, but the only close match</li>' : ''}
      <li class="muted">Full evidence snapshot not recorded for this decision (taken before snapshots were kept).</li></ul>`;
  }
  const g = ev.gate_checks || {};
  const w = (ev.waived_checks || []).length;
  const counts = [`${(g.pass ?? 0) - w} pass`].concat(w ? [`${w} waived (small ask)`] : [], g.fail ? [`${g.fail} fail`] : [], g.unknown ? [`${g.unknown} unknown`] : []).join(' · ');
  return `<ul class="min-ev-list">${ovLi}
    <li>${ev.gate_passed ? (w ? '<span class="st unknown">diligence passed with waiver</span>' : ev.track_on_research ? '<span class="st pass">diligence passed on research</span>' : '<span class="st pass">diligence passed</span>') : '<span class="st fail">diligence failed</span>'} <span class="muted tnum">${esc(counts)}</span></li>
    ${w && ev.min_ask && d.amount && d.amount > ev.min_ask ? `<li style="color:var(--caution)">Diligence tested the minimum ask, ${esc(moneyFull(ev.min_ask))}; the decision is for ${esc(moneyFull(d.amount))}.</li>` : ''}
    ${ev.failed_checks?.length ? `<li><span class="muted">Not passed:</span> ${esc(ev.failed_checks.join('; '))}</li>` : ''}
    <li class="tnum">Fit ${ev.fit != null ? Math.round(ev.fit * 100) : '—'} <span class="muted">· ${esc(rank)}</span></li>
    <li class="tnum">${plural(ev.verified_records ?? 0, 'verified record')} · ${plural((ev.applicant_claims ?? 0) + (ev.research_claims ?? 0), 'claim')} by the applicant${ev.research_claims ? `, ${ev.research_claims} of them checked by tool research` : ''}</li>
    ${researchLine(ev.research)}
    ${ev.fallback ? '<li><span class="st fail">fallback</span> possibly low quality, but the only close match</li>' : ''}
    ${ev.data_as_of ? `<li class="muted">Listings as fetched ${esc(dateTime(ev.data_as_of))}</li>` : ''}
  </ul>`;
}

function trailHtml(s) {
  const fr = s.first_read;
  const titleOf = (id) => (s.decisions || []).find((d) => d.opportunity_id === id)?.title || id;
  const replies = (s.events || []).filter((e) => e.type === 'reply').length;
  const items = (s.events || []).map((e) => {
    let what = null;
    if (e.type === 'session_started') what = `Session opened. Claude ${e.llm?.enabled ? 'on' : 'off: deterministic rules only'}.`;
    else if (e.type === 'template_marks') {
      const marks = Object.entries(e.statuses || {}).map(([id, v]) => `${templateName(id)} ${MARK[v] || v}`);
      what = `Threat models marked by the funder${marks.length ? `: ${marks.join('; ')}` : ''}${e.own_chain ? '. Own causal chain used' : ''}.`;
    } else if (e.type === 'first_read_locked') what = 'First read sealed. Recommendations unlocked.';
    else if (e.type === 'results_shown') what = `Pipeline shown to the funder: ${plural(e.n ?? 0, 'option')}.`;
    else if (e.type === 'decision') return `<li><time class="tnum" datetime="${esc(e.at)}">${esc(timeOnly(e.at))}</time><span>Decision minuted: <span class="decided-tag ${esc(e.decision)}">${esc(decisionName(e.decision))}</span> on <a href="#/paper/${encodeURIComponent(e.opportunity_id)}">${esc(titleOf(e.opportunity_id))}</a>.</span></li>`;
    if (!what) return '';
    return `<li><time class="tnum" datetime="${esc(e.at)}">${esc(timeOnly(e.at))}</time><span>${esc(what)}</span></li>`;
  }).join('');
  return `<div class="min-trail">
    ${fr ? `<div class="seal min-seal"><div class="kicker">Entry 0 · Pre-commitment record, sealed</div>
      <blockquote class="words sm">${esc(fr.text)}<cite>The funder's first read, verbatim · recorded ${esc(dateTime(fr.at))} · locked before any recommendation was shown</cite></blockquote></div>`
      : '<div class="seal pending min-seal"><div class="kicker">Pre-commitment record</div><p class="empty-line">Not yet recorded. The first read is sealed here before any recommendation is shown.</p></div>'}
    <ol class="min-events">${items}</ol>
    ${replies ? `<p class="small muted">${plural(replies, 'interview reply', 'interview replies')} also recorded; the full wording is in the session export.</p>` : ''}
  </div>`;
}

// ---------- part 2: all sessions ----------
async function loadSessions(my) {
  let list;
  try { list = await api('/api/sessions'); }
  catch (e) { if (my === token && $('#min-sessions')) $('#min-sessions').innerHTML = `<div class="banner fail"><b>Could not load the session list.</b> ${esc(e.message)}</div>`; return; }
  const box = $('#min-sessions');
  if (my !== token || !box || !el.contains(box)) return;
  if (!list.length) { box.innerHTML = '<div class="empty"><p>No sessions stored yet.</p></div>'; return; }
  const cur = state.session?.id;
  // Mandates signed (first read sealed, stage past it) are the record; drafts abandoned mid-interview are noise.
  const signed = (x) => x.stage === 'results' || x.decisions > 0;
  // Demo-funder replays are kept apart from real mandates, as in Custody and Track record (one way of counting).
  const demos = list.filter((x) => x.persona && x.id !== cur).length;
  if (!showDemos) list = list.filter((x) => !x.persona || x.id === cur);
  const drafts = list.filter((x) => !signed(x) && x.id !== cur).length;
  if (!showDrafts) list = list.filter((x) => signed(x) || x.id === cur);
  const what = `${showDrafts ? 'session' : 'signed mandate'}${showDemos ? '' : ' by a funder'}`;
  const whatPl = `${showDrafts ? 'sessions' : 'signed mandates'}${showDemos ? '' : ' by funders'}`;
  if (!list.length) { box.innerHTML = `<p class="empty-line">No ${whatPl} stored yet.${demos ? ` <button type="button" class="quiet" id="min-demos">Show ${plural(demos, 'demo-funder replay')}</button>` : ''}</p>`; $('#min-demos', box)?.addEventListener('click', () => { showDemos = true; loadSessions(token); }); return; }
  const LIMIT = 10;
  const hiddenN = showAll ? 0 : Math.max(0, list.length - LIMIT);
  const shown = hiddenN ? list.slice(0, LIMIT) : list;
  if (hiddenN && cur && !shown.some((x) => x.id === cur)) { const c = list.find((x) => x.id === cur); if (c) shown.push(c); }
  box.innerHTML = `<div class="table-wrap"><table class="ledger stack min-sessions">
    <caption class="sr">All sessions stored on this machine</caption>
    <thead><tr><th scope="col">Ref.</th><th scope="col">Opened</th><th scope="col">Stage</th><th scope="col" class="r">Decisions</th><th scope="col">Kind</th><th scope="col"><span class="sr">Actions</span></th></tr></thead>
    <tbody>${shown.map((x) => `<tr${x.id === cur ? ' class="min-cur"' : ''}>
      <td data-l="Ref." class="min-ref"><code>${esc(x.id)}</code>${x.id === cur ? ' <span class="kicker min-curtag">open now</span>' : ''}</td>
      <td data-l="Opened" class="tnum">${esc(dateTime(x.created_at))}</td>
      <td data-l="Stage">${esc(stageName(x.stage))}</td>
      <td data-l="Decisions" class="r tnum">${Number(x.decisions) || 0}</td>
      <td data-l="Kind">${x.persona ? '<span class="st src">demo</span>' : '<span class="muted">funder</span>'}</td>
      <td class="min-act"><button type="button" class="btn sm" data-open="${esc(x.id)}"${x.id === cur ? ' aria-label="Reopen this session"' : ` aria-label="Open session ${esc(x.id)}"`}>Open</button>
        <a class="btn sm" href="/api/sessions/${encodeURIComponent(x.id)}/export" download="thesismap-${esc(x.id)}.json">Export<span class="sr"> session ${esc(x.id)} as JSON</span></a></td>
    </tr>`).join('')}</tbody></table></div>
    <p class="small muted min-count">${hiddenN ? `Showing the ${LIMIT} most recent of ${plural(list.length, what, whatPl)}.` : (() => { const openDemo = !showDemos && list.some((x) => x.id === cur && x.persona); const n = list.length - (openDemo ? 1 : 0); return n ? `${plural(n, what, whatPl)}${openDemo ? ', and the demo session open now' : ''}; newest first.` : `No ${whatPl} yet${openDemo ? '; the demo session is open now' : ''}.`; })()}
      ${hiddenN ? `<button type="button" class="quiet" id="min-showall">Show all ${list.length}</button>` : ''}
      ${demos ? `<button type="button" class="quiet" id="min-demos">${showDemos ? 'Hide' : 'Show'} ${plural(demos, 'demo-funder replay')}</button>` : ''}
      ${drafts ? `<button type="button" class="quiet" id="min-drafts">${showDrafts ? 'Hide' : 'Show'} ${plural(drafts, 'unfinished draft')}</button>` : ''}</p>`;
  $('#min-showall', box)?.addEventListener('click', () => { showAll = true; loadSessions(token); });
  $('#min-drafts', box)?.addEventListener('click', () => { showDrafts = !showDrafts; loadSessions(token); });
  $('#min-demos', box)?.addEventListener('click', () => { showDemos = !showDemos; loadSessions(token); });
  $$('[data-open]', box).forEach((b) => b.addEventListener('click', async () => {
    stopDemo();
    b.disabled = true;
    const s = await resumeSession(b.dataset.open);
    if (!s) { b.disabled = false; toast('That session could not be opened.'); return; }
    toast('Session reopened.');
    location.hash = '#/mandate';
  }));
}

// ---------- part 3: export ----------
function exportHtml(s) {
  return `<section class="sec" aria-labelledby="min-exp">
    <div class="sec-head"><span class="no">4</span><h2 id="min-exp">Export the record</h2><span class="aside">Local files, nothing is sent anywhere</span></div>
    <div class="min-export">
      ${s ? `<div class="endpoint"><span class="m">JSON</span><span class="p"><a href="/api/sessions/${encodeURIComponent(s.id)}/export" download="thesismap-${esc(s.id)}.json" data-export="session-json">This session (${esc(s.id)})</a></span>
        <span class="d">Beliefs verbatim, tool inferences labelled, the sealed first read, what was shown with the configuration used, and every decision.</span></div>` : ''}
      <div class="endpoint"><span class="m">JSON</span><span class="p"><a href="/api/log/export?format=json" download="thesismap-log.json">All sessions</a></span>
        <span class="d">The full decision log for every session on this machine.</span></div>
      <div class="endpoint"><span class="m">CSV</span><span class="p"><a href="/api/log/export?format=csv" download="thesismap-log.csv">All decisions</a></span>
        <span class="d">One row per decision, for a spreadsheet or another grantmaking system.</span></div>
    </div>
    <p class="small muted">Records are stored locally in <code>data/local/sessions/</code>, which is never committed or sent anywhere.</p>
  </section>`;
}
