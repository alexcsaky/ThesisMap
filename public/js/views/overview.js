// Overview: the home screen. Before a first read, an invitation; after, this funder's pipeline in figures.
// Every figure comes from /api/sessions/:id/overview, /results or /api/status; each tile links to the list behind it.
import { esc, money, num, plural, fmtDateTime, fmtDate, relTime, gateBadge, fitMeter, stanceLabel, DECISION, emptyState, coverageNote } from '../util.js';
import { icon } from '../icons.js';
import { api, state, hasFirstRead, getOverview, getResults, getPipeline, loadStatus, loadStatusSafe, listingsFetchedAt } from '../api.js';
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
// Shown as compact chips (a tool inference); the full sentence is on hover.
function cruxImpact(s, cfg) {
  const w = cfg?.fit?.step_weight || {};
  const lib = state.library?.templateById || {};
  const CHIP_STANCE = { depart: 'Differs', partly: 'Partly', reject_framing: 'Rejects', emphasised: 'Stresses' };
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
  const tip = (x) => `You ${WORD[x.stance]} “${x.label}”: options resting on this step count ${x.w}× in fit${x.w < 1 ? ', whichever way your reason points' : ''}`;
  return `<div class="ov-impact" title="Your positions reshape the ranking">
    <span class="inference-label">${icon('sparkle')}Tool inference</span>
    ${items.map((x) => `<span class="ov-chip ${x.w < 1 ? 'is-down' : 'is-up'}" title="${esc(tip(x))}"><span class="badge outline sm">${esc(CHIP_STANCE[x.stance] || x.stance)}</span><span class="truncate">${esc(x.label)}</span><b class="num">Weight ×${x.w}</b></span>`).join('')}
  </div>`;
}

// The three terms a first-time viewer meets on the funnel, each defined once on hover or tap (dotted underline).
const DEFS = {
  'Close matches': 'Open asks whose fit to your thesis is above the close-match threshold.',
  'Pass gate': 'Pass the quality gate: a specified ask, in proportion to verified funding, and a track record. Checked before fit.',
  'by exception': 'A small first ask (up to the exception cap) passes the track-record check without a verified record. Always marked, never silent.',
};
const term = (t, shown = t) => `<span class="ov-term" title="${esc(DEFS[t])}">${esc(shown)}</span>`;
const gateKey = (sp) => `<span class="ov-gkey"><span class="rec">${icon('check')}${num(sp.rec)} pass on record</span><span class="exc">${icon('minus')}${num(sp.exc)} pass ${term('by exception')}</span></span>${sp.fail != null ? `<span class="ov-gfail">${icon('x')}${num(sp.fail)} fail</span>` : ''}`;

