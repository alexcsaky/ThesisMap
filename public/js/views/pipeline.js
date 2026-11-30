// Pipeline: every close match as a resource list. Saved views, filters in the URL, sortable table, stacked cards on phones.
// Gate and fit are always separate columns; the gate comes first.
import { $, $$, esc, money, num, fmtDate, fmtShortDate, relTime, plural, emptyState, fitMeter, gateDots, isGateException, edgeFade, coverageNote, checkName, fitBest } from '../util.js';
import { icon } from '../icons.js';
import { getPipeline, onChange, decide, getOpportunity, state, listingsFetchedAt, filtersInForce } from '../api.js';
import { href, navigate, toast } from '../shell.js';

const DAY = 86400000;
const SOON_DAYS = 14;

// ---------- saved views ----------
const VIEWS = [
  { id: 'shortlist', label: 'Shortlist', sort: ['rank', 'asc'], desc: 'The options the tool ranks highest for your thesis: they pass the quality gate, then fit best.' },
  { id: 'passing', label: 'Passes gate', sort: ['fit', 'desc'], desc: 'Close matches that pass the quality gate, on a record or by exception (a small first ask with little public record), ordered by fit.' },
  { id: 'failed', label: 'Failed gate but close', sort: ['fit', 'desc'], desc: 'Close fits that failed at least one quality-gate check. Not fundable as they stand; worth knowing about.' },
  { id: 'look', label: 'Needs a look', sort: ['fit', 'desc'], desc: `Undecided close matches where something deserves a human check: tool research marked a claim contradicted or only partly supported (not counting records of work the applicant merely cites), the past-delivery record is poor, it closes within ${SOON_DAYS} days, or it is on your shortlist with little public record.` },
  { id: 'decided', label: 'Decided', sort: ['decision', 'desc'], desc: 'Options you have marked Fund, Maybe or Pass. Your latest decision on each is shown.' },
  { id: 'all', label: 'All close', sort: ['fit', 'desc'], desc: 'Every close match for your thesis, whether or not it passes the gate.' },
  { id: 'open', label: 'All open listings', sort: ['fit', 'desc'], desc: 'Every open listing on Manifund and grantmaking.ai, including those below the close-match threshold or excluded by your constraints. Use it to search for something the ranking did not bring forward.' },
];
const VIEW = Object.fromEntries(VIEWS.map((v) => [v.id, v]));

function lookReasons(r, now = Date.now()) {
  if (r.decision) return [];
  const out = [];
  const t = r.research?.tally || {};
  if (t.contradicted) out.push(`${plural(t.contradicted, 'claim')} contradicted`);
  // Partly-supported verdicts that only rest on work the applicant cites are not a reason to look again.
  const partlyOwn = (t['partly supported'] || 0) - (r.research?.cited_only || 0);
  if (partlyOwn > 0) out.push(`${num(partlyOwn)} partly supported`);
  if (r.research?.delivery === 'poor record') out.push('poor delivery record');
  const c = r.closes_at ? Date.parse(r.closes_at) : null;
  if (c && c >= now && c - now <= SOON_DAYS * DAY) out.push(`closes ${relTime(c, now)}`);
  if (r.shortlist_rank && r.gate.little_public_record) out.push('shortlisted with little public record');
  return out;
}
const inView = {
  shortlist: (r) => !!r.shortlist_rank,
  passing: (r) => r.close_match && r.gate.passed,
  failed: (r) => r.close_match && !r.gate.passed,
  look: (r) => r.close_match && lookReasons(r).length > 0,
  decided: (r) => !!r.decision,
  all: (r) => !!r.close_match,
  open: () => true,
};

// ---------- filters ----------
const ASK_BANDS = [
  { id: 'typical', label: (p) => `Minimum within your typical grant${p.typical_grant ? ` (${money(p.typical_grant)})` : ''}`, test: (r, p) => p.typical_grant != null && r.ask_min != null && r.ask_min <= p.typical_grant, needs: (p) => p.typical_grant != null },
  { id: 'lt10k', label: () => 'Under $10k', test: (r) => r.ask_min != null && r.ask_min < 1e4 },
  { id: '10-50k', label: () => '$10k to $50k', test: (r) => r.ask_min != null && r.ask_min >= 1e4 && r.ask_min < 5e4 },
  { id: '50-150k', label: () => '$50k to $150k', test: (r) => r.ask_min != null && r.ask_min >= 5e4 && r.ask_min < 15e4 },
  { id: 'gt150k', label: () => '$150k and over', test: (r) => r.ask_min != null && r.ask_min >= 15e4 },
];
const CLAIM_FILTERS = [
  { id: 'verified', label: 'Has a verified record', test: (r) => r.verified_signals > 0 },
  { id: 'supported', label: 'A claim supported by tool research', test: (r) => (r.research?.tally?.supported || 0) > 0 },
  { id: 'partly', label: 'A claim partly supported', test: (r) => (r.research?.tally?.['partly supported'] || 0) > 0 },
  { id: 'contradicted', label: 'A claim contradicted', test: (r) => (r.research?.tally?.contradicted || 0) > 0 },
  { id: 'unresearched', label: 'Not researched yet', test: (r) => !r.research },
];
const FILTER_KEYS = ['gate', 'template', 'step', 'iv', 'source', 'ask', 'claims', 'q'];

function ivOptions(rows) {
  const n = new Map();
  for (const r of rows) for (const k of r.interventions || []) n.set(k, (n.get(k) || 0) + 1);
  const name = (k) => state.library?.interventionById?.[k]?.name || k;
  return [...n].sort((a, b) => name(a[0]).localeCompare(name(b[0]))).map(([id]) => ({ id, label: name(id) }));
}

function filterDefs(p) {
  const rows = p.rows;
  const templates = new Map();
  const steps = new Map();
  const sources = new Map();
  for (const r of rows) {
    if (r.best) {
      templates.set(r.best.template, r.best.template_name || r.best.template);
      steps.set(`${r.best.template}:${r.best.step}`, { label: r.best.step_label, template: r.best.template, tname: r.best.template_name });
    }
    if (r.private) sources.set('private', 'Your data · local'); else sources.set(r.source, r.source_label || r.source);
  }
  return [
    { key: 'gate', label: 'Gate', options: [{ id: 'pass', label: 'Passes gate' }, { id: 'record', label: 'Passes on a record' }, { id: 'exception', label: 'Passes by exception' }, { id: 'fail', label: 'Fails gate' }] },
    { key: 'template', label: 'Threat model', options: [...templates].map(([id, label]) => ({ id, label })) },
    { key: 'step', label: 'Step', options: [...steps].map(([id, s]) => ({ id, label: s.label, group: s.tname, template: s.template })) },
    { key: 'iv', label: 'Kind of work', options: ivOptions(rows) },
    { key: 'source', label: 'Source', options: [...sources].map(([id, label]) => ({ id, label })) },
    { key: 'ask', label: 'Ask size', options: ASK_BANDS.filter((b) => !b.needs || b.needs(p)).map((b) => ({ id: b.id, label: b.label(p) })) },
    { key: 'claims', label: 'Claims and research', options: CLAIM_FILTERS.map((c) => ({ id: c.id, label: c.label })) },
  ];
}

