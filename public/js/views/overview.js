// Overview: the home screen. Before a first read, an invitation; after, this funder's pipeline in figures.
// Every figure comes from /api/sessions/:id/overview, /results or /api/status; each tile links to the list behind it.
import { esc, money, num, plural, fmtDateTime, fmtDate, relTime, gateBadge, fitMeter, stanceLabel, DECISION, emptyState, coverageNote } from '../util.js';
import { icon } from '../icons.js';
import { api, state, hasFirstRead, getOverview, getResults, getPipeline, loadStatus, listingsFetchedAt } from '../api.js';
import { href, startDemo, newThesis, STAGE_LABEL, toast } from '../shell.js';

export async function render(host) {
  if (!hasFirstRead()) return renderWelcome(host);
  host.innerHTML = skeleton();
  const [ov, res, pl, cfg] = await Promise.all([getOverview(), getResults().catch(() => null), getPipeline().catch(() => null), api('/api/config').catch(() => null)]);
  host.innerHTML = page(ov, res, pl, cfg);
  arrival(host);
  host.querySelector('[data-report]')?.addEventListener('click', async () => { const { downloadThesisReport } = await import('../report.js'); await downloadThesisReport(); toast('Thesis report downloaded (Markdown)'); });
  host.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
}

const skeleton = () => `<div class="skel" style="height:30px;width:220px;margin-bottom:24px"></div><div class="ov-funnel">${'<div class="skel" style="height:112px"></div>'.repeat(4)}</div><div class="grid cols-2" style="margin-top:16px"><div class="skel" style="height:240px"></div><div class="skel" style="height:240px"></div></div>`;

// How the funder's own positions reshape the ranking: each step they differ on counts for less, a stressed one for more.
function cruxImpact(s, cfg) {
  const w = cfg?.fit?.step_weight || {};
  const lib = state.library?.templateById || {};
  const WORD = { depart: 'differ on', partly: 'partly differ on', reject_framing: 'reject the framing of', emphasised: 'stress' };
  const items = [];
  for (const t of s?.funder?.templates || []) {
    for (const [step, stance] of Object.entries(t.steps || {})) {
      if (!WORD[stance] || w[stance] == null) continue;
      const label = lib[t.id]?.steps?.find((x) => x.id === step)?.label || step;
      items.push({ stance, label, w: w[stance] });
    }
  }
  if (!items.length) return '';
  const parts = items.slice(0, 3).map((x) => `you ${WORD[x.stance]} “${esc(x.label)}” (counts ${x.w}×)`);
  const down = items.some((x) => x.w < 1), up = items.some((x) => x.w > 1);
  return `<p class="ov-impact">${icon('scale')}<span><b>Your positions reshape the ranking</b> <span class="inference-label">Tool inference</span> ${parts.join('; ')}${items.length > 3 ? `; and ${items.length - 3} more` : ''}. ${down ? 'Options resting on a step where you depart count less in fit, whichever way your reason points (your reasons are on the Thesis page)' : ''}${down && up ? ', and ' : ''}${up ? `${down ? 'those' : 'Options'} on steps you stress count more` : ''}.</span></p>`;
}