function page(ov, res, pl, cfg) {
  const c = ov.counts;
  const s = state.session;
  const m = ov.money;
  const d = ov.decisions;
  const f = ov.freshness;
  const rows = pl?.rows || null;
  const excClose = rows ? rows.filter((r) => r.close_match && isExc(r)).length : null;
  const sl = rows ? rows.filter((r) => r.shortlist_rank) : [];
  const excSl = sl.filter(isExc).length;
  const funnel = [
    { label: 'Open asks', value: c.total, title: `${dupNote(state.status)} · fetched ${relTime(listingsFetchedAt(ov.data_as_of))}`, to: href('pipeline', null, { view: 'all' }), ic: 'layers' },
    { label: 'Close matches', value: c.close_matches, title: `Fit your threat models${c.excluded ? ` · ${c.excluded} excluded by your constraints` : ''}`, to: href('pipeline', null, { view: 'all' }), ic: 'target' },
    { label: 'Pass gate', value: c.passing_close, title: excClose != null ? `${num(c.passing_close - excClose)} pass on a record, ${num(excClose)} by exception (small first asks with no record), ${num(c.gate_failed_close)} fail` : `${num(c.gate_failed_close)} close matches fail the gate`, to: href('pipeline', null, { view: 'passing' }), ic: 'shieldCheck',
      split: excClose != null && c.close_matches ? { rec: c.passing_close - excClose, exc: excClose, fail: c.gate_failed_close } : null },
    { label: 'Shortlisted', value: c.shortlist, title: ov.fallback_used ? 'Fallback: nothing that fits passed the gate, so the closest fits are shown, flagged' : `Highest fit among those passing${excSl ? `: ${num(sl.length - excSl)} on a record, ${num(excSl)} by exception` : ''}`, to: href('pipeline', null, { view: 'shortlist' }), ic: 'flag', hero: true,
      split: !ov.fallback_used && excSl ? { rec: sl.length - excSl, exc: excSl, fail: null } : null, fallback: ov.fallback_used },
  ];
  const budget = m.budget;

  return `
  <div class="page-head">
    <div class="titles ov-titles"><h1>Overview</h1><span class="ov-locked" title="${esc(`First read locked ${fmtDate(s.first_read.at)}`)}">${icon('lock')}First read locked</span></div>
    <div class="actions"><button class="btn" data-report title="Markdown report for a funding committee">${icon('file')}Thesis report</button><a class="btn" href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json" title="Export the decision log (JSON)">${icon('download')}Export log</a><a class="btn primary" href="#/pipeline?view=shortlist">${icon('pipeline')}Open shortlist</a></div>
  </div>

  ${coverageNote(s)}
  ${ov.fallback_used ? `<div class="callout warn ov-fallback">${icon('warn')}<div><b>Nothing that fits passed the gate.</b> Closest fits shown: possibly low quality, but the only close match.</div></div>` : ''}

  <section class="ov-funnel" aria-label="From open asks to your shortlist">
    ${funnel.map((x, i) => `<a class="kpi ov-step${x.hero ? ' is-hero' : ''}" href="${x.to}" title="${esc(x.title)}">
      <span class="label">${icon(x.ic)}${DEFS[x.label] ? term(x.label) : esc(x.label)}${x.fallback ? ' <span class="badge warn">Fallback</span>' : ''}</span>
      <span class="figure">${num(x.value)}</span>
      ${x.split ? `<span class="ov-gsplit" role="img" aria-label="${esc(x.title)}"><i class="rec" style="flex-grow:${x.split.rec}"></i><i class="exc" style="flex-grow:${x.split.exc}"></i></span>${gateKey(x.split)}` : ''}
      ${i < funnel.length - 1 ? `<span class="ov-arrow" aria-hidden="true">${icon('chevronRight')}</span>` : ''}
      ${icon('arrowRight', 'go')}
    </a>`).join('')}
  </section>

  <div class="ov-grid">
    <section class="card ov-money">
      <div class="card-head"><h2>Asks against budget</h2></div>
      <div class="card-body">
        ${budget ? budgetChart([
          { k: 'Shortlist, min asks', v: m.shortlist_min_ask, to: href('pipeline', null, { view: 'shortlist' }), t: `Minimum asks of the ${plural(c.shortlist, 'shortlisted option')}` },
          { k: 'Shortlist, ideal asks', v: m.shortlist_ideal_ask, to: href('pipeline', null, { view: 'shortlist' }), soft: true, t: 'Ideal asks of the shortlist' },
          { k: 'All passing, min asks', v: m.passing_min_ask, to: href('pipeline', null, { view: 'passing' }), soft: true, t: `Minimum asks of all ${plural(c.passing_close, 'gate-passing close match', 'gate-passing close matches')}` },
          { k: 'Committed', v: m.committed, to: href('decisions'), committed: true, t: d.fund ? `Your fund decisions: ${plural(d.fund, 'grant')}` : 'No fund decisions yet' },
        ], budget, m.typical_grant) : `<p class="muted small">No budget given.</p>`}
      </div>
    </section>

    <section class="card ov-decisions">
      <div class="card-head"><h2>Decisions</h2><a class="btn ghost sm" style="margin-left:auto" href="#/decisions">Open log ${icon('arrowRight')}</a></div>
      <div class="card-body">
        <div class="ov-dec-figs">
          ${['fund', 'maybe', 'pass'].map((k) => `<div class="ov-dec-fig"><span class="n">${num(d[k])}</span><span class="badge ${DECISION[k].cls}">${DECISION[k].label}</span></div>`).join('')}
          <a class="ov-dec-fig is-out" href="#/pipeline?view=shortlist" title="Shortlisted options with no decision yet"><span class="n">${num(d.shortlist_outstanding)}</span><span class="badge outline">Undecided</span></a>
        </div>
        ${d.recent.length ? `<ul class="ov-recent">${d.recent.map((r) => `<li><span class="badge ${DECISION[r.decision]?.cls || 'neutral'}">${esc(DECISION[r.decision]?.label || r.decision)}</span><a class="truncate" href="${href('pipeline', r.opportunity_id)}">${esc(r.title)}</a><span class="num muted">${r.amount ? money(r.amount) : ''}</span><span class="xs faint">${esc(relTime(r.at))}</span></li>`).join('')}</ul>`
          : ''}
        ${nextUp(pl)}
      </div>
    </section>
  </div>

  <section class="card ov-split">
    <div class="card-head"><h2 title="Each option counted once, at the step its fit rests on">Close matches by step</h2>
      <span class="ov-legend"><span><i class="lg pass" aria-hidden="true"></i>Pass</span><span><i class="lg fail" aria-hidden="true"></i>Fail</span></span></div>
    <div class="card-body ov-split-body">${cruxImpact(state.session, cfg)}${splitHtml(ov.split)}</div>
  </section>

  <div class="ov-grid">
    ${res?.comparison ? compareHtml(res.comparison) : ''}
    <section class="card ov-top">
      <div class="card-head"><h2>Top of shortlist</h2><a class="btn ghost sm" style="margin-left:auto" href="#/pipeline?view=shortlist">All ${num(c.shortlist)} ${icon('arrowRight')}</a></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th class="num">#</th><th>Option</th>${ov.fallback_used ? '<th>Gate</th>' : ''}<th class="num">Min ask</th><th>Fit</th></tr></thead>
        <tbody>${ov.top.map((t) => `<tr class="clickable" data-href="${href('pipeline', t.id)}"${t.best ? ` title="${esc(`${t.best.intervention_name} · ${t.best.step_label}`)}"` : ''}><td class="num muted">${t.rank}</td><td><a class="title-cell clamp-2" href="${href('pipeline', t.id)}">${esc(t.title)}</a>${(pl?.rows || []).some((r) => r.id === t.id && isExc(r)) ? `<span class="badge warn ov-exc" title="Passes by exception: a small first ask with no verified record">${icon('minus')}Exception</span>` : ''}</td>${ov.fallback_used ? `<td>${gateBadge(t.gate_passed)}</td>` : ''}<td class="num">${money(t.ask_min)}</td><td>${fitMeter(t.fit)}</td></tr>`).join('')}</tbody>
      </table></div>
    </section>
  </div>

  <section class="card ov-fresh">
    <div class="card-head"><h2>Data freshness</h2><span class="sub" title="${esc(`Listings fetched ${fmtDateTime(listingsFetchedAt(ov.data_as_of))}`)}">Fetched ${esc(relTime(listingsFetchedAt(ov.data_as_of)))}</span></div>
    <div class="card-body ov-fresh-grid">
      ${fresh('New', f.listed_last_14_days_before_fetch, `Of your ${num(c.close_matches)} close matches, listed in the 14 days before the fetch`, 'clock', href('pipeline', null, { view: 'all', sort: 'listed', dir: 'desc' }))}
      ${fresh('Closing soon', f.closing_next_14_days, 'Close matches with a deadline in the next 14 days', 'flag', href('pipeline', null, { view: 'all', sort: 'closes', dir: 'asc' }))}
      ${fresh('Closed', f.closed_since_fetch, 'Deadlines passed since the fetch; check before funding', 'warn')}
      ${fresh('Researched', f.researched, `Of ${num(c.close_matches)} close matches${f.researched_with_claude ? `; ${f.researched_with_claude} in an earlier run with Claude, the rest rule-based` : '; rule-based, without Claude'}`, 'sparkle')}
    </div>
  </section>`;
}