function applyFilters(rows, f, p) {
  const q = (f.q || '').trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.gate === 'pass' && !r.gate.passed) return false;
    if (f.gate === 'fail' && r.gate.passed) return false;
    if (f.gate === 'record' && (!r.gate.passed || isGateException(r.gate))) return false;
    if (f.gate === 'exception' && !isGateException(r.gate)) return false;
    if (f.template && r.best?.template !== f.template) return false;
    if (f.step && `${r.best?.template}:${r.best?.step}` !== f.step) return false;
    if (f.iv && !(r.interventions || []).includes(f.iv)) return false;
    if (f.source && (f.source === 'private' ? !r.private : r.private || r.source !== f.source)) return false;
    if (f.ask) { const b = ASK_BANDS.find((x) => x.id === f.ask); if (b && !b.test(r, p)) return false; }
    if (f.claims) { const c = CLAIM_FILTERS.find((x) => x.id === f.claims); if (c && !c.test(r)) return false; }
    if (words.length) {
      const hay = [r.title, r.who, r.what, r.source_label, r.best?.step_label, r.best?.template_name, r.best?.intervention_name, ...(r.interventions || []).map((k) => state.library?.interventionById?.[k]?.name || k)].join(' ').toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

// ---------- sorting ----------
const DECISION_ORDER = { fund: 3, maybe: 2, pass: 1 };
const SORTS = {
  rank: (r) => r.shortlist_rank ?? Infinity,
  title: (r) => String(r.title || '').toLowerCase(),
  // Passes on a record, then passes by exception, then fails; fit within each. A view choice: the ranking itself is unchanged.
  gate: (r) => (r.gate.passed ? (isGateException(r.gate) ? 1 : 2) : 0) * 1000 + (r.fit.score || 0) * 100,
  fit: (r) => r.fit.score || 0,
  ask: (r) => r.ask_min ?? -1,
  claims: (r) => r.claims + r.verified_signals * 100,
  closes: (r) => (r.closes_at ? Date.parse(r.closes_at) : Infinity),
  listed: (r) => (r.created_at ? Date.parse(r.created_at) : 0),
  decision: (r) => (r.decision ? DECISION_ORDER[r.decision.decision] * 1e13 + Date.parse(r.decision.at || 0) / 1 : -1),
};
function sortRows(rows, key, dir) {
  const fn = SORTS[key] || SORTS.fit;
  const k = rows.map((r, i) => ({ r, i, v: fn(r) }));
  k.sort((a, b) => {
    let c = a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
    if (dir === 'desc') c = -c;
    // rank: unranked always last whichever way; ties keep server (fit) order
    if (key === 'rank' && (a.v === Infinity) !== (b.v === Infinity)) c = a.v === Infinity ? 1 : -1;
    if (key === 'closes' && (a.v === Infinity) !== (b.v === Infinity)) c = a.v === Infinity ? 1 : -1;
    return c || a.i - b.i;
  });
  return k.map((x) => x.r);
}

const MSORT = [['rank:asc', 'Shortlist rank'], ['fit:desc', 'Fit, highest first'], ['gate:desc', 'Gate: on a record, then by exception'], ['ask:asc', 'Ask, smallest first'], ['ask:desc', 'Ask, largest first'], ['closes:asc', 'Closing soonest'], ['listed:desc', 'Newest listings'], ['claims:desc', 'Most claims and records'], ['decision:desc', 'Decision'], ['title:asc', 'Title, A to Z']];

// ---------- cells ----------
const COLS = [
  { key: 'rank', label: '#', title: 'Shortlist rank', cls: 'c-rank' },
  { key: 'title', label: 'Option', cls: 'c-title' },
  { key: 'gate', label: 'Quality gate', cls: 'c-gate' },
  { key: 'fit', label: 'Fit', cls: 'c-fit', title: 'Fit to your threat models, 0 to 100. Shown separately from the gate.' },
  { key: null, label: 'Addresses', cls: 'c-addr' },
  { key: 'ask', label: 'Ask', cls: 'c-ask num' },
  { key: 'claims', label: 'Claims and research', cls: 'c-claims' },
  { key: 'closes', label: 'Closes', cls: 'c-closes' },
  { key: 'decision', label: 'Decision', cls: 'c-decision' },
];

const askText = (r) => (r.ask_min == null ? '—' : r.ask_ideal && r.ask_ideal !== r.ask_min ? `${money(r.ask_min)}–${money(r.ask_ideal)}` : money(r.ask_min));
const TALLY = [
  ['supported', 'research', 'supported by tool research'],
  ['partly supported', 'partly', 'partly supported'],
  ['contradicted', 'contradicted', 'contradicted'],
  ['not found', 'notfound', 'not found'],
  ['could not check', 'unchecked', 'could not check'],
];
const SHORT = { supported: 'supported', 'partly supported': 'partly', contradicted: 'contradicted', 'not found': 'not found', 'could not check': 'could not check' };
// Tool research as one segmented mini-bar (colour per verdict) and one line of words; the full breakdown is in the title.
function tallyPills(t, citedOnly = 0) {
  if (!t) return '';
  const total = TALLY.reduce((a, [k]) => a + (t[k] || 0), 0);
  if (!total) return '';
  const full = TALLY.filter(([k]) => t[k]).map(([k, , l]) => `${t[k]} ${l}`).join(', ') + (citedOnly ? `; ${citedOnly} of the partly supported rest only on work the applicant cites` : '');
  const bar = TALLY.filter(([k]) => t[k]).map(([k, cls]) => `<i class="pl-seg ${cls}" style="flex-grow:${t[k]}"></i>`).join('');
  const lead = [['supported', 'supported'], ['partly supported', 'partly'], ['contradicted', 'contradicted']].filter(([k]) => t[k]).map(([k, w]) => `${num(t[k])} ${w}`);
  const words = lead.length ? `${lead.join(' · ')} of ${total}` : `0 supported of ${total}`;
  return `<span class="pl-twrap2" title="${esc(`Tool research on ${plural(total, 'claim')}: ${full}`)}" aria-label="${esc(`Tool research on ${plural(total, 'claim')}: ${full}`)}"><span class="pl-segbar" aria-hidden="true">${bar}</span><span class="pl-tw2">${esc(words)}</span></span>`;
}
function decisionBadge(d) {
  if (!d) return '<span class="faint">—</span>';
  const L = { fund: 'Fund', maybe: 'Maybe', pass: 'Pass' }[d.decision] || d.decision;
  return `<span class="pl-dec ${esc(d.decision)}" title="${esc(`Decided ${fmtDate(d.at)}`)}">${esc(L)}${d.amount ? `<span class="amt">${money(d.amount)}</span>` : ''}</span>`;
}
function closesCell(r, now) {
  if (!r.closes_at) return '<span class="faint">No deadline</span>';
  const c = Date.parse(r.closes_at);
  const soon = c >= now && c - now <= SOON_DAYS * DAY;
  const past = c < now;
  return `<span class="pl-close${soon ? ' soon' : ''}${past ? ' past' : ''}" title="${esc(fmtDate(c))}">${soon ? icon('clock') : ''}<span>${esc(fmtShortDate(c))}</span></span><span class="pl-sub">${esc(past ? 'closed' : relTime(c, now))}</span>`;
}

function rowHtml(r, view, from, now, sel = null) {
  const reasons = view === 'look' ? lookReasons(r, now) : [];
  const g = r.gate;
  const gateTitle = g.checks.map((c) => `${checkName(c)}: ${c.result}`).join('\n');
  const research = r.research;
  return `<tr class="pl-row${r.fallback ? ' is-fallback' : ''}" tabindex="0" data-id="${esc(r.id)}" aria-label="${esc(r.title)}">
    <td class="c-rank" data-label="Rank"><input type="checkbox" class="pl-check" data-sel="${esc(r.id)}" aria-label="${esc(`Select ${r.title}`)}"${sel?.has(r.id) ? ' checked' : ''} tabindex="-1">${r.shortlist_rank ? `<span class="pl-rank">${r.shortlist_rank}</span>` : '<span class="faint">—</span>'}</td>
    <td class="c-title">
      <a class="pl-title" href="${esc(href('pipeline', r.id, { from }))}" tabindex="-1">${esc(r.title)}</a>
      <div class="pl-sub pl-who"><span class="truncate">${esc(r.who || 'Applicant not named')}</span><span class="dot-sep" aria-hidden="true">·</span>${r.private ? `<span class="badge private sm">${icon('lock')}your data · local</span>` : `<span class="pl-src">${esc(r.source_label || r.source)}</span>`}${r.also_listed?.length ? `<span class="pl-also" title="${esc(`Also listed on ${r.also_listed.join(', ')}`)}">+${r.also_listed.length}</span>` : ''}</div>
      ${reasons.length ? `<div class="pl-look">${icon('flag')}<span>${esc(reasons.join(' · '))}</span></div>` : ''}
      ${r.excluded ? `<div class="pl-below">${icon('filter')}<span>Excluded by your constraints: ${esc(r.excluded)}</span></div>` : !r.close_match ? `<div class="pl-below">${icon('minus')}<span>Below the close-match threshold for your thesis</span></div>` : ''}
    </td>
    <td class="c-gate" data-label="Quality gate">
      <div class="pl-gate" title="${esc(gateTitle)}">
        ${(() => { const exc = g.passed && g.little_public_record && g.checks.some((c) => c.id === 'track' && c.result === 'pass'); return `<span class="pl-verdict ${exc ? 'exc' : g.passed ? 'pass' : 'fail'}" title="${exc ? 'Passes by exception: a small first ask with no verified record' : ''}">${icon(exc ? 'minus' : g.passed ? 'check' : 'x')}${exc ? 'Exception' : g.passed ? 'Pass' : 'Fail'}</span>`; })()}
        ${gateDots(g.checks.map((c) => (c.id === 'track' && c.result === 'pass' && g.little_public_record ? { ...c, result: 'unknown' } : c)))}
      </div>
      ${r.fallback ? '<span class="badge warn sm pl-fb" title="Possibly low quality, but the only close match">Fallback</span>' : g.little_public_record ? '<span class="pl-sub pl-lpr" title="No verified prior grants, platform funding or endorsements found">Little public record</span>' : g.passed && r.verified_signals === 0 ? '<span class="pl-sub pl-nvr" title="Passes the track-record check without a verified platform record (for example on claims supported by tool research); open the option for the evidence">No verified record</span>' : ''}
    </td>
    <td class="c-fit" data-label="Fit">${fitMeter(r.fit.score)}</td>
    <td class="c-addr" data-label="Addresses">${r.best ? `<div class="pl-step clamp-2${r.best.template === 'own-chain' ? ' words' : ''}"${r.best.template === 'own-chain' ? ` title="${esc(r.best.step_label)}"` : ''}>${esc(r.best.step_label)}</div><div class="pl-sub truncate">${esc(r.best.template_name)}</div>${r.best.template !== 'own-chain' && r.best.evidence?.length ? `<div class="pl-kw truncate" title="${esc(`Keyword match: the listing's text contains ${r.best.evidence.join(', ')}`)}">Keywords “${esc(r.best.evidence[0].replace(/^platform tag: /, ''))}”${r.best.evidence.length > 1 ? ` +${r.best.evidence.length - 1}` : ''}</div>` : ''}` : '<span class="faint">No step matched</span>'}</td>
    <td class="c-ask num" data-label="Ask"><span class="pl-ask" title="${esc(r.ask_ideal && r.ask_ideal !== r.ask_min ? `Minimum ${money(r.ask_min)}, ideal ${money(r.ask_ideal)}` : 'Ask')}">${askText(r)}</span><span class="pl-ask-close pl-sub">${r.closes_at ? `closes ${esc(fmtShortDate(r.closes_at))}` : 'no deadline'}</span></td>
    <td class="c-claims" data-label="Claims and research">
      <div class="pl-claims">${r.verified_signals ? `<span class="pl-ver" title="Verified platform records: prior grants, money moved, endorsements">${icon('check')}${num(r.verified_signals)} verified</span>` : '<span class="pl-sub" title="No verified prior grants, platform funding or endorsements">0 verified</span>'}</div>
      <div class="pl-tally">${research ? tallyPills(research.tally, research.cited_only) || '<span class="pl-sub">No checkable claims</span>' : '<span class="pl-sub">Not researched</span>'}</div>
    </td>
    <td class="c-closes" data-label="Closes">${closesCell(r, now)}</td>
    <td class="c-decision" data-label="Decision">${decisionBadge(r.decision)}</td>
  </tr>`;
}

// ---------- CSV ----------
function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function exportCsv(rows, viewId) {
  const head = ['shortlist_rank', 'title', 'who', 'source', 'source_url', 'private', 'gate', 'gate_checks', 'little_public_record', 'fallback', 'fit', 'threat_fit', 'size_fit', 'threat_model', 'step', 'intervention', 'your_stance', 'ask_min', 'ask_ideal', 'claims_by_applicant', 'verified_records', 'research_ran_at', 'supported_by_tool_research', 'partly_supported', 'contradicted', 'not_found', 'could_not_check', 'past_delivery', 'closes_at', 'decision', 'decision_amount', 'decided_at', 'id'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const t = r.research?.tally || {};
    lines.push([
      r.shortlist_rank ?? '', r.title, r.who, r.private ? 'your data (local)' : r.source_label, r.source_url, r.private ? 'yes' : 'no',
      r.gate.passed ? (isGateException(r.gate) ? 'pass by exception' : 'pass') : 'fail', r.gate.checks.map((c) => `${c.label}: ${c.id === 'track' && c.result === 'pass' && isGateException(r.gate) ? 'pass by exception' : c.result}`).join('; '), r.gate.little_public_record ? 'yes' : 'no', r.fallback ? 'yes' : 'no',
      Math.round(r.fit.score * 100), Math.round((r.fit.threat_fit ?? 0) * 100), Math.round((r.fit.size_fit ?? 0) * 100),
      r.best?.template_name, r.best?.step_label, r.best?.intervention_name, r.best?.step_state,
      r.ask_min, r.ask_ideal, r.claims, r.verified_signals,
      r.research?.ran_at, r.research ? t.supported || 0 : '', r.research ? t['partly supported'] || 0 : '', r.research ? t.contradicted || 0 : '', r.research ? t['not found'] || 0 : '', r.research ? t['could not check'] || 0 : '', r.research?.delivery,
      r.closes_at, r.decision?.decision, r.decision?.amount, r.decision?.at, r.id,
    ].map(csvCell).join(','));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `thesismap-pipeline-${viewId}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- popover menu for filters ----------
function closeMenus(root) { $$('.pl-menu', root).forEach((m) => m.remove()); $$('[data-filter][aria-expanded="true"]', root).forEach((b) => b.setAttribute('aria-expanded', 'false')); }
function openMenu(btn, def, current, onPick, root) {
  closeMenus(root);
  btn.setAttribute('aria-expanded', 'true');
  const menu = document.createElement('div');
  menu.className = 'pl-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', def.label);
  let g = null;
  menu.innerHTML = `<div class="pl-menu-head">${esc(def.label)}</div>${def.options.length ? def.options.map((o) => {
    const grp = o.group && o.group !== g ? `<div class="pl-menu-group">${esc((g = o.group))}</div>` : '';
    return `${grp}<button type="button" role="menuitemradio" aria-checked="${o.id === current}" data-v="${esc(o.id)}"><span class="tick">${o.id === current ? icon('check') : ''}</span><span>${esc(o.label)}</span>${o.n != null ? `<span class="pl-menu-n${o.n ? '' : ' zero'}">${num(o.n)}</span>` : ''}</button>`;
  }).join('') : '<div class="pl-menu-group">No options in this list</div>'}${current ? `<div class="pl-menu-sep"></div><button type="button" role="menuitem" data-v=""><span class="tick">${icon('x')}</span><span>Clear ${esc(def.label.toLowerCase())}</span></button>` : ''}`;
  btn.parentElement.appendChild(menu);
  const items = $$('button', menu);
  items.forEach((b) => b.addEventListener('click', () => { closeMenus(root); onPick(b.dataset.v || null); btn.focus(); }));
  menu.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, i - 1)]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(root); btn.focus(); }
    else if (e.key === 'Tab') closeMenus(root);
  });
  (items.find((b) => b.getAttribute('aria-checked') === 'true') || items[0])?.focus();
}