function page(ov, res, pl, cfg) {
  const c = ov.counts;
  const s = state.session;
  const m = ov.money;
  const d = ov.decisions;
  const f = ov.freshness;
  const pctOf = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const funnel = [
    { label: 'Open funding asks', value: c.total, foot: `Manifund and grantmaking.ai, duplicates merged · fetched ${relTime(listingsFetchedAt(ov.data_as_of))}`, title: dupNote(state.status), to: href('pipeline', null, { view: 'all' }), ic: 'layers', note: 'considered' },
    { label: 'Close matches', value: c.close_matches, foot: `${pctOf(c.close_matches, c.total)}% fit your threat models${c.excluded ? ` · ${c.excluded} excluded by your constraints` : ''}`, to: href('pipeline', null, { view: 'all' }), ic: 'target' },
    { label: 'Pass the quality gate', value: c.passing_close, foot: (() => { const e = pl ? (pl.rows || []).filter((r) => r.close_match && isExc(r)).length : null; return e != null ? `${num(c.passing_close - e)} on a record, ${num(e)} by exception (small first asks) · ${c.gate_failed_close} fail` : `${pctOf(c.passing_close, c.close_matches)}% of close matches · ${c.gate_failed_close} fail`; })(), to: href('pipeline', null, { view: 'passing' }), ic: 'shieldCheck', gate: true,
      split: (() => { const e = pl ? (pl.rows || []).filter((r) => r.close_match && isExc(r)).length : null; return e != null && c.close_matches ? { rec: c.passing_close - e, exc: e, fail: c.gate_failed_close } : null; })() },
    { label: 'Shortlisted', value: c.shortlist, foot: ov.fallback_used ? 'Fallback: closest fits, flagged' : (() => { const sl = pl ? (pl.rows || []).filter((r) => r.shortlist_rank) : []; const e = sl.filter(isExc).length; return sl.length && e ? `Highest fit among those passing · ${num(sl.length - e)} on a record, ${num(e)} by exception` : 'Highest fit among those passing'; })(), to: href('pipeline', null, { view: 'shortlist' }), ic: 'flag', hero: true },
  ];
  const budget = m.budget;
  const bar = (v) => (budget ? Math.min(100, (100 * v) / budget) : 0);

  return `
  <div class="page-head">
    <div class="titles"><div class="overline ov-kicker">${icon('lock')}First read locked ${esc(fmtDate(s.first_read.at))}${s.persona ? ' · demo persona' : ''}</div><h1>Overview</h1><p class="desc">The open pipeline, reorganised around this thesis. Every figure links to the list behind it.</p></div>
    <div class="actions"><button class="btn" data-report title="A Markdown report for a funding committee: the funder's words, cruxes, first read, shortlist with gate and fit, decisions">${icon('file')}Thesis report</button><a class="btn" href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json">${icon('download')}Export decision log</a><a class="btn primary" href="#/pipeline?view=shortlist">${icon('pipeline')}Open shortlist</a></div>
  </div>

  ${coverageNote(s)}
  ${ov.fallback_used ? `<div class="callout warn ov-fallback">${icon('warn')}<div><b>No option that fits passed the quality gate.</b> The shortlist shows the closest fits, flagged: possibly low quality, but the only close match. Read each gate result before relying on any of them.</div></div>` : ''}

  <section class="ov-funnel" aria-label="From open opportunities to your shortlist">
    ${funnel.map((x, i) => `<a class="kpi ov-step${x.hero ? ' is-hero' : ''}" href="${x.to}"${x.title ? ` title="${esc(x.title)}"` : ''}>
      <span class="label">${icon(x.ic)}${esc(x.label)}</span>
      <span class="figure">${num(x.value)}</span>
      ${x.split ? `<span class="ov-gsplit" role="img" aria-label="${esc(`${x.split.rec} pass on a record, ${x.split.exc} by exception, ${x.split.fail} fail`)}"><i class="rec" style="flex-grow:${x.split.rec}"></i><i class="exc" style="flex-grow:${x.split.exc}"></i><i class="fail" style="flex-grow:${x.split.fail}"></i></span>` : ''}
      <span class="foot">${esc(x.foot)}</span>
      ${i < funnel.length - 1 ? `<span class="ov-arrow" aria-hidden="true">${icon('chevronRight')}</span>` : ''}
      ${icon('arrowRight', 'go')}
    </a>`).join('')}
  </section>

  <div class="ov-grid">
    <section class="card ov-money">
      <div class="card-head"><h2>Asks against your budget</h2><span class="sub">${budget ? `${money(budget)} this year` : 'No budget given'}</span></div>
      <div class="card-body">
        ${budget ? `
        <div class="ov-money-rows">
          ${moneyRow('Shortlist, minimum asks', m.shortlist_min_ask, bar(m.shortlist_min_ask), m.shortlist_min_ask > budget ? `${money(m.shortlist_min_ask - budget)} over budget · ${plural(c.shortlist, 'option')}` : plural(c.shortlist, 'option'), href('pipeline', null, { view: 'shortlist' }), false, false, budget)}
          ${moneyRow('Shortlist, ideal asks', m.shortlist_ideal_ask, bar(m.shortlist_ideal_ask), m.shortlist_ideal_ask > budget ? `${money(m.shortlist_ideal_ask - budget)} over budget` : `${money(budget - m.shortlist_ideal_ask)} under budget`, href('pipeline', null, { view: 'shortlist' }), true, false, budget)}
          ${moneyRow('All gate-passing close matches, minimum', m.passing_min_ask, bar(m.passing_min_ask), m.passing_min_ask > budget ? `${money(m.passing_min_ask - budget)} more than your budget · ${plural(c.passing_close, 'option')}` : plural(c.passing_close, 'option'), href('pipeline', null, { view: 'passing' }), true, false, budget)}
          ${moneyRow('Committed (your fund decisions)', m.committed, bar(m.committed), d.fund ? plural(d.fund, 'grant') : 'Nothing yet', href('decisions'), false, true)}
        </div>
        <p class="xs muted ov-note">Bars are a share of your stated budget; where asks exceed it, the part above the budget is amber. Typical grant ${money(m.typical_grant)}. <a href="#/portfolio">See a starting-point portfolio ${icon('arrowRight')}</a></p>` : emptyState({ ic: 'portfolio', title: 'No budget recorded', body: 'You preferred not to give a total budget, so asks are not compared with one.' })}
      </div>
    </section>

    <section class="card ov-decisions">
      <div class="card-head"><h2>Decisions</h2><span class="sub">${d.options_decided ? plural(d.options_decided, 'option') + ' decided' : 'None yet'}</span><a class="btn ghost sm" style="margin-left:auto" href="#/decisions">View log ${icon('arrowRight')}</a></div>
      <div class="card-body">
        <div class="ov-dec-figs">
          ${['fund', 'maybe', 'pass'].map((k) => `<div class="ov-dec-fig"><span class="badge ${DECISION[k].cls}">${DECISION[k].label}</span><span class="n">${num(d[k])}</span></div>`).join('')}
          <a class="ov-dec-fig is-out" href="#/pipeline?view=shortlist"><span class="badge outline">Outstanding</span><span class="n">${num(d.shortlist_outstanding)}</span><span class="xs muted">on the shortlist</span></a>
        </div>
        ${d.recent.length ? `<ul class="ov-recent">${d.recent.map((r) => `<li><span class="badge ${DECISION[r.decision]?.cls || 'neutral'}">${esc(DECISION[r.decision]?.label || r.decision)}</span><a class="truncate" href="${href('pipeline', r.opportunity_id)}">${esc(r.title)}</a><span class="num muted">${r.amount ? money(r.amount) : ''}</span><span class="xs faint">${esc(relTime(r.at))}</span></li>`).join('')}</ul>`
          : ''}
        ${nextUp(pl)}
      </div>
    </section>
  </div>

  <section class="card ov-split">
    <div class="card-head"><h2>Where the close matches sit in your threat models</h2><span class="sub">Each option counted once, at the step its fit rests on</span>
      <span class="ov-legend"><span><i class="lg pass"></i>Passes gate</span><span><i class="lg fail"></i>Fails gate</span></span></div>
    <div class="card-body ov-split-body">${cruxImpact(state.session, cfg)}${splitHtml(ov.split)}</div>
  </section>

  <div class="ov-grid">
    ${res?.comparison ? compareHtml(res.comparison) : ''}
    <section class="card ov-top">
      <div class="card-head"><h2>Top of the shortlist</h2>${ov.fallback_used ? '' : `<span class="sub">${excN(pl) ? `All pass the quality gate, ${num(excN(pl))} by exception` : 'All pass the quality gate'}</span>`}<a class="btn ghost sm" style="margin-left:auto" href="#/pipeline?view=shortlist">All ${num(c.shortlist)} ${icon('arrowRight')}</a></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th class="num">#</th><th>Option</th>${ov.fallback_used ? '<th>Gate</th>' : ''}<th>Fit</th></tr></thead>
        <tbody>${ov.top.map((t) => `<tr class="clickable" data-href="${href('pipeline', t.id)}"><td class="num muted">${t.rank}</td><td><a class="title-cell clamp-2" href="${href('pipeline', t.id)}">${esc(t.title)}</a><div class="sub-cell truncate">${(pl?.rows || []).some((r) => r.id === t.id && isExc(r)) ? '<span class="ov-exc">By exception</span> · ' : ''}Min ask ${money(t.ask_min)}${t.best ? ` · ${esc(t.best.intervention_name)} · ${esc(t.best.step_label)}` : ''}</div></td>${ov.fallback_used ? `<td>${gateBadge(t.gate_passed)}</td>` : ''}<td>${fitMeter(t.fit)}</td></tr>`).join('')}</tbody>
      </table></div>
    </section>
  </div>

  <section class="card ov-fresh">
    <div class="card-head"><h2>Data freshness</h2><span class="sub">Listings fetched ${esc(fmtDateTime(listingsFetchedAt(ov.data_as_of)))}</span></div>
    <div class="card-body ov-fresh-grid">
      ${fresh('New this fortnight', f.listed_last_14_days_before_fetch, `of your ${num(c.close_matches)} close matches, listed in the 14 days before the fetch`, 'clock', href('pipeline', null, { view: 'all', sort: 'listed', dir: 'desc' }))}
      ${fresh('Closing in the next 14 days', f.closing_next_14_days, 'close matches have a deadline soon', 'flag', href('pipeline', null, { view: 'all', sort: 'closes', dir: 'asc' }))}
      ${fresh('Closed since the fetch', f.closed_since_fetch, 'deadlines have passed; check before funding', 'warn')}
      ${fresh('Researched by the tool', f.researched, `of ${num(c.close_matches)} close matches${f.researched_with_claude ? ` · ${f.researched_with_claude} in an earlier run with Claude, the rest rule-based` : ' · rule-based, without Claude'}`, 'sparkle')}
    </div>
  </section>`;
}