// Asks against the budget: one shared scale, the budget as a marked line, the part above it hatched in amber.
function budgetChart(rows, budget, typical) {
  const S = Math.max(budget, ...rows.map((r) => r.v || 0)) || 1;
  const bx = (100 * budget) / S;
  return `<div class="ov-bud" style="--bx:${bx.toFixed(2)}%">
    <div class="ov-brow ov-bud-head" aria-hidden="true"><span></span><span class="ov-btrack"><span class="ov-bmark${bx < 45 ? ' is-left' : ''}">Budget ${esc(money(budget))}</span></span><span></span></div>
    ${rows.map((r) => {
      const over = r.v > budget;
      const w = (100 * Math.min(r.v || 0, budget)) / S;
      const tip = `${r.t}: ${money(r.v)}${over ? `, ${money(r.v - budget)} over budget` : budget ? `, ${Math.round((100 * (r.v || 0)) / budget)}% of budget` : ''}${typical ? ` · typical grant ${money(typical)}` : ''}`;
      return `<a class="ov-brow${over ? ' is-over' : ''}" href="${r.to}" title="${esc(tip)}">
        <span class="k">${esc(r.k)}</span>
        <span class="ov-btrack"><span class="in${r.soft ? ' soft' : ''}${r.committed ? ' committed' : ''}" style="width:${w.toFixed(2)}%"></span>${over ? `<span class="over" style="width:${((100 * (r.v - budget)) / S).toFixed(2)}%"></span>` : ''}<i class="ov-bline" aria-hidden="true"></i></span>
        <span class="v num">${money(r.v)}${over ? `<span class="ov-overv">${icon('warn')}+${money(r.v - budget)}</span>` : ''}</span>
      </a>`;
    }).join('')}
  </div>`;
}