// ---------- render ----------

// ---------- compare drawer: gate, fit and evidence side by side (never merged) ----------
async function openCompare(ids) {
  if (ids.length < 2) return;
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const d = document.createElement('aside'); d.className = 'drawer pl-cmp'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Compare options');
  d.innerHTML = `<div class="drawer-head"><h2>Compare ${ids.length} options</h2><span class="muted small">Gate first, then fit; never one number</span><span class="spacer"></span><button class="btn ghost sm icon" data-close aria-label="Close">${icon('x')}</button></div><div class="drawer-body">${'<div class="skel line"></div>'.repeat(8)}</div>`;
  const prev = document.activeElement;
  const close = (nav) => { scrim.remove(); d.remove(); document.removeEventListener('keydown', onKey, true); removeEventListener('hashchange', onNav); if (!nav) prev?.focus?.(); };
  const onNav = () => close(true); // a link inside the drawer, or the back button, leaves the comparison
  addEventListener('hashchange', onNav);
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  scrim.addEventListener('click', () => close());
  document.addEventListener('keydown', onKey, true);
  document.body.append(scrim, d);
  $('[data-close]', d).addEventListener('click', () => close());
  $('[data-close]', d).focus();
  let items;
  try { items = await Promise.all(ids.map((id) => getOpportunity(id))); }
  catch (e) { $('.drawer-body', d).innerHTML = emptyState({ ic: 'warn', title: 'Could not load the comparison', body: esc(e.message) }); return; }
  const cols = items.map((x) => x);
  const exception = (x) => x.gate.passed && x.gate.little_public_record && x.gate.checks.some((c) => c.id === 'track' && c.result === 'pass');
  const verdict = (x) => (exception(x) ? `<span class="badge warn">${icon('minus')}By exception</span>` : x.gate.passed ? `<span class="badge pass">${icon('check')}Passes</span>` : `<span class="badge fail">${icon('x')}Fails</span>`);
  const checkIc = (r) => ({ pass: 'check', fail: 'x', unknown: 'question', 'n/a': 'minus' }[r] || 'minus');
  const checkIds = [...new Set(cols.flatMap((x) => x.gate.checks.map((c) => c.id)))];
  // One row per check id. Where options got different wordings of the same check (the ask-size check reads
  // differently with and without a verified record), the row says so and each cell carries its own wording.
  const checkLabel = (id) => {
    const labels = [...new Set(cols.flatMap((x) => x.gate.checks).filter((c) => c.id === id).map((c) => c.label))];
    return labels.length > 1 ? 'Ask size against the record' : checkName(cols.flatMap((x) => x.gate.checks).find((c) => c.id === id)) || id;
  };
  const multiLabel = (id) => new Set(cols.flatMap((x) => x.gate.checks).filter((c) => c.id === id).map((c) => c.label)).size > 1;
  const tally = (x) => x.research?.claims?.tally || null;
  const T = [['supported', 'research', 'supported'], ['partly supported', 'partly', 'partly'], ['contradicted', 'contradicted', 'contradicted'], ['not found', 'notfound', 'not found'], ['could not check', 'unchecked', 'could not check']];
  const verifiedN = (x) => { const s = x.opportunity.signals || {}; return [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].filter((v) => v.status === 'verified' && v.kind !== 'origin').length; };
  const row = (label, cells, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const ask = (x) => { const a = x.opportunity.amount || {}; return a.min == null ? '—' : a.ideal && a.ideal !== a.min ? `${money(a.min)}–${money(a.ideal)}` : money(a.min); };
  $('.drawer-body', d).innerHTML = `<div class="table-wrap"><table class="table pl-cmp-table">
    <thead><tr><th></th>${cols.map((x) => `<th scope="col"><a href="${esc(href('pipeline', x.id))}" data-go>${esc(x.opportunity.title)}</a><div class="pl-sub">${esc(x.opportunity.who?.org?.name || x.opportunity.who?.name || '')} · ${esc(x.opportunity.source_label)}${x.shortlist_rank ? ` · #${x.shortlist_rank}` : ''}</div></th>`).join('')}</tr></thead>
    <tbody>
      <tr class="pl-cmp-sec"><th colspan="${cols.length + 1}">${icon('shieldCheck')}Quality gate</th></tr>
      ${row('Verdict', cols.map(verdict))}
      ${checkIds.map((id) => row(esc(checkLabel(id)), cols.map((x) => { const c = x.gate.checks.find((y) => y.id === id); if (!c) return '—'; const exc = id === 'track' && exception(x); return `<span class="pl-cmp-chk ${exc ? 'unknown' : c.result === 'n/a' ? 'na' : c.result}" title="${esc(c.reason)}">${icon(checkIc(c.result))}${esc(exc ? 'by exception' : c.result === 'n/a' ? 'not applicable' : c.result)}</span>${multiLabel(id) ? `<div class="pl-sub">${esc(c.label)}</div>` : ''}${id === 'track' && !exc && c.result === 'pass' && verifiedN(x) === 0 ? '<div class="pl-sub">no verified record</div>' : ''}`; }))).join('')}
      <tr class="pl-cmp-sec"><th colspan="${cols.length + 1}">${icon('target')}Fit to your threat models</th></tr>
      ${row('Fit', cols.map((x) => fitMeter(x.fit.score)))}
      ${row('Addresses', cols.map((x) => { const p = fitBest(x.fit); return p ? `${esc(p.step_label)}<div class="pl-sub">${esc(p.template_name)} · ${esc(p.intervention_name)}</div>` : '—'; }))}
      ${row('Size', cols.map((x) => `<span class="pl-sub">${esc(x.fit.size_reason)}</span>`))}
      <tr class="pl-cmp-sec"><th colspan="${cols.length + 1}">${icon('file')}Evidence</th></tr>
      ${row('Ask', cols.map((x) => `<b class="tnum">${ask(x)}</b>`))}
      ${row('Verified records', cols.map((x) => (verifiedN(x) ? `<span class="badge verified">${icon('check')}${num(verifiedN(x))} verified</span>` : '<span class="pl-sub">None</span>')))}
      ${row('Tool research', cols.map((x) => { const t = tally(x); return t ? T.filter(([k]) => t[k]).map(([k, cls, l]) => `<span class="badge ${cls}">${num(t[k])} ${l}</span>`).join(' ') : '<span class="pl-sub">Not researched</span>'; }))}
      ${row('Closes', cols.map((x) => (x.opportunity.closes_at ? `${esc(fmtDate(x.opportunity.closes_at))}<div class="pl-sub">${esc(relTime(x.opportunity.closes_at))}</div>` : '<span class="muted">No deadline</span>')))}
    </tbody></table></div>
    <p class="pl-sub" style="margin-top:12px">Hover a check for its reason. Verified means a platform record, such as money moved on Manifund; tool research shows whether public evidence supports a claim, and is weaker.</p>`;
  $$('[data-go]', d).forEach((a) => a.addEventListener('click', () => close()));
}

export async function render(host, { query = {} } = {}) {
  const p = await getPipeline();
  if (!p) { host.innerHTML = emptyState({ ic: 'lock', title: 'Record your first read first' }); return; }

  const q = { ...query };
  const VIEW_ALIAS = { pass: 'passing', fail: 'failed', 'needs-a-look': 'look' };
  const askedView = VIEW_ALIAS[q.view] || q.view;
  let viewId = VIEW[askedView] ? askedView : 'shortlist';
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, q[k] || null]));
  let [sortKey, sortDir] = q.sort && SORTS[q.sort] ? [q.sort, q.dir === 'asc' ? 'asc' : 'desc'] : VIEW[viewId].sort;
  const defs = filterDefs(p);
  const c = p.counts;
  const shortlistN = p.rows.filter((r) => r.shortlist_rank).length;
  const now = Date.now();

  host.innerHTML = `
  <div class="page-head pl-head">
    <div class="titles">
      <h1>Pipeline</h1>
      <p class="desc">Every open option close to your thesis. The quality gate comes first; fit is scored separately, and every claim keeps its status and source.</p>
      <div class="pl-counts" aria-label="Pipeline counts">
        <span><b>${num(c.close_matches)}</b> close matches of ${num(c.total)} open</span>
        <span class="sep" aria-hidden="true"></span>
        <span><b>${num(c.passing_close)}</b> pass the gate</span>
        <span class="sep" aria-hidden="true"></span>
        <span><b>${num(shortlistN)}</b> shortlisted</span>
        ${p.data_as_of ? `<span class="sep" aria-hidden="true"></span><span title="${esc(fmtDate(listingsFetchedAt(p.data_as_of)))}">Data fetched ${esc(relTime(listingsFetchedAt(p.data_as_of)))}</span>` : ''}
        ${(() => { const n = p.rows.filter((r) => r.excluded).length; const f = filtersInForce(state.session); return n ? `<span class="sep" aria-hidden="true"></span><a href="${esc(href('pipeline', null, { view: 'open' }))}" class="pl-excl" title="${esc(`Your filters: ${f.join('; ') || 'see the thesis'}. Open “All open listings” to see each excluded option and why.`)}">${icon('filter')}${num(n)} excluded by your filters</a>` : ''; })()}
      </div>
    </div>
    <div class="actions">
      <button class="btn" id="pl-export">${icon('download')}Export CSV</button>
      <a class="btn" id="pl-maplink" href="${esc(href('map'))}">${icon('map')}Open map</a>
    </div>
  </div>
  ${coverageNote(state.session)}
  ${(() => { const na = state.session?.funder?.constraints?.not_applied || []; return na.length ? `<div class="callout info pl-unapplied" role="note">${icon('info')}<div><b>Not applied as a filter:</b> ${na.map((x) => `<span class="quote-inline">${esc(x)}</span>`).join(' ')}. The tool could not turn this into a rule, so the list below does not reflect it. Use <b>Kind of work</b> or <b>Source</b> to leave such options out.</div></div>` : ''; })()}
  ${p.fallback_used ? `<div class="callout warn pl-fallback" role="alert">${icon('warn')}<div><b>No option that fits passed the quality gate.</b> These are the closest fits, flagged: possibly low quality, but the only close match. Read each gate check before acting on one.</div></div>` : ''}
  <div class="card pl-card">
    <div class="tabs pl-tabs" role="tablist" aria-label="Saved views" id="pl-tabs"></div>
    <div class="pl-viewdesc" id="pl-viewdesc"></div>
    <div class="pl-filters" role="toolbar" aria-label="Filters">
      <label class="pl-search">${icon('search')}<span class="sr-only">Search options</span><input type="search" class="input" id="pl-q" placeholder="Search title, applicant, step…" value="${esc(filters.q || '')}" autocomplete="off" spellcheck="false"></label>
      <div class="pl-filter-btns">
        ${defs.map((d) => `<div class="pl-fwrap" data-wrap="${d.key}"><button type="button" class="chip pl-fbtn" data-filter="${d.key}" aria-haspopup="menu" aria-expanded="false"></button><button type="button" class="pl-fclear" data-clear="${d.key}" aria-label="${esc(`Clear ${d.label.toLowerCase()} filter`)}" title="Clear" hidden>${icon('x')}</button></div>`).join('')}
      </div>
      <button type="button" class="btn ghost sm" id="pl-clear" hidden>Clear filters</button>
      <span class="pl-save" id="pl-save" hidden><button type="button" class="btn sm" id="pl-save-btn">${icon('plus')}Save as a view</button></span>
    </div>
    <div class="pl-bulk" id="pl-bulk" hidden role="region" aria-label="Bulk actions">
      <span class="pl-bulk-n" id="pl-bulk-n"></span>
      <span class="pl-bulk-k">Mark as</span>
      <div class="btn-group"><button type="button" class="btn sm" data-bulk="fund">Fund</button><button type="button" class="btn sm" data-bulk="maybe">Maybe</button><button type="button" class="btn sm" data-bulk="pass">Pass</button></div>
      <span class="pl-bulk-note">Logged one by one, with the tool's rank, and no amount.</span>
      <button type="button" class="btn sm" id="pl-compare" title="Compare 2 to 4 selected options side by side">${icon('layers')}Compare</button>
      <button type="button" class="btn ghost sm" id="pl-bulk-clear">Clear selection</button>
    </div>
    <div id="pl-panel" role="tabpanel" aria-labelledby="pl-tab-${viewId}">
      <div class="pl-resultline" id="pl-resultline" aria-live="polite"></div>
      <label class="pl-msort">Sort by <select class="select" id="pl-msort">${MSORT.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <div class="pl-tablewrap">
        <table class="table pl-table" aria-describedby="pl-viewdesc">
          <thead><tr>${COLS.map((col) => `<th class="${col.cls}${col.key ? ' sortable' : ''}" scope="col"${col.key ? ` data-sort="${col.key}"` : ''}${col.title ? ` title="${esc(col.title)}"` : ''}>${col.cls === 'c-rank' ? '<input type="checkbox" class="pl-check" id="pl-check-all" aria-label="Select every option shown">' : ''}${col.key ? `<button type="button" class="pl-sortbtn">${esc(col.label)}<span class="arrow" aria-hidden="true"></span></button>` : esc(col.label)}</th>`).join('')}</tr></thead>
          <tbody id="pl-body"></tbody>
        </table>
      </div>
      <div id="pl-empty"></div>
      <div class="pl-legend" aria-label="Legend">
        <span class="lg"><span class="gate-dots"><i class="pass"></i><i class="fail"></i><i class="unknown"></i><i class="na"></i></span>Gate checks: pass, fail, unknown or passed by exception, not applicable</span>
        <span class="lg"><i class="pl-dot research"></i>supported by tool research</span><span class="lg"><i class="pl-dot partly"></i>partly supported</span><span class="lg"><i class="pl-dot contradicted"></i>contradicted</span>
        <span class="lg"><i class="pl-dot notfound"></i>not found, or could not check</span>
        <span class="lg muted">Verified means a platform record; tool research is weaker evidence.</span>
      </div>
    </div>
  </div>`;

  const body = $('#pl-body', host);
  let shown = [];
  const selected = new Set();
  // Custom saved views live in this browser only (a per-viewer convenience).
  const SAVED_KEY = 'thesismap.pipeline.views';
  const loadSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); } catch { return []; } };
  const storeSaved = (list) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } };
  let saved = loadSaved();
  // A saved view named in the URL (cv) stays selected across a reload, as long as it still exists in this browser.
  let activeCustom = q.cv && saved.some((x) => x.id === q.cv) ? q.cv : null;

  function syncUrl() {
    const qs = { view: viewId, ...filters, ...(activeCustom ? { cv: activeCustom } : {}) };
    const def = VIEW[viewId].sort;
    if (sortKey !== def[0] || sortDir !== def[1]) { qs.sort = sortKey; qs.dir = sortDir; }
    history.replaceState(null, '', href('pipeline', null, qs));
  }
  function activeCount() { return FILTER_KEYS.filter((k) => filters[k]).length; }

  function drawFilters() {
    for (const d of defs) {
      const b = $(`[data-filter="${d.key}"]`, host);
      const v = filters[d.key];
      const opt = d.options.find((o) => o.id === v);
      b.classList.toggle('on', !!v);
      b.parentElement.classList.toggle('on', !!v);
      $(`[data-clear="${d.key}"]`, host).hidden = !v;
      b.innerHTML = v ? `<span class="k">${esc(d.label)}</span><span class="v truncate">${esc(opt ? opt.label : v)}</span>${icon('chevronDown', 'cv')}` : `${icon('plus')}<span>${esc(d.label)}</span>`;
      b.setAttribute('aria-label', v ? `${d.label}: ${opt ? opt.label : v}. Change filter` : `Filter by ${d.label.toLowerCase()}`);
    }
    $('#pl-clear', host).hidden = activeCount() === 0;
    const sv = $('#pl-save', host);
    if (!sv.querySelector('input')) sv.hidden = activeCount() === 0 || !!activeCustom;
  }

  function filterSummary(v) { return FILTER_KEYS.filter((k) => v.filters?.[k]).map((k) => { const d = defs.find((x) => x.key === k); const o = d?.options.find((x) => x.id === v.filters[k]); return `${d ? d.label : 'Search'}: ${o ? o.label : v.filters[k]}`; }).join(' · '); }
  function customCount(v) { return applyFilters(p.rows.filter(inView[v.view] || (() => true)), { ...Object.fromEntries(FILTER_KEYS.map((k) => [k, null])), ...v.filters }, p).length; }
  function drawTabs() {
    const tl = $('#pl-tabs', host);
    const focused = document.activeElement?.closest?.('#pl-tabs [data-tab]')?.dataset.tab;
    tl.innerHTML = VIEWS.map((v) => { const on = !activeCustom && v.id === viewId; return `<button class="tab" role="tab" id="pl-tab-${v.id}" data-tab="${v.id}" data-view="${v.id}" aria-selected="${on}" aria-controls="pl-panel" tabindex="${on ? 0 : -1}" title="${esc(v.desc)}">${esc(v.label)}<span class="count">${num(p.rows.filter(inView[v.id]).length)}</span></button>`; }).join('')
      + (saved.length ? '<span class="pl-tabsep" aria-hidden="true"></span>' : '')
      + saved.map((v) => { const on = activeCustom === v.id; return `<span class="pl-ctab${on ? ' on' : ''}"><button class="tab" role="tab" id="pl-tab-${esc(v.id)}" data-tab="${esc(v.id)}" data-custom="${esc(v.id)}" aria-selected="${on}" aria-controls="pl-panel" tabindex="${on ? 0 : -1}" title="${esc(`${VIEW[v.view]?.label || ''} · ${filterSummary(v)}`)}">${icon('filter')}${esc(v.name)}<span class="count">${num(customCount(v))}</span></button><button type="button" class="pl-ctab-x" data-del="${esc(v.id)}" aria-label="${esc(`Delete the saved view ${v.name}`)}" title="Delete this saved view">${icon('x')}</button></span>`; }).join('');
    const tabs = $$('[data-tab]', tl);
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => (t.dataset.custom ? applyCustom(t.dataset.custom) : setView(t.dataset.view)));
      t.addEventListener('keydown', (e) => {
        let n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); n.click(); $(`[data-tab="${CSS.escape(n.dataset.tab)}"]`, host)?.focus(); }
      });
    });
    $$('[data-del]', tl).forEach((x) => x.addEventListener('click', (e) => { e.stopPropagation(); const v = saved.find((y) => y.id === x.dataset.del); saved = saved.filter((y) => y.id !== x.dataset.del); storeSaved(saved); if (activeCustom === x.dataset.del) activeCustom = null; draw(); toast(`Deleted the saved view “${v?.name || ''}”`); }));
    if (focused) $(`[data-tab="${CSS.escape(focused)}"]`, tl)?.focus();
  }
  function applyCustom(id) {
    const v = saved.find((x) => x.id === id);
    if (!v) return;
    activeCustom = id;
    viewId = VIEW[v.view] ? v.view : 'all';
    for (const k of FILTER_KEYS) filters[k] = v.filters?.[k] || null;
    $('#pl-q', host).value = filters.q || '';
    [sortKey, sortDir] = v.sort && SORTS[v.sort[0]] ? v.sort : VIEW[viewId].sort;
    draw();
  }
  function drawBulk() {
    const bar = $('#pl-bulk', host);
    bar.hidden = selected.size === 0;
    $('#pl-bulk-n', host).textContent = `${num(selected.size)} selected`;
    const all = $('#pl-check-all', host);
    all.checked = shown.length > 0 && shown.every((r) => selected.has(r.id));
    all.indeterminate = selected.size > 0 && !all.checked;
    host.querySelector('.pl-card')?.classList.toggle('is-selecting', selected.size > 0);
    const cmp = $('#pl-compare', host);
    cmp.disabled = selected.size < 2 || selected.size > 4;
    cmp.title = selected.size < 2 ? 'Select 2 to 4 options to compare' : selected.size > 4 ? 'Compare up to 4 at a time' : 'Compare the selected options side by side';
  }

  function draw() {
    const base = p.rows.filter(inView[viewId]);
    const filtered = applyFilters(base, filters, p);
    shown = sortRows(filtered, sortKey, sortDir);
    // On the shortlist, say how many pass on a record and how many by exception, with one-click ways to see them apart.
    const sl = viewId === 'shortlist' && !activeCustom ? p.rows.filter(inView.shortlist) : [];
    const excN = sl.filter((r) => isGateException(r.gate)).length;
    const split = excN ? ` <span class="pl-split">${num(sl.length - excN)} pass on a record, ${num(excN)} by exception (small first asks with little public record): <a href="${esc(href('pipeline', null, { view: 'shortlist', sort: 'gate', dir: 'desc' }))}">record first</a> · <a href="${esc(href('pipeline', null, { view: 'shortlist', gate: 'record' }))}">only on a record</a></span>` : '';
    $('#pl-viewdesc', host).innerHTML = `${icon('info')}<span>${esc(VIEW[viewId].desc)}${split}</span>`;
    drawTabs();
    $('#pl-panel', host).setAttribute('aria-labelledby', `pl-tab-${viewId}`);
    $$('th[data-sort]', host).forEach((th) => {
      const on = th.dataset.sort === sortKey;
      th.setAttribute('aria-sort', on ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      $('.arrow', th).innerHTML = on ? icon(sortDir === 'asc' ? 'chevronUp' : 'chevronDown') : '';
    });
    const ms = $('#pl-msort', host);
    if (![...ms.options].some((o) => o.value === `${sortKey}:${sortDir}`)) ms.add(new Option('Custom (from table)', `${sortKey}:${sortDir}`));
    ms.value = `${sortKey}:${sortDir}`;
    const filteredOut = base.length - filtered.length;
    $('#pl-resultline', host).innerHTML = shown.length
      ? `Showing <b>${num(shown.length)}</b>${filteredOut ? ` of ${num(base.length)}` : ''} ${shown.length === 1 ? 'option' : 'options'}${activeCount() ? ' matching your filters' : ''}`
      : '';
    for (const id of [...selected]) if (!shown.some((r) => r.id === id)) selected.delete(id);
    body.innerHTML = shown.map((r) => rowHtml(r, viewId, viewId, now, selected)).join('');
    drawBulk();
    $('.pl-tablewrap', host).hidden = !shown.length;
    $('.pl-legend', host).hidden = !shown.length;
    let empty = '';
    if (!shown.length) {
      if (base.length && activeCount()) {
        const qOnly = activeCount() === 1 && (filters.q || '').trim();
        empty = qOnly
          ? emptyState({ ic: 'search', title: `No options match “${esc(filters.q.trim())}”`, body: `${esc(plural(base.length, 'option'))} in ${esc(VIEW[viewId].label)}; the search looks at titles, applicants, descriptions, steps and kinds of work. Try another word, or “All open listings” for listings outside your thesis.`, actions: '<button class="btn" data-clear-all>Clear the search</button>' })
          : emptyState({ ic: 'filter', title: 'No options match these filters', body: `${esc(plural(base.length, 'option'))} in ${esc(VIEW[viewId].label)}; none match. Loosen or clear the filters.`, actions: '<button class="btn" data-clear-all>Clear filters</button>' });
      }
      else empty = emptyFor(viewId);
    }
    $('#pl-empty', host).innerHTML = empty;
    $('[data-clear-all]', host)?.addEventListener('click', clearAll);
    $$('[data-go-view]', host).forEach((b) => b.addEventListener('click', () => setView(b.dataset.goView)));
    drawFilters();
    // The map follows the pipeline's filter: a step or threat model opens the map with that node selected.
    const ml = $('#pl-maplink', host);
    const node = filters.step ? `s:${filters.step}` : filters.template ? `t:${filters.template}` : null;
    ml.href = href('map', null, node ? { node } : null);
    ml.lastChild.textContent = node ? 'Show on the map' : 'Open map';
    syncUrl();
    remember();
  }

  function emptyFor(v) {
    const go = (id, label) => `<button class="btn" data-go-view="${id}">${esc(label)}</button>`;
    switch (v) {
      case 'shortlist': return emptyState({ ic: 'pipeline', title: 'Nothing on the shortlist', body: 'No close match passes the quality gate and fits well enough to shortlist.', actions: go('all', 'See all close matches') });
      case 'passing': return emptyState({ ic: 'shield', title: 'No close match passes the gate', body: 'Every option close to your thesis failed at least one quality check. The closest fits are flagged in the other views.', actions: go('failed', 'See failed but close') });
      case 'failed': return emptyState({ ic: 'shieldCheck', title: 'Every close match passes the gate', body: 'There is nothing close to your thesis that failed a quality check.', actions: go('passing', 'See options that pass') });
      case 'look': return emptyState({ ic: 'check', title: 'Nothing needs a look right now', body: esc(VIEW.look.desc), actions: go('shortlist', 'Back to the shortlist') });
      case 'decided': return emptyState({ ic: 'decisions', title: 'No decisions yet', body: 'Open an option and choose Fund, Maybe or Pass. Each decision is logged with the tool’s rank at the time, so you can compare later.', actions: go('shortlist', 'Start with the shortlist') });
      default: return emptyState({ ic: 'pipeline', title: 'No close matches', body: 'Nothing in the open data is close enough to your threat models. The gaps screen shows what is missing.', actions: `<a class="btn" href="${esc(href('gaps'))}">Open gaps</a>` });
    }
  }

  // Keep the ordered list so the detail page can step through exactly what was on screen.
  function remember() {
    try { sessionStorage.setItem('thesismap.pipeline.nav', JSON.stringify({ view: viewId, label: VIEW[viewId].label, ids: shown.map((r) => r.id), query: location.hash.split('?')[1] || '' })); } catch { /* storage unavailable */ }
  }

  function setView(v) {
    if (!VIEW[v] || (v === viewId && !activeCustom)) return;
    activeCustom = null;
    viewId = v;
    [sortKey, sortDir] = VIEW[v].sort;
    draw();
  }
  function setFilter(k, v) {
    filters[k] = v || null;
    activeCustom = null;
    if (k === 'template' && v && filters.step && !filters.step.startsWith(`${v}:`)) filters.step = null;
    draw();
  }
  function clearAll() { activeCustom = null; for (const k of FILTER_KEYS) filters[k] = null; $('#pl-q', host).value = ''; draw(); $('#pl-q', host).focus(); }
  // Remember the row a keyboard user opened, so Back returns focus to it.
  function open(id) { try { sessionStorage.setItem('thesismap.pl.lastRow', id); } catch { /* storage unavailable */ } navigate('pipeline', id, { from: viewId }); }

  // filters
  $$('[data-filter]', host).forEach((b) => {
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-expanded') === 'true') { closeMenus(host); return; }
      const d = defs.find((x) => x.key === b.dataset.filter);
      const base = d.key === 'step' && filters.template ? { ...d, options: d.options.filter((o) => o.template === filters.template) } : d;
      // Each option shows how many rows it would leave, within the current view and the other filters.
      const inThisView = p.rows.filter(inView[viewId] || (() => true));
      const opts = { ...base, options: base.options.map((o) => ({ ...o, n: applyFilters(inThisView, { ...filters, [d.key]: o.id }, p).length })) };
      openMenu(b, opts, filters[d.key], (v) => setFilter(d.key, v), host);
    });
    b.addEventListener('keydown', (e) => { if ((e.key === 'Backspace' || e.key === 'Delete') && filters[b.dataset.filter]) { e.preventDefault(); setFilter(b.dataset.filter, null); } });
  });
  const onDocClick = (e) => { if (!e.target.closest('.pl-fwrap')) closeMenus(host); };
  document.addEventListener('click', onDocClick);
  $$('[data-clear]', host).forEach((x) => x.addEventListener('click', () => { const k = x.dataset.clear; setFilter(k, null); $(`[data-filter="${k}"]`, host).focus(); }));
  const qInput = $('#pl-q', host);
  let qt;
  qInput.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => setFilter('q', qInput.value.trim() || null), 120); });
  qInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && qInput.value) { e.stopPropagation(); qInput.value = ''; setFilter('q', null); } if (e.key === 'ArrowDown') { e.preventDefault(); $('tr[data-id]', body)?.focus(); } });
  $('#pl-clear', host).addEventListener('click', clearAll);

  // sorting
  $$('th[data-sort]', host).forEach((th) => $('button', th).addEventListener('click', () => {
    const k = th.dataset.sort;
    if (k === sortKey) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    else { sortKey = k; sortDir = ['title', 'rank', 'closes'].includes(k) ? 'asc' : 'desc'; }
    draw();
  }));

  $('#pl-msort', host).addEventListener('change', (e) => { [sortKey, sortDir] = e.target.value.split(':'); draw(); });

  // rows: click, Enter, arrows and j/k
  const toggleSel = (id, on) => { if (on) selected.add(id); else selected.delete(id); const cb = $(`.pl-check[data-sel="${CSS.escape(id)}"]`, body); if (cb) cb.checked = on; drawBulk(); };
  body.addEventListener('click', (e) => {
    const cb = e.target.closest('.pl-check');
    if (cb) { e.stopPropagation(); toggleSel(cb.dataset.sel, cb.checked); return; }
    if (e.target.closest('a') && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return;
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    e.preventDefault();
    open(tr.dataset.id);
  });
  body.addEventListener('keydown', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(tr.dataset.id); return; }
    if (e.key === 'x') { e.preventDefault(); toggleSel(tr.dataset.id, !selected.has(tr.dataset.id)); return; }
    let n = null;
    if (e.key === 'ArrowDown' || e.key === 'j') n = tr.nextElementSibling;
    if (e.key === 'ArrowUp' || e.key === 'k') n = tr.previousElementSibling;
    if (e.key === 'ArrowUp' && !tr.previousElementSibling) { e.preventDefault(); qInput.focus(); return; }
    if (e.key === 'Home') n = body.firstElementChild;
    if (e.key === 'End') n = body.lastElementChild;
    if (n) { e.preventDefault(); n.focus(); n.scrollIntoView({ block: 'nearest' }); }
  });

  $('#pl-export', host).addEventListener('click', () => {
    exportCsv(shown, viewId);
    toast(`Exported ${plural(shown.length, 'option')} from ${VIEW[viewId].label} as CSV`);
  });

  $('#pl-check-all', host).addEventListener('click', (e) => { e.stopPropagation(); const on = e.target.checked; shown.forEach((r) => (on ? selected.add(r.id) : selected.delete(r.id))); $$('.pl-check[data-sel]', body).forEach((c) => { c.checked = on; }); drawBulk(); });
  $('#pl-compare', host).addEventListener('click', () => openCompare(shown.filter((r) => selected.has(r.id)).map((r) => r.id)));
  $('#pl-bulk-clear', host).addEventListener('click', () => { selected.clear(); $$('.pl-check[data-sel]', body).forEach((c) => { c.checked = false; }); drawBulk(); });
  $$('[data-bulk]', host).forEach((b) => b.addEventListener('click', async () => {
    const ids = shown.filter((r) => selected.has(r.id)).map((r) => r.id);
    if (!ids.length) return;
    const L = { fund: 'Fund', maybe: 'Maybe', pass: 'Pass' }[b.dataset.bulk];
    $$('[data-bulk]', host).forEach((x) => { x.disabled = true; });
    let done = 0;
    try { for (const id of ids) { await decide(id, b.dataset.bulk, null, 'Bulk action from the pipeline'); done++; } }
    catch (err) { toast(`Stopped after ${done}: ${err.message}`, { kind: 'error' }); }
    $$('[data-bulk]', host).forEach((x) => { x.disabled = false; });
    selected.clear();
    if (done) toast(`Marked ${plural(done, 'option')} as ${L}`);
  }));
  function startSave() {
    const sv = $('#pl-save', host);
    sv.innerHTML = `<input class="input sm" id="pl-save-name" maxlength="40" placeholder="Name this view" aria-label="Name for the saved view"><button type="button" class="btn sm primary" id="pl-save-ok">Save</button><button type="button" class="btn sm ghost" id="pl-save-cancel">Cancel</button>`;
    const inp = $('#pl-save-name', host);
    inp.value = filterSummary({ filters }).slice(0, 40);
    inp.focus(); inp.select();
    const restore = () => { sv.innerHTML = `<button type="button" class="btn sm" id="pl-save-btn">${icon('plus')}Save as a view</button>`; $('#pl-save-btn', host).addEventListener('click', startSave); drawFilters(); };
    const ok = () => {
      const name = inp.value.trim();
      if (!name) { inp.focus(); return; }
      const v = { id: `c${Date.now().toString(36)}`, name, view: viewId, filters: Object.fromEntries(FILTER_KEYS.filter((k) => filters[k]).map((k) => [k, filters[k]])), sort: [sortKey, sortDir] };
      saved = [...saved, v]; storeSaved(saved); activeCustom = v.id;
      restore(); draw();
      toast(`Saved the view “${name}”. It is kept in this browser.`);
    };
    $('#pl-save-ok', host).addEventListener('click', ok);
    $('#pl-save-cancel', host).addEventListener('click', restore);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); restore(); } });
  }
  $('#pl-save-btn', host).addEventListener('click', startSave);

  draw();
  try {
    const last = sessionStorage.getItem('thesismap.pl.lastRow');
    sessionStorage.removeItem('thesismap.pl.lastRow');
    const tr = last && [...host.querySelectorAll('tr[data-id]')].find((x) => x.dataset.id === last);
    if (tr) requestAnimationFrame(() => { tr.focus({ preventScroll: true }); tr.scrollIntoView({ block: 'center' }); });
  } catch { /* storage unavailable */ }

  // Re-draw when a decision is recorded elsewhere (the pipeline cache is cleared by decide()).
  const off = onChange(async (what) => {
    if (what !== 'decision') return;
    try { const np = await getPipeline(); if (np) { p.rows = np.rows; draw(); } } catch { /* keep current rows */ }
  });
  const offFade = edgeFade($('#pl-tabs', host));
  return () => { off(); offFade(); document.removeEventListener('click', onDocClick); clearTimeout(qt); };
}
