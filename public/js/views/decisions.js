// Decisions: the decision log for the current thesis as an activity timeline, every thesis on this machine, and exports.
import { $, $$, esc, money, moneyFull, num, fmtDate, fmtDateTime, fmtTime, relTime, plural, emptyState, DECISION } from '../util.js';
import { icon } from '../icons.js';
import { api, state, setSession, openSession, loadLibrary, templateName } from '../api.js';
import { href, navigate, toast, startDemo, STAGE_LABEL } from '../shell.js';

const FILTER_KEY = 'thesismap.decisions.filter';
const LIST_CAP = 8;
const MARK_LABEL = { fits: 'Fits', partly: 'Partly', no: 'Does not fit', rejected: 'Does not fit', own: 'Own chain', inferred_unconfirmed: 'Not marked' };
const STATEMENT_LABEL = { goal: 'Goal', worry: 'How it goes wrong', crux: 'Crux answer', crux_reason: 'Reasoning', past_grants: 'Past grants', grant_size: 'Grant size', budget: 'Budget', constraints: 'Constraints', first_read: 'First read', own_chain: 'Your own chain' };

const dlName = (id) => `thesismap-${String(id).replace(/[^\w-]/g, '')}.json`;
const sessionExport = (id) => `/api/sessions/${encodeURIComponent(id)}/export`;
const getFilter = () => { try { return localStorage.getItem(FILTER_KEY) === 'decisions' ? 'decisions' : 'all'; } catch { return 'all'; } };
const setFilter = (v) => { try { localStorage.setItem(FILTER_KEY, v); } catch { /* storage unavailable */ } };

/** Latest decision per option, so a changed mind counts once. */
function latestPerOption(decisions) {
  const m = new Map();
  for (const d of decisions) m.set(d.opportunity_id, d);
  return [...m.values()];
}

function buildEvents(s) {
  const ev = [];
  const events = s.events || [];
  const started = events.find((e) => e.type === 'session_started');
  ev.push({ at: s.created_at, kind: 'start', started });

  const pre = (s.statements || []).filter((x) => x.kind !== 'first_read');
  if (pre.length) ev.push({ at: pre.at(-1).at, kind: 'words', statements: pre, done: !!s.first_read || ['summary', 'first_read', 'results'].includes(s.stage) });

  for (const e of events.filter((x) => x.type === 'template_marks')) ev.push({ at: e.at, kind: 'marks', statuses: e.statuses || {}, own: e.own_chain });

  const cruxReplies = events.filter((x) => x.type === 'reply' && x.stage === 'crux');
  if (cruxReplies.length) {
    const steps = (s.funder?.templates || []).flatMap((t) => Object.entries(t.steps || {}).map(([step, stance]) => ({ t: t.id, step, stance })));
    ev.push({ at: cruxReplies.at(-1).at, kind: 'cruxes', asked: s.crux_queue?.length || 0, steps });
  }

  if (s.first_read) ev.push({ at: s.first_read.at, kind: 'first_read', fr: s.first_read });

  // Results shown: merge consecutive views of the same list so a refresh does not read as a new recommendation.
  let prev = null;
  for (const sh of s.shown || []) {
    const key = (sh.ids || []).join('|') + String(sh.fallback_used);
    if (prev && prev.key === key) { prev.views += 1; prev.last = sh.at; continue; }
    prev = { at: sh.at, kind: 'shown', key, views: 1, last: sh.at, items: sh.items || [], fallback: !!sh.fallback_used };
    ev.push(prev);
  }

  for (const d of s.decisions || []) ev.push({ at: d.at, kind: 'decision', d });
  for (const x of (s.events || []).filter((y) => y.type === 'filter_removed')) ev.push({ at: x.at, kind: 'filter_removed', x });
  if (!s.first_read) ev.push({ at: null, kind: 'pending', stage: s.stage });
  return ev.sort((a, b) => (a.at == null) - (b.at == null) || String(a.at).localeCompare(String(b.at)));
}

function evNode(kind, extra = '') {
  const ic = { start: 'flag', words: 'quote', marks: 'layers', cruxes: 'scale', first_read: 'lock', shown: 'eye', decision: 'decisions', pending: 'clock', filter_removed: 'filter' }[kind] || 'dot';
  return `<span class="dl-node ${kind} ${extra}" aria-hidden="true">${icon(ic)}</span>`;
}
const when = (at) => (at ? `<time class="dl-when" datetime="${esc(at)}" title="${esc(fmtDateTime(at))}">${esc(fmtTime(at))}</time>` : '');
const dayKey = (at) => (at ? new Date(at).toDateString() : '');