// Just after the first read locks: count the funnel up from zero, once.
function arrival(host) {
  let just = null;
  try { just = sessionStorage.getItem('thesismap.justLocked'); if (just) sessionStorage.removeItem('thesismap.justLocked'); } catch { just = null; }
  if (!just || just !== state.session?.id) return;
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

// What needs attention: undecided shortlist options, the ones closing soonest first.
function nextUp(pl) {
  const rows = (pl?.rows || []).filter((r) => r.shortlist_rank && !r.decision);
  if (!rows.length) return pl ? `<p class="xs muted ov-next-done">${icon('check')}All decided</p>` : '';
  const t = (r) => (r.closes_at ? Date.parse(r.closes_at) : Infinity);
  const next = rows.sort((a, b) => t(a) - t(b) || a.shortlist_rank - b.shortlist_rank).slice(0, 6);
  return `<div class="ov-next"><div class="ov-next-hd"><h3 class="ov-next-h" title="Undecided on the shortlist, closing soonest first">Next to decide</h3><span class="ov-next-cl" aria-hidden="true">Closes in</span></div>
    <ul>${next.map((r) => `<li><a href="${href('pipeline', r.id)}"><span class="ov-next-rank num" title="Shortlist rank ${r.shortlist_rank}">#${r.shortlist_rank}</span><span class="ov-next-t truncate" data-content>${esc(r.title)}</span><span class="ov-next-c xs ${r.closes_at && t(r) - Date.now() < 14 * 864e5 ? 'is-soon' : 'muted'}" title="${esc(r.closes_at ? `Closes ${fmtDate(r.closes_at)}` : 'No deadline')}">${icon('clock')}${r.closes_at ? esc(relTime(r.closes_at).replace(/^in /, '')) : '—'}</span>${icon('chevronRight')}</a></li>`).join('')}</ul></div>`;
}

const SHORT_STANCE = { agree: 'Agree', partly: 'Partly', depart: 'Differ', reject_framing: 'Reject', emphasised: 'Stress' };
function splitHtml(split) {
  if (!split.length) return emptyState({ ic: 'layers', title: 'No close matches', body: 'Revisit your threat models on the Thesis page.' });
  const max = Math.max(1, ...split.flatMap((t) => t.steps.map((s) => s.close)));
  return split.map((t) => `<div class="ov-tm">
    <div class="ov-tm-head"><a href="${href('pipeline', null, { template: t.id, view: 'all' })}" class="ov-tm-name">${esc(t.name)}</a>${(state.session?.funder?.templates || []).find((x) => x.id === t.id)?.status === 'inferred_unconfirmed' ? ' <span class="badge outline" title="Suggested by the tool from your words; you did not mark it at the threat-model step. It still counts in fit, at a lower weight.">Not marked</span>' : ''}<span class="muted xs num ov-tm-figs" title="Close matches · pass the gate · shortlisted"><span>${num(t.close)} close</span><span>${num(t.passing)} pass</span><span>${num(t.shortlist)} shortlisted</span></span></div>
    ${t.steps.length ? t.steps.map((s) => `<a class="ov-bar" href="${href('pipeline', null, { step: `${t.id}:${s.id}`, view: 'all' })}" title="${esc(`${s.label}: ${s.passing} pass the gate, ${s.close - s.passing} fail`)}">
      <span class="ov-bar-label"><span class="truncate"${t.id === 'own-chain' ? ' data-content' : ''}>${esc(s.label)}</span>${s.state && s.state !== 'unanswered' ? `<span class="stance-tag" title="${esc(stanceLabel(s.state))}">${esc(SHORT_STANCE[s.state] || stanceLabel(s.state))}</span>` : ''}</span>
      <span class="ov-bar-track"><span class="seg-pass" style="width:${(100 * s.passing) / max}%"></span><span class="seg-fail" style="width:${(100 * (s.close - s.passing)) / max}%"></span><span class="ov-bar-val num">${num(s.close)}</span></span>
    </a>`).join('') : '<p class="xs muted">No open option here. <a href="#/gaps">Open gaps</a></p>'}
  </div>`).join('');
}

function compareHtml(c) {
  const li = (arr, cls, why) => (arr.length ? `<ul class="ov-cmp-list">${arr.map((x) => `<li${why && x.why ? ` title="${esc(x.why)}"` : ''}><span class="ov-cmp-dot ${cls}"></span><a class="ov-cmp-a" href="${href('pipeline', null, { view: cls === 'you' ? 'open' : 'all', iv: x.id })}">${esc(x.name)}</a>${x.tool_options ? `<span class="ov-cmp-n num" title="${esc(plural(x.tool_options, 'option'))} shortlisted">${num(x.tool_options)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="xs faint">—</p>');
  return `<section class="card ov-cmp">
    <div class="card-head"><h2>First read and tool</h2><span class="ov-locked" title="Recorded before any recommendation">${icon('lock')}Locked</span></div>
    <div class="card-body">
      <div class="quote words">${esc(c.first_read.text)}</div>
      ${c.amount_note ? `<span class="ov-amt-note" role="img" tabindex="0" aria-label="${esc(c.amount_note)}" title="${esc(c.amount_note)}">${icon('info')}</span>` : ''}
      <div class="ov-cmp-cols">
        <div><h3 class="ov-cmp-h"><span class="ov-cmp-dot both"></span>Both</h3>${li(c.agree, 'both')}</div>
        <div><h3 class="ov-cmp-h"><span class="ov-cmp-dot tool"></span>Tool adds</h3>${li(c.tool_only, 'tool', true)}</div>
        <div><h3 class="ov-cmp-h"><span class="ov-cmp-dot you"></span>Only you</h3>${li(c.funder_only, 'you', true)}</div>
      </div>
      ${c.named.length ? `<div class="ov-named"><h3 class="ov-cmp-h">You named</h3><ul>${c.named.map((n) => `<li title="${esc(`Matched on ${n.matched_on}: ${n.why}`)}"><b data-content>${esc(n.title)}</b></li>`).join('')}</ul></div>` : ''}
    </div>
  </section>`;
}

function fresh(label, n, sub, ic, to = null) {
  const inner = `<span class="ov-fresh-ic">${icon(ic)}</span><span><span class="ov-fresh-n num">${num(n)}</span><span class="ov-fresh-l">${esc(label)}</span></span>`;
  return to ? `<a class="ov-fresh-item" href="${to}" title="${esc(sub)}">${inner}</a>` : `<div class="ov-fresh-item" title="${esc(sub)}">${inner}</div>`;
}

// Listings appear on both platforms; the open count has duplicates merged, so say so.
function dupNote(st) {
  if (!st?.data || st.unavailable) return 'Duplicates merged';
  const m = st.data.sources?.manifund?.count ?? 0, g = st.data.sources?.grantmaking_ai?.count ?? 0;
  const dup = m + g - st.data.count;
  return `Manifund ${num(m)} and grantmaking.ai ${num(g)}${dup > 0 ? `, ${num(dup)} listed on both counted once` : ''}`;
}

// ---------- before a first read ----------
async function renderWelcome(host) {
  const st = await loadStatusSafe();
  const lib = state.library;
  const s = state.session;
  const inProgress = s && !s.first_read && s.turns?.some((t) => t.role === 'funder');
  const steps = [
    ['thesis', 'Thesis', 'Your words, kept verbatim; matched threat models labelled as tool inference'],
    ['scale', 'Pushback', 'Where you depart from the standard argument: who argues it, with the source'],
    ['lock', 'First read', 'What you would fund today, locked before any recommendation'],
    ['shieldCheck', 'Gate, then fit', 'A quality gate first, fit to your thesis second, never one number'],
    ['decisions', 'Decide', 'Fund, maybe or pass, with the tool\'s rank recorded'],
  ];
  host.innerHTML = `
  <section class="ov-hero">
    <div class="ov-hero-copy">
      <h1>Map your view of AI risk to open funding asks</h1>
      <div class="ov-hero-actions">
        ${inProgress ? `<a class="btn primary lg" href="#/thesis">${icon('thesis')}Continue thesis</a>` : `<button class="btn primary lg" data-new title="About five minutes, in your own words">${icon('plus')}Start a thesis</button>`}
        <button class="btn lg" data-demo title="A fictional funder answering through the same flow; about a minute">${icon('play')}Play demo persona</button>
        ${inProgress ? `<span class="ov-stage" title="Pipeline, map and portfolio open after your first read">${icon('clock')}${esc(STAGE_LABEL[s.stage] || s.stage)}</span>` : ''}
      </div>
      <ol class="ov-how" aria-label="Steps">
        ${steps.map(([ic, t, d]) => `<li title="${esc(d)}">${icon(ic)}<span>${esc(t)}</span></li>`).join('')}
      </ol>
    </div>
    <div class="ov-hero-figs">
      <div class="ov-hf" title="${esc(`${dupNote(st)} · fetched ${relTime(listingsFetchedAt())}`)}"><span class="n num">${num(st.data.count)}</span><span class="l">Open asks</span></div>
      <div class="ov-hf" title="${esc(lib ? lib.templates.map((t) => t.name).join(' · ') : '')}"><span class="n num">${num(st.library.templates)}</span><span class="l">Threat models</span></div>
      <div class="ov-hf" title="Each step of each threat model lists the work that addresses it"><span class="n num">${num(st.library.interventions)}</span><span class="l">Intervention types</span></div>
      <a class="ov-hf ov-api" href="#/data" title="The same engine as endpoints for grantmaking software"><span class="n ov-api-ic">${icon('plug')}</span><span class="l">Integration API${icon('arrowRight')}</span></a>
    </div>
  </section>`;
  host.querySelector('[data-demo]')?.addEventListener('click', () => startDemo());
  host.querySelector('[data-new]')?.addEventListener('click', () => newThesis());
}