// Just after the first read locks: count the funnel up from zero and say what happened, once.
function arrival(host) {
  let just = null;
  try { just = sessionStorage.getItem('thesismap.justLocked'); if (just) sessionStorage.removeItem('thesismap.justLocked'); } catch { just = null; }
  if (!just || just !== state.session?.id) return;
  const c = state.overview?.counts;
  const note = document.createElement('div');
  note.className = 'callout info ov-arrival';
  note.setAttribute('role', 'status');
  note.innerHTML = `${icon('lock')}<div><b>Your first read is locked.</b> ${c ? `All ${num(c.total)} open asks have now been ranked against your thesis: the quality gate first, then fit. ${num(c.close_matches)} are close to it, ${num(c.passing_close)} of those pass the gate.` : ''}</div>`;
  host.querySelector('.ov-funnel')?.before(note);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  host.querySelectorAll('.ov-step .figure').forEach((el, i) => {
    const target = Number(el.textContent.replace(/[^0-9]/g, ''));
    if (!target) return;
    const t0 = performance.now() + i * 160;
    const dur = 900;
    el.textContent = '0';
    const tick = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / dur)); const e = 1 - (1 - k) ** 3; el.textContent = num(Math.round(target * e)); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    el.closest('.ov-step').classList.add('is-arriving');
    el.closest('.ov-step').style.animationDelay = `${i * 160}ms`;
  });
}