/** Timeline items with a date divider whenever the day changes. */
function timelineHtml(events, s) {
  let day = null; const out = [];
  events.forEach((e, i) => {
    const k = dayKey(e.at);
    if (k && k !== day) {
      day = k;
      const hasDec = events.some((x, j) => j >= i && dayKey(x.at) === k && x.kind === 'decision');
      const today = k === new Date().toDateString();
      out.push(`<li class="dl-daysep${hasDec ? ' has-dec' : ''}" aria-hidden="false"><span>${today ? 'Today · ' : ''}${esc(fmtDate(e.at))}</span></li>`);
    }
    out.push(eventHtml(e, s));
  });
  return out.join('');
}

function eventHtml(e, s) {
  switch (e.kind) {
    case 'start': return `<li class="dl-ev">${evNode('start')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>Thesis started</h3>${s.persona ? '<span class="badge outline square">Demo persona</span>' : ''}</div>${when(e.at)}</div>
      <p class="dl-sub">${s.persona ? 'A fictional funder played through the real flow.' : 'A new thesis on this machine.'}${e.started?.llm ? (e.started.llm.enabled ? ' Run with Claude.' : ' Run without Claude, using fixed rules.') : ''} <span class="dl-mono faint">${esc(s.id)}</span></p></div></li>`;
    case 'words': return `<li class="dl-ev">${evNode('words')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>${e.done ? 'Thesis described in your words' : 'Thesis in progress'}</h3></div>${when(e.at)}</div>
      <p class="dl-sub">${plural(e.statements.length, 'answer')} recorded verbatim.</p>
      <details class="disclose dl-more"><summary>Show your words</summary><ol class="dl-words">${e.statements.map((x) => `<li><span class="overline">${esc(STATEMENT_LABEL[x.kind] || x.kind.replace(/_/g, ' '))}</span><p class="words quote">${esc(x.text)}</p></li>`).join('')}</ol></details></div></li>`;
    case 'marks': {
      const items = Object.entries(e.statuses);
      return `<li class="dl-ev">${evNode('marks')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>Threat models marked</h3></div>${when(e.at)}</div>
        <p class="dl-sub">You marked the tool's suggested matches${e.own ? ' and added your own chain' : ''}.</p>
        <ul class="dl-marks">${items.map(([id, st]) => `<li class="mk-${esc(st)}"><span class="mk-dot" aria-hidden="true"></span><span class="mk-name">${esc(templateName(id))}</span><span class="mk-st">${esc(MARK_LABEL[st] || st)}</span></li>`).join('')}</ul></div></li>`;
    }
    case 'cruxes': {
      const differ = e.steps.filter((x) => ['depart', 'reject_framing'].includes(x.stance)).length;
      const partly = e.steps.filter((x) => x.stance === 'partly').length;
      return `<li class="dl-ev">${evNode('cruxes')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>Cruxes answered</h3></div>${when(e.at)}</div>
        <p class="dl-sub">${plural(e.steps.length, 'step')} of the standard argument answered${differ || partly ? `: you differ on ${num(differ)}${partly ? `, partly on ${num(partly)}` : ''}` : ''}.</p></div></li>`;
    }
    case 'first_read': return `<li class="dl-ev key">${evNode('first_read')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>First read recorded and locked</h3><span class="badge outline square">${icon('lock')}Locked</span></div>${when(e.at)}</div>
      <p class="dl-sub">What you would fund today, before the tool showed anything. It cannot be edited.</p>
      <blockquote class="dl-quote words quote">${esc(e.fr.text)}</blockquote></div></li>`;
    case 'shown': {
      const n = e.items.length, gp = e.items.filter((x) => x.gate_passed).length;
      return `<li class="dl-ev">${evNode('shown')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>Results shown</h3>${e.views > 1 ? `<span class="pill-count" title="Viewed ${e.views} times">×${num(e.views)}</span>` : ''}</div>${when(e.at)}</div>
        <p class="dl-sub">${plural(n, 'option')} on the shortlist, ${num(gp)} passing the quality gate${e.items.some((x) => 'gate_by_exception' in x) ? (() => { const ex = e.items.filter((x) => x.gate_by_exception).length; return ex ? ` (${num(gp - ex)} on a record, ${num(ex)} by exception: small first asks with little public record)` : ' (all on a record)'; })() : ' (small first asks can pass by exception)'}.${e.views > 1 ? ` Viewed ${num(e.views)} times, last ${esc(fmtTime(e.last))}.` : ''}</p>
        ${e.fallback ? `<div class="callout warn dl-callout">${icon('warn')}<div><b>Fallback used.</b> Nothing that fits passed the gate, so the closest fits were shown: possibly low quality, but the only close match.</div></div>` : '<p class="dl-sub faint">Fallback not used: every option shown passed the gate first.</p>'}</div></li>`;
    }
    case 'filter_removed': {
      const what = { intervention: `the exclusion of ${String(e.x.value || '').replace(/-/g, ' ')} work`, keyword: `the exclusion of listings that mention “${e.x.value}”`, organisations_only: 'organisations only', max_ask: 'the maximum ask' }[e.x.kind] || 'a filter';
      return `<li class="dl-ev">${evNode('filter_removed')}<div class="dl-body"><div class="dl-line"><div class="dl-head"><h3>Filter removed</h3></div>${when(e.at)}</div>
        <p class="dl-sub">You removed ${esc(what)}, which the tool had inferred from your words. Your words are unchanged.</p></div></li>`;
    }
    case 'decision': {
      const d = e.d; const meta = DECISION[d.decision] || { label: d.decision, cls: 'neutral' };
      const g = d.gate_at_decision;
      const gate = d.gate_passed != null
        ? (d.gate_passed && g?.by_exception ? `<span class="badge warn">${icon('minus')}Passed by exception</span>` : d.gate_passed ? `<span class="badge pass">${icon('check')}Passed gate</span>` : `<span class="badge fail">${icon('x')}Failed gate</span>`)
        : g ? `${g.by_exception ? `<span class="badge warn">${icon('minus')}Passed by exception</span>` : g.passed ? `<span class="badge pass">${icon('check')}Passed gate</span>` : `<span class="badge fail">${icon('x')}Failed gate</span>`}<span class="dl-fact muted">not on the shortlist</span>`
          : '<span class="dl-fact muted">Gate not shown</span>';
      return `<li class="dl-ev dec">${evNode('decision', `d-${esc(meta.cls)}`)}<div class="dl-body"><div class="dl-line"><div class="dl-head"><span class="badge ${esc(meta.cls)} square dl-verdict">${esc(meta.label)}</span><h3 class="dl-title"><a href="${href('pipeline', d.opportunity_id)}">${esc(d.title || d.opportunity_id)}</a></h3></div>${when(e.at)}</div>
        <div class="dl-facts">${d.amount ? `<span class="dl-fact"><span class="k">Amount</span><b class="tnum">${esc(moneyFull(d.amount))}</b></span>` : ''}
          <span class="dl-fact"><span class="k">Tool rank</span><b class="tnum">${d.tool_rank != null ? `#${num(d.tool_rank)}` : 'Not ranked'}</b></span>
          <span class="dl-fact"><span class="k">Shortlist</span><b>${d.in_shortlist ? 'On it' : 'Outside it'}</b></span>
          ${gate}${d.fallback ? '<span class="badge warn">Fallback option</span>' : ''}</div>
        ${d.note ? `<p class="dl-note words quote">${esc(d.note)}</p>` : ''}</div></li>`;
    }
    case 'pending': return `<li class="dl-ev pending">${evNode('pending')}<div class="dl-body"><div class="dl-line"><h3>Waiting for your first read</h3></div>
      <p class="dl-sub">The thesis is at <b>${esc(STAGE_LABEL[e.stage] || e.stage)}</b>. Recommendations, and so decisions, follow once your first read is recorded and locked.</p>
      <a class="btn sm" href="#/thesis">${icon('thesis')}Continue the thesis</a></div></li>`;
    default: return '';
  }
}

function summaryHtml(s) {
  const latest = latestPerOption(s.decisions || []);
  const c = { fund: 0, maybe: 0, pass: 0 };
  latest.forEach((d) => { if (c[d.decision] != null) c[d.decision] += 1; });
  const committed = latest.filter((d) => d.decision === 'fund').reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const maybeAmt = latest.filter((d) => d.decision === 'maybe').reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const budget = s.funder?.money?.total_budget || null;
  const lastShown = (s.shown || []).at(-1);
  const shownIds = new Set(lastShown?.ids || []);
  const reviewed = latest.filter((d) => shownIds.has(d.opportunity_id)).length;
  const total = latest.length || 1;
  const share = (k) => (latest.length ? (c[k] / total) * 100 : 0);
  const pctOf = (v) => (budget ? Math.min(100, (v / budget) * 100) : 0);
  return `<div class="dl-kpis">
    <div class="kpi"><div class="label">${icon('decisions')}Decisions</div><div class="figure">${num(latest.length)}</div>
      <div class="foot">${latest.length ? `Latest ${esc(relTime((s.decisions || []).at(-1).at))}${(s.decisions || []).length > latest.length ? ` · ${num((s.decisions || []).length)} recorded, latest per option counted` : ''}` : 'None recorded yet'}</div></div>
    <div class="kpi dl-kpi-split"><div class="label">Fund, maybe, pass</div>
      <div class="dl-split"><span><b class="tnum">${num(c.fund)}</b> fund</span><span><b class="tnum">${num(c.maybe)}</b> maybe</span><span><b class="tnum">${num(c.pass)}</b> pass</span></div>
      <div class="dl-splitbar" role="img" aria-label="${num(c.fund)} fund, ${num(c.maybe)} maybe, ${num(c.pass)} pass">${latest.length ? `<span class="f" style="width:${share('fund')}%"></span><span class="m" style="width:${share('maybe')}%"></span><span class="p" style="width:${share('pass')}%"></span>` : ''}</div></div>
    <div class="kpi dl-kpi-wide"><div class="label">Committed against budget</div>
      <div class="figure">${esc(moneyFull(committed))}${budget ? `<small>of ${esc(money(budget))}</small>` : ''}</div>
      ${budget ? `<div class="meter dl-budget" role="img" aria-label="${esc(moneyFull(committed))} committed of ${esc(moneyFull(budget))}"><span style="width:${pctOf(committed)}%"></span>${maybeAmt ? `<span class="soft" style="width:${Math.max(0, Math.min(100 - pctOf(committed), pctOf(maybeAmt)))}%"></span>` : ''}</div>
      <div class="foot">${budget ? `${esc(money(Math.max(0, budget - committed)))} left` : ''}${maybeAmt ? ` · ${esc(money(maybeAmt))} more marked maybe` : ''}</div>` : '<div class="foot">No budget stated in this thesis</div>'}</div>
    <div class="kpi"><div class="label">Shortlist reviewed</div>
      <div class="figure">${lastShown ? num(reviewed) : '—'}${lastShown ? `<small>of ${num(lastShown.ids?.length || 0)}</small>` : ''}</div>
      <div class="foot">${lastShown ? `Of the options last shown, ${esc(relTime(lastShown.at))}` : s.first_read ? '<a href="#/pipeline">Open the shortlist</a> to start' : 'Shown after your first read'}</div></div>
  </div>`;
}

function sideHtml(s) {
  const m = s.funder?.money || {};
  const tg = m.typical_grant;
  const tpl = (s.funder?.templates || []).filter((t) => t.status !== 'rejected');
  return `<div class="card"><div class="card-head"><h2>This thesis</h2></div><div class="card-body"><dl class="meta-list">
      <div><dt>Thesis</dt><dd><span class="dl-mono">${esc(s.id)}</span>${s.persona ? ' <span class="badge outline square">Demo</span>' : ''}</dd></div>
      <div><dt>Started</dt><dd>${esc(fmtDateTime(s.created_at))}</dd></div>
      <div><dt>Stage</dt><dd>${s.first_read ? `${icon('lock', 'dl-ic')}First read locked` : esc(STAGE_LABEL[s.stage] || s.stage)}</dd></div>
      ${tpl.length ? `<div><dt>Threat models</dt><dd>${tpl.map((t) => `${esc(templateName(t.id))} <span class="muted">(${esc(MARK_LABEL[t.status === 'confirmed' ? 'fits' : t.status] || t.status)})</span>`).join('<br>')}</dd></div>` : ''}
      ${tg?.best ? `<div><dt>Typical grant</dt><dd class="tnum">${esc(moneyFull(tg.best))}${tg.low && tg.high ? ` <span class="muted">(${esc(money(tg.low))} to ${esc(money(tg.high))})</span>` : ''}</dd></div>` : ''}
      ${m.total_budget ? `<div><dt>Budget</dt><dd class="tnum">${esc(moneyFull(m.total_budget))}</dd></div>` : ''}
      ${s.funder?.constraints?.text ? `<div><dt>Constraints, in your words</dt><dd><span class="quote-inline">${esc(s.funder.constraints.text)}</span></dd></div>` : ''}
    </dl></div></div>`;
}

function exportsHtml(s) {
  const row = (hrefv, file, ic, title, sub) => `<a class="dl-export" href="${esc(hrefv)}" download="${esc(file)}"><span class="dl-export-ic">${icon(ic)}</span><span><b>${esc(title)}</b><span class="sub">${esc(sub)}</span></span>${icon('download', 'dl-export-go')}</a>`;
  return `<div class="card"><div class="card-head"><h2>Export</h2><span class="sub">thesismap-decision-log/v1</span></div><div class="dl-exports">
    ${s ? row(sessionExport(s.id), dlName(s.id), 'file', 'Export this thesis (JSON)', 'Your words, the tool\'s inferences, first read, what was shown with the settings used, decisions') : ''}
    ${row('/api/log/export?format=json', 'thesismap-log.json', 'layers', 'Export all (JSON)', 'Every thesis on this machine, in full')}
    ${row('/api/log/export?format=csv', 'thesismap-decisions.csv', 'download', 'Export decisions (CSV)', 'One row per decision, with tool rank and gate result, for a spreadsheet')}
  </div></div>`;
}

function thesesHtml(list, cur) {
  if (!list.length) return `<div class="card">${emptyState({ ic: 'decisions', title: 'No theses yet', body: 'Each thesis you start is stored on this machine and listed here with its decisions.' })}</div>`;
  return `<div class="card dl-theses"><div class="table-wrap"><table class="table dl-table">
    <thead><tr><th>Thesis</th><th>Started</th><th>Stage</th><th class="num">Decisions</th><th><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${list.map((x, i) => `<tr class="${x.id === cur ? 'is-current' : ''}${i >= LIST_CAP && x.id !== cur ? ' dl-extra' : ''}">
      <td data-label="Thesis"><div class="dl-th"><span class="thesis-avatar sm">${x.persona ? 'D' : 'T'}</span><span><span class="title-cell">${esc(x.name || (x.persona ? 'Demo persona' : 'Thesis'))}</span> <span class="dl-mono faint">${esc(x.id)}</span>${x.id === cur ? ' <span class="badge accent">Open now</span>' : ''}${x.persona ? ' <span class="badge outline square">Demo</span>' : ''}</span></div></td>
      <td data-label="Started"><span title="${esc(fmtDateTime(x.created_at))}">${esc(fmtDateTime(x.created_at))}</span></td>
      <td data-label="Stage">${x.stage === 'results' ? `<span class="dl-stage done">${icon('lock')}First read locked</span>` : `<span class="dl-stage">${esc(STAGE_LABEL[x.stage] || x.stage)}</span>`}</td>
      <td data-label="Decisions" class="num">${x.decisions ? num(x.decisions) : '<span class="faint">0</span>'}</td>
      <td class="dl-actions">${x.id === cur ? `<a class="btn sm" href="${x.stage === 'results' ? '#/overview' : '#/thesis'}">View</a>` : `<button class="btn sm" data-open="${esc(x.id)}">Open</button>`}<a class="btn sm ghost" href="${esc(sessionExport(x.id))}" download="${esc(dlName(x.id))}" aria-label="Export thesis ${esc(x.id)} as JSON">${icon('download')}Export</a></td>
    </tr>`).join('')}</tbody></table></div>${list.length > LIST_CAP ? `<div class="card-foot dl-more-foot"><button class="link-btn" data-more-theses aria-expanded="false">Show all ${num(list.length)} theses</button></div>` : ''}</div>`;
}

export async function render(host) {
  await loadLibrary().catch(() => null);
  let s = state.session;
  const [fresh, list] = await Promise.all([
    s ? api(`/api/sessions/${encodeURIComponent(s.id)}`).catch(() => null) : null,
    api('/api/sessions').catch(() => []),
  ]);
  if (fresh) { setSession(fresh); s = fresh; }
  const filter = getFilter();
  const events = s ? buildEvents(s) : [];
  const decCount = s ? (s.decisions || []).length : 0;

  host.innerHTML = `
  <div class="page-head"><div class="titles"><h1>Decisions</h1><p class="desc">The record of each thesis: your words, your first read, what the tool showed and what you chose, in order. Stored on this machine in <code>data/local/sessions/</code>.</p></div>
    <div class="actions"><a class="btn" href="/api/log/export?format=json" download="thesismap-log.json">${icon('download')}Export all (JSON)</a><a class="btn primary" href="/api/log/export?format=csv" download="thesismap-decisions.csv">${icon('download')}Export decisions (CSV)</a></div></div>
  ${s ? `
  ${s.first_read ? summaryHtml(s) : `<div class="callout dl-locked">${icon('lock')}<div><b>Decisions open after your first read.</b> Finish the thesis and say what you would fund today; once it is recorded and locked, the tool's options appear and each Fund, Maybe or Pass lands in this log.</div><a class="btn sm" href="#/thesis">${icon('thesis')}Continue the thesis</a></div>`}
  <div class="dl-grid">
    <section class="card dl-activity" aria-labelledby="dl-act-h">
      <div class="card-head"><h2 id="dl-act-h">Activity</h2><span class="sub">${s.persona ? 'Demo persona · ' : ''}Current thesis</span><span class="spacer"></span>
        <div class="seg" role="group" aria-label="Show"><button type="button" data-f="all" aria-pressed="${filter === 'all'}">All events</button><button type="button" data-f="decisions" aria-pressed="${filter === 'decisions'}">Decisions <span class="tnum">${num(decCount)}</span></button></div></div>
      <div class="card-body"><ol class="dl-tl" data-filter="${filter}">${timelineHtml(events, s)}</ol>
        <div class="dl-none ${filter === 'decisions' && !decCount ? '' : 'hidden'}">${emptyState({ ic: 'decisions', title: 'No decisions yet', body: s.first_read ? 'Mark options Fund, Maybe or Pass from the pipeline; each lands here with its amount, your note and the tool\'s rank.' : 'Decisions open up after your first read is recorded and locked.', actions: s.first_read ? `<a class="btn primary" href="#/pipeline">${icon('pipeline')}Open the pipeline</a>` : `<a class="btn primary" href="#/thesis">${icon('thesis')}Continue the thesis</a>` })}</div>
      </div></section>
    <aside class="dl-side">${sideHtml(s)}${exportsHtml(s)}</aside>
  </div>` : `
  <div class="dl-grid">
    <div class="card">${emptyState({ ic: 'decisions', title: 'No thesis open', body: 'Start a thesis, or open one below. Its timeline shows your first read, what the tool showed and each Fund, Maybe or Pass with your note.', actions: `<a class="btn primary" href="#/thesis">${icon('thesis')}Start a thesis</a><button class="btn" data-demo>${icon('play')}Play the demo persona</button>` })}</div>
    <aside class="dl-side">${exportsHtml(null)}</aside>
  </div>`}
  <section class="section dl-all" aria-labelledby="dl-all-h"><div class="section-head"><h2 id="dl-all-h">All theses</h2><span class="sub">${plural(list.length, 'thesis', 'theses')} on this machine · ${plural(list.reduce((a, x) => a + (x.decisions || 0), 0), 'decision')}</span></div>
    ${thesesHtml(list, s?.id)}</section>`;

  $('[data-demo]', host)?.addEventListener('click', () => startDemo());
  const tl = $('.dl-tl', host);
  $$('.seg [data-f]', host).forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.f; setFilter(f);
    $$('.seg [data-f]', host).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    tl.dataset.filter = f;
    $('.dl-none', host)?.classList.toggle('hidden', !(f === 'decisions' && !decCount));
  }));
  $('[data-more-theses]', host)?.addEventListener('click', (e) => {
    const open = e.currentTarget.getAttribute('aria-expanded') !== 'true';
    $('.dl-theses', host).classList.toggle('show-all', open);
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.textContent = open ? 'Show fewer' : `Show all ${num(list.length)} theses`;
  });
  $$('[data-open]', host).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const ss = await openSession(b.dataset.open);
      toast(`Opened ${ss.persona ? 'demo persona' : 'thesis'} ${ss.id}`);
      navigate(ss.first_read ? 'overview' : 'thesis');
    } catch (e) { b.disabled = false; toast(`Could not open that thesis: ${e.message}`, { kind: 'error' }); }
  }));
}
