// Shared helpers. All applicant and funder text is untrusted: every interpolation goes through esc(),
// every link through link()/safeUrl() (http and https only, opened with noopener noreferrer).
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Application text is stored as Markdown; show "Dr." rather than "Dr\\." (presentation only, words unchanged).
export const unmd = (s) => String(s ?? '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1').replace(/<(https?:\/\/[^>\s]+)>/g, '$1').replace(/\s+-{3,}\s+/g, ' · ').replace(/\\([\\`*_{}\[\]()#+\-.!|>~])/g, '$1');
// Placeholder values some listings carry in place of text.
export const hasText = (s) => s != null && !/^(null|undefined|n\/a)?$/i.test(String(s).trim());
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
export const link = (u, text, cls = '') => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ''}>${esc(text)}</a>` : esc(text));
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const money = (n) => (n == null || isNaN(n) ? '—' : n < 0 ? `−${money(-n)}` : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}m` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
export const moneyFull = (n) => (n == null || isNaN(n) ? '—' : `$${Math.round(n).toLocaleString('en-GB')}`);
export const pct = (x) => (x == null || isNaN(x) ? '—' : `${Math.round(x * 100)}%`);
export const score = (x) => (x == null || isNaN(x) ? '—' : String(Math.round(x * 100)));
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const dateOnly = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const timeOnly = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};

export async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}

let toastTimer = null;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

export const skeleton = (n = 5) => `<div class="skeleton" aria-busy="true" aria-label="Loading">${'<i></i>'.repeat(n)}</div>`;

// ---------- claim statuses (never merge: "verified" is for platform records only) ----------
export const VERDICT_LABEL = { supported: 'supported by tool research', 'partly supported': 'partly supported', contradicted: 'contradicted', 'not found': 'not found', 'could not check': 'could not check' };
const VERDICT_CLASS = { supported: 'researched', 'partly supported': 'partly', contradicted: 'contradicted', 'not found': 'unchecked', 'could not check': 'unchecked' };
export const verdictMark = (v) => `<span class="st ${VERDICT_CLASS[v] || 'unchecked'}" title="Tool research verdict. Never the same as verified.">${esc(VERDICT_LABEL[v] || v)}</span>`;
export const claimedMark = () => '<span class="st claimed" title="Written by the applicant; not checked by the platform">claimed by applicant</span>';
export const statusMark = (status) => (status === 'verified' ? '<span class="st verified" title="Platform record">verified</span>' : status === 'claimed by applicant' ? claimedMark() : `<span class="st src">${esc(status)}</span>`);
export const privMark = () => '<span class="st priv" title="Held only on this machine">your data · local</span>';

export const CHECK_MARK = { pass: '<span class="mark-pass" aria-label="pass">✓</span>', fail: '<span class="mark-fail" aria-label="fail">✕</span>', unknown: '<span class="mark-unknown" aria-label="unknown">?</span>', 'n/a': '<span class="mark-na" aria-label="not applicable">–</span>' };
CHECK_MARK.waived = '<span class="mark-waived" aria-label="passed by waiver">✓</span>';
// The gate passes small asks on the track-record check without a verified record (config: small_ask_without_record_usd).
// Show that as "waived", never as a plain tick, so a pass is not mistaken for a verified record.
export function checkState(c, gate) {
  if (c.id === 'track' && c.result === 'pass' && !(gate?.verified_signals || []).length) return 'waived';
  return c.result;
}
export function checkCounts(gate) {
  const n = { pass: 0, waived: 0, fail: 0, unknown: 0, 'n/a': 0 };
  for (const c of gate.checks) n[checkState(c, gate)] = (n[checkState(c, gate)] || 0) + 1;
  return n;
}
export function checkSummary(gate) {
  const n = checkCounts(gate);
  return [n.pass ? `${n.pass} pass` : '', n.waived ? `${n.waived} waived (small ask)` : '', n.fail ? `${n.fail} fail` : '', n.unknown ? `${n.unknown} unknown` : ''].filter(Boolean).join(' · ');
}
export function pips(checks, gate) {
  return `<span class="pips" aria-hidden="true">${checks.filter((c) => c.result !== 'n/a').map((c) => `<i class="${{ pass: 'p', waived: 'w', fail: 'f', unknown: 'u' }[checkState(c, gate)] || 'n'}"></i>`).join('')}</span>`;
}

// Scroll to an in-page target and move focus there (respects reduced motion).
export function jumpTo(id) {
  const t = document.getElementById(id);
  if (!t) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: t.tagName === 'LI' ? 'center' : 'start' });
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  t.focus({ preventScroll: true });
}

// Diligence result in one vocabulary: passed, passed with waiver (small-ask rule, nothing verified), failed.
export function gateLabel(gate) {
  if (!gate.passed) return { text: 'Failed', short: 'failed', cls: 'fail' };
  if (checkCounts(gate).waived) return { text: 'Passed with waiver', short: 'passed with waiver', cls: 'unknown' };
  // A track record resting only on tool research findings (no platform record) passes, but is not called verified.
  const sig = gate.verified_signals || [];
  if (sig.length && sig.every((x) => /tool research/i.test(x.kind || ''))) return { text: 'Passed on research', short: 'passed on research', cls: 'pass', basis: 'research' };
  return { text: 'Passed', short: 'passed', cls: 'pass' };
}
// Research methods in plain language.
export const METHOD = { rules: 'pattern rules', llm: 'Claude', 'llm+web': 'Claude with web search', 'llm+keywords': 'Claude and keywords', web: 'web search', none: 'not run' };
export const method = (m) => METHOD[m] || String(m || '').replace(/_/g, ' ');

// Decisions as the committee sees them (the stored values stay fund / maybe / pass).
export const DECISION = { fund: 'Fund', maybe: 'Hold', pass: 'Decline' };
export const decisionName = (d) => DECISION[d] || String(d || '');

// Errors in plain language: a dropped connection is not the funder's fault and loses nothing.
export const errText = (e) => (/fetch|network|load failed/i.test(String(e?.message || e)) ? 'The server could not be reached. Check the connection and try again; nothing you entered has been lost.' : String(e?.message || e));

// Scenario labels come from the engine; "Your own chain" is a name, but mid-sentence it reads lower-case.
// Scenario labels come from the engine as "If you are wrong about "<step>" (<threat model>)", whatever the funder's
// position on that step. Shown by stance instead (display only; the stored label is unchanged): a step the funder
// accepted reads "wrong to accept", one they dissented on "wrong to doubt". The stance lookup is registered by
// state.js so this module stays free of application state.
let stanceOf = () => null;
export const setStanceLookup = (fn) => { stanceOf = fn; };
const STANCE_LABEL = {
  agree: (x) => `If you are wrong to accept “${x}” (you concurred with the consensus)`,
  emphasised: (x) => `If you are wrong to stress “${x}”`,
  unanswered: (x) => `If “${x}” does not hold (you gave no view on it)`,
  depart: (x) => `If the consensus view of “${x}” is right after all (you dissented)`,
  partly: (x) => `If the consensus view of “${x}” is right after all (you partly dissented)`,
  reject_framing: (x) => `If you are wrong to reject the framing of “${x}”`,
  amended: (x) => `If you were wrong to accept “${x}” after the challenge (accepted amendment)`,
  own_words: (x) => `If “${x}” does not hold (you answered in your own words; the tool read it as agreement)`,
};
export const scenarioLabel = (l) => {
  const s = String(l || '').replace(/\bIf Your own chain\b/g, 'If your own chain');
  const m = s.match(/^If you are wrong about "(.+)" \((.+)\)$/);
  if (!m) return s;
  const st = stanceOf(m[2], m[1]);
  return STANCE_LABEL[st] ? `${STANCE_LABEL[st](m[1])} (${m[2]})` : s;
};

// Gate reasons come from the engine. When a track-record signal is a claim supported by tool research, it is a
// research finding, not a verified record, so the reason is shown as "track-record signals" (display only).
export const reasonText = (c) => {
  // The small-ask waiver's engine wording points to the back-test as if it supported the waiver; the back-test finds
  // such asks deliver at about the base rate, so the stake, not the evidence, is the reason (display only).
  if (/where first-time teams are given a chance \(see the back-test\)/.test(c.reason || '')) return String(c.reason).replace(/, where first-time teams are given a chance \(see the back-test\)\./, ', so it passes because the stake is small; nothing about the team is verified. In the back-test, asks this small delivered at about the base rate.');
  if (!/tool research/i.test(c.reason || '')) return c.reason;
  const ev = c.evidence || [];
  if (ev.length && ev.every((x) => /tool research/i.test(x.kind || ''))) return String(c.reason).replace(/(\d+) verified signals?:.*$/, (m, n) => `${n} research finding${n === '1' ? '' : 's'}, no verified record: ${n === '1' ? 'a claim' : 'claims'} in the application supported by tool research (see Representations).`);
  return String(c.reason).replace(/(\d+) verified signal(s?):/, '$1 track-record signal$2 (verified records or research findings):');
};

// Engine notes in plain English (display only): ordinals and (s) plurals.
const ord = (n) => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}`; };
export const tidy = (t) => String(t ?? '')
  .replace(/\b(\d+)(?:st|nd|rd|th) percentile/g, (m, n) => `${ord(Number(n))} percentile`)
  .replace(/\b(\d+) ([a-z ]*?\b[a-z]+)\(s\)/gi, (m, n, w) => `${n} ${w}${Number(n) === 1 ? '' : 's'}`);

// Rule-based research marks a claim "partly supported" when the work or page it cites exists but nothing ties it to
// the applicant. That is a reference found, not support for what the applicant says about themselves, so the screens
// count it apart (display only; the stored verdict is unchanged).
export const refOnly = (c) => c?.verdict === 'partly supported' && /does not clearly name the applicant|its content was not checked/.test(c.reason || '');
export const refOnlyCount = (R) => (R?.claims?.claims || []).filter(refOnly).length;

// A fit path that rests only on generic words ("benchmark", "evals") or the applicant's own platform tags, with no
// structured reading of the application behind it: the match is weak, whatever its score (display only; the engine's
// ranking is unchanged).
const GENERIC = new Set(['benchmark', 'benchmarks', 'eval', 'evals', 'evaluation', 'evaluations']);
export const weakMatch = (p) => !!p && p.intervention !== 'structure' && !p.structure && (p.evidence || []).length > 0
  && (p.evidence || []).every((w) => GENERIC.has(String(w).toLowerCase()) || /^platform tag:/i.test(String(w)));

// Positions in an allocation that rest on no verified record: passed by the small-ask waiver, or on tool research only.
export function unverifiedShare(pf, shortlist) {
  const items = (pf?.items || []).filter((i) => { const it = shortlist.find((y) => y.id === i.id); const g = it && gateLabel(it.gate); return g && (g.cls === 'unknown' || g.basis === 'research'); });
  return { n: items.length, amount: items.reduce((a, i) => a + i.amount, 0) };
}

// Below the smallest grant the funder said they make ("$15k to $100k"): stated as a fact beside the amount; the fit
// score is the engine's and is unchanged.
export const belowTicket = (amount, funder) => { const lo = funder?.money?.typical_grant?.low; return !!(lo && amount && amount < lo); };