// Shortlisted options that pass the gate only through the small-ask rule (no record behind the track-record check).
const isExc = (r) => r.gate.passed && r.gate.little_public_record && r.gate.checks.some((c) => c.id === 'track' && c.result === 'pass');
const excN = (pl) => (pl?.rows || []).filter((r) => r.shortlist_rank && isExc(r)).length;

// What needs attention: undecided shortlist options, the ones closing soonest first.
function nextUp(pl) {
  const rows = (pl?.rows || []).filter((r) => r.shortlist_rank && !r.decision);
  if (!rows.length) return pl ? '<p class="xs muted ov-next-done">Every shortlisted option has a decision.</p>' : '';
  const t = (r) => (r.closes_at ? Date.parse(r.closes_at) : Infinity);
  const next = rows.sort((a, b) => t(a) - t(b) || a.shortlist_rank - b.shortlist_rank).slice(0, 6);
  return `<div class="ov-next"><div class="ov-next-h"><span class="overline">Next to decide</span><span class="xs muted">Undecided on the shortlist, closing soonest first</span></div>
    <ul>${next.map((r) => `<li><a href="${href('pipeline', r.id)}"><span class="ov-next-rank num" title="Shortlist rank ${r.shortlist_rank}">#${r.shortlist_rank}</span><span class="ov-next-t truncate">${esc(r.title)}</span><span class="ov-next-c xs ${r.closes_at && t(r) - Date.now() < 14 * 864e5 ? 'is-soon' : 'muted'}">${r.closes_at ? `closes ${esc(relTime(r.closes_at))}` : 'no deadline'}</span>${icon('chevronRight')}</a></li>`).join('')}</ul></div>`;
}

function moneyRow(label, value, w, sub, to, soft = false, committed = false, budget = null) {
  const over = budget && value > budget;
  // Over budget: the bar is drawn against the ask, with the share above the budget in amber.
  const meter = over
    ? `<div class="meter is-over" title="${esc(`${money(value - budget)} above your ${money(budget)} budget`)}"><span class="${soft ? 'soft' : ''}" style="width:${((100 * budget) / value).toFixed(1)}%"></span><span class="over" style="width:${(100 - (100 * budget) / value).toFixed(1)}%"></span></div>`
    : `<div class="meter"><span class="${soft ? 'soft' : ''}${committed ? ' committed' : ''}" style="width:${w.toFixed(1)}%"></span></div>`;
  return `<a class="ov-mrow" href="${to}"><div class="ov-mrow-top"><span class="k">${esc(label)}</span><span class="v num">${money(value)}</span></div>${meter}<div class="xs ${over ? 'ov-over' : 'muted'}">${esc(sub)}</div></a>`;
}

const SHORT_STANCE = { agree: 'Agree', partly: 'Partly', depart: 'Differ', reject_framing: 'Reject', emphasised: 'Stress' };
function splitHtml(split) {
  if (!split.length) return emptyState({ ic: 'layers', title: 'No close matches', body: 'No open option fits the threat models you confirmed.' });
  const max = Math.max(1, ...split.flatMap((t) => t.steps.map((s) => s.close)));
  return split.map((t) => `<div class="ov-tm">
    <div class="ov-tm-head"><a href="${href('pipeline', null, { template: t.id, view: 'all' })}" class="ov-tm-name">${esc(t.name)}</a>${(state.session?.funder?.templates || []).find((x) => x.id === t.id)?.status === 'inferred_unconfirmed' ? ' <span class="badge outline" title="Suggested by the tool from your words; you did not mark it at the threat-model step. It still counts in fit, at a lower weight than one you mark as fitting (see the ranking settings).">Not marked by you</span>' : ''}<span class="muted xs num">${num(t.close)} close · ${num(t.passing)} pass · ${num(t.shortlist)} shortlisted</span></div>
    ${t.steps.length ? t.steps.map((s) => `<a class="ov-bar" href="${href('pipeline', null, { step: `${t.id}:${s.id}`, view: 'all' })}" title="${esc(`${s.label}: ${s.passing} pass the gate, ${s.close - s.passing} fail`)}">
      <span class="ov-bar-label"><span class="truncate${t.id === 'own-chain' ? ' words' : ''}">${esc(s.label)}</span>${s.state && s.state !== 'unanswered' ? `<span class="stance-tag" title="${esc(stanceLabel(s.state))}">${esc(SHORT_STANCE[s.state] || stanceLabel(s.state))}</span>` : ''}</span>
      <span class="ov-bar-track"><span class="seg-pass" style="width:${(100 * s.passing) / max}%"></span><span class="seg-fail" style="width:${(100 * (s.close - s.passing)) / max}%"></span><span class="ov-bar-val num">${num(s.close)}</span></span>
    </a>`).join('') : '<p class="xs muted">No open option addresses a step in this threat model. <a href="#/gaps">See gaps</a></p>'}
  </div>`).join('');
}

function compareHtml(c) {
  const li = (arr, cls, why) => (arr.length ? `<ul class="ov-cmp-list">${arr.map((x) => `<li><span class="ov-cmp-dot ${cls}"></span><span><a class="ov-cmp-a" href="${href('pipeline', null, { view: cls === 'you' ? 'open' : 'all', iv: x.id })}"><b>${esc(x.name)}</b></a>${x.tool_options ? ` <span class="muted">· ${num(x.tool_options)} shortlisted</span>` : ''}${why && x.why ? `<br><span class="xs muted">${esc(x.why)}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="xs muted">None.</p>');
  return `<section class="card ov-cmp">
    <div class="card-head"><h2>Your first read and the tool</h2><span class="sub">Recorded before any recommendation</span></div>
    <div class="card-body">
      <div class="quote words">${esc(c.first_read.text)}</div>
      ${c.amount_note ? `<p class="xs muted" style="margin-top:6px;padding-left:14px">${esc(c.amount_note)}</p>` : ''}
      <div class="ov-cmp-cols">
        <div><div class="overline">Both</div>${li(c.agree, 'both')}</div>
        <div><div class="overline">Tool adds</div>${li(c.tool_only, 'tool', true)}</div>
        <div><div class="overline">Only you</div>${li(c.funder_only, 'you', true)}</div>
      </div>
      ${c.named.length ? `<div class="ov-named"><div class="overline">Projects you named</div><ul>${c.named.map((n) => `<li><b>${esc(n.title)}</b> <span class="muted">(matched on ${esc(n.matched_on)})</span>: ${esc(n.why)}</li>`).join('')}</ul></div>` : ''}
    </div>
  </section>`;
}

function fresh(label, n, sub, ic, to = null) {
  const inner = `<span class="ov-fresh-ic">${icon(ic)}</span><span><span class="ov-fresh-n num">${num(n)}</span><span class="ov-fresh-l">${esc(label)}</span><span class="xs muted">${esc(sub)}</span></span>`;
  return to ? `<a class="ov-fresh-item" href="${to}">${inner}</a>` : `<div class="ov-fresh-item">${inner}</div>`;
}

// Listings appear on both platforms; the open count has duplicates merged, so say so.
function dupNote(st) {
  const m = st.data.sources?.manifund?.count ?? 0, g = st.data.sources?.grantmaking_ai?.count ?? 0;
  const dup = m + g - st.data.count;
  return `Manifund ${num(m)} and grantmaking.ai ${num(g)}${dup > 0 ? `, ${num(dup)} listed on both counted once` : ''}`;
}

// ---------- before a first read ----------
async function renderWelcome(host) {
  const st = state.status || (await loadStatus());
  const lib = state.library;
  const s = state.session;
  const inProgress = s && !s.first_read && s.turns?.some((t) => t.role === 'funder');
  host.innerHTML = `
  <section class="ov-hero">
    <div class="ov-hero-copy">
      <div class="overline ov-kicker">${icon('sparkle')}For AI safety grantmakers</div>
      <h1>Turn what you believe about AI risk into a sourced funding pipeline.</h1>
      <p>Describe what you want to change and how you think things go wrong. ThesisMap maps your words onto a library of threat models, pushes back where you depart from the standard argument, records your own first read, then ranks every open funding ask by a quality gate first and fit second, with a status and source on every claim.</p>
      <div class="ov-hero-actions">
        ${inProgress ? `<a class="btn primary lg" href="#/thesis">${icon('thesis')}Continue your thesis</a>` : `<button class="btn primary lg" data-new>${icon('plus')}Start a thesis</button>`}
        <button class="btn lg" data-demo>${icon('play')}Play the demo persona</button>
      </div>
      ${inProgress ? `<p class="xs muted" style="margin-top:10px">In progress: ${esc(STAGE_LABEL[s.stage] || s.stage)}. Pipeline, map and portfolio unlock after your first read.</p>` : '<p class="xs muted" style="margin-top:10px">About five minutes in your own words. The demo persona, a fictional funder answering through the same flow, takes about a minute.</p>'}
      <div class="ov-api"><a href="#/data">${icon('plug')}<span>For grantmaking software: the same engine as <code>/api/v1</code> endpoints</span>${icon('arrowRight')}</a></div>
    </div>
    <div class="ov-hero-figs" aria-label="What is behind the conversation">
      <div class="ov-hf"><span class="n num">${num(st.data.count)}</span><span class="l">open funding asks</span><span class="xs muted">${dupNote(st)} · fetched ${esc(relTime(listingsFetchedAt()))}</span></div>
      <div class="ov-hf"><span class="n num">${num(st.library.templates)}</span><span class="l">threat-model templates</span><span class="xs muted">${lib ? esc(lib.templates.map((t) => t.name).join(' · ')) : ''}</span></div>
      <div class="ov-hf"><span class="n num">${num(st.library.interventions)}</span><span class="l">intervention types</span><span class="xs muted">Each step of each threat model lists the work that addresses it</span></div>
    </div>
  </section>
  <section class="ov-how" aria-label="How it works">
    ${[
      ['thesis', 'Thesis', 'Your words, kept verbatim. Matched threat models are labelled as the tool\'s inference.'],
      ['scale', 'Pushback', 'Where you depart from the standard argument, you see who argues it, with the source.'],
      ['lock', 'First read', 'You say what you would fund today. It is locked before any recommendation.'],
      ['shieldCheck', 'Gate, then fit', 'A quality gate first, fit to your thesis second, never merged into one number.'],
      ['decisions', 'Decide and log', 'Fund, maybe or pass, with the tool\'s rank recorded. Export the log.'],
    ].map(([ic, t, d], i) => `<div class="ov-how-step"><span class="ov-how-n">${i + 1}</span><span class="ov-how-ic">${icon(ic)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}
  </section>`;
  host.querySelector('[data-demo]')?.addEventListener('click', () => startDemo());
  host.querySelector('[data-new]')?.addEventListener('click', () => newThesis());
}

