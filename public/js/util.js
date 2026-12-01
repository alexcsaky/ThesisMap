// Shared helpers. All applicant and funder text is untrusted: interpolate it only through esc(), links only through link()/safeUrl().
import { icon } from './icons.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : null);
export const link = (u, text, cls = '') => (safeUrl(u) ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ''}>${esc(text)}</a>` : esc(text));
/** A small "source ↗" link; renders nothing when the URL is unsafe or missing. */
export const srcLink = (u, text = 'Source') => (safeUrl(u) ? `<a class="src-link" href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(text)}${icon('external')}</a>` : '');

export const money = (n) => (n == null || isNaN(n) ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}m` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
export const moneyFull = (n) => (n == null || isNaN(n) ? '—' : `$${Math.round(n).toLocaleString('en-GB')}`);
export const num = (n) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-GB'));
export const pct = (x, digits = 0) => (x == null || isNaN(x) ? '—' : `${(x * 100).toFixed(digits)}%`);
export const fit100 = (x) => (x == null ? '—' : Math.round(x * 100));

const D = (v) => (v instanceof Date ? v : new Date(v));
export const fmtDate = (v) => (v ? D(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtShortDate = (v) => (v ? D(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—');
export const fmtDateTime = (v) => (v ? D(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtTime = (v) => (v ? D(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—');
export function relTime(v, now = Date.now()) {
  if (!v) return '—';
  const s = Math.round((D(v).getTime() - now) / 1000);
  const a = Math.abs(s);
  const rtf = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
  if (a < 60) return rtf.format(s, 'second');
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 45) return rtf.format(Math.round(s / 86400), 'day');
  return rtf.format(Math.round(s / (86400 * 30)), 'month');
}
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};

// ---------- status vocabulary (kept exactly as the product defines it) ----------
export const VERDICT = {
  supported: { label: 'supported by tool research', cls: 'research' },
  'partly supported': { label: 'partly supported', cls: 'partly' },
  contradicted: { label: 'contradicted', cls: 'contradicted' },
  'not found': { label: 'not found', cls: 'notfound' },
  'could not check': { label: 'could not check', cls: 'unchecked' },
};
export const verdictBadge = (v) => { const x = VERDICT[v] || { label: v, cls: 'neutral' }; return `<span class="badge ${x.cls}">${esc(x.label)}</span>`; };
export const claimedBadge = () => '<span class="badge claimed">claimed by applicant</span>';
export const verifiedBadge = (label = 'verified') => `<span class="badge verified">${icon('check')}${esc(label)}</span>`;
export const privateBadge = () => `<span class="badge private">${icon('lock')}your data · local</span>`;
/** A pass that rests on the small-ask rule: no record behind the track-record check. */
export const isGateException = (g) => !!g && g.passed && !!g.little_public_record && (g.checks || []).some((c) => c.id === 'track' && c.result === 'pass' && !(c.evidence || []).length);
/** Gate badge from a full gate object: pass, pass by exception (amber, no green tick) or fail. */
export const gateBadgeFor = (g, short = false) => (isGateException(g) ? `<span class="badge warn" title="Passes by exception: a small first ask with no verified record">${icon('minus')}${short ? 'Exception' : 'Passes by exception'}</span>` : g?.passed ? `<span class="badge pass">${icon('check')}${short ? 'Pass' : 'Passes gate'}</span>` : `<span class="badge fail">${icon('x')}${short ? 'Fail' : 'Fails gate'}</span>`);
export const gateBadge = (passed) => (passed ? `<span class="badge pass">${icon('check')}Passes gate</span>` : `<span class="badge fail">${icon('x')}Fails gate</span>`);
export const CHECK_ICON = { pass: 'check', fail: 'x', unknown: 'question', 'n/a': 'minus' };
export const checkCls = (r) => (r === 'n/a' ? 'na' : r);
export const gateDots = (checks) => `<span class="gate-dots" aria-hidden="true">${checks.map((c) => `<i class="${checkCls(c.result)}"></i>`).join('')}</span>`;
export const fitMeter = (score) => `<span class="fit-meter" title="Fit to your threat models (0 to 100)"><span class="bar"><span style="width:${Math.max(0, Math.min(100, Math.round((score || 0) * 100)))}%"></span></span><span class="val">${fit100(score)}</span></span>`;
export const STANCE = { agree: 'Agrees', partly: 'Partly differs', depart: 'Differs', reject_framing: 'Rejects the framing', emphasised: 'Agrees, stresses it', unanswered: 'Not asked', skipped: 'Skipped' };
export const stanceLabel = (s) => STANCE[s] || String(s || '').replace(/_/g, ' ');
export const DECISION = { fund: { label: 'Fund', cls: 'accent' }, maybe: { label: 'Maybe', cls: 'outline' }, pass: { label: 'Pass', cls: 'neutral' } }; // decisions use the accent, never the gate's status colours

/** Empty, loading-failed and locked states: an icon and one line saying what to do; an optional short detail and actions.
 *  `title` is escaped unless `html` is true (trusted markup only). */
export function emptyState({ ic = 'info', title, body = '', actions = '', html = false }) {
  return `<div class="empty"><div class="empty-line"><span class="ill">${icon(ic)}</span><h3>${html ? title : esc(title)}</h3></div>${body ? `<p>${body}</p>` : ''}${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}
export const skeletonRows = (n = 6) => Array.from({ length: n }, (_, i) => `<div class="skel line" style="width:${60 + ((i * 37) % 40)}%"></div>`).join('');

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  }
}
/** Parse "40k", "$1.2m", "12,000" into a number, or null. */
export function parseAmount(raw) {
  const m = String(raw || '').match(/([\d.,]+)\s*(k|m)?/i);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, ''));
  if (isNaN(v)) return null;
  return v * (m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : 1);
}

// A horizontally scrolling strip (tabs on a phone) fades at whichever edge has more to scroll to,
// so it is clear there is more. Returns a cleanup function.
export function edgeFade(el) {
  if (!el) return () => {};
  const update = () => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('fade-r', max > 2 && el.scrollLeft < max - 2);
    el.classList.toggle('fade-l', max > 2 && el.scrollLeft > 2);
  };
  update();
  el.addEventListener('scroll', update, { passive: true });
  const ro = new ResizeObserver(update);
  ro.observe(el);
  return () => { el.removeEventListener('scroll', update); ro.disconnect(); };
}

// How much of a thesis rests on the threat-model library. With the funder's own chain there is no standard argument to
// push back against, and options are matched to the funder's sentences by keyword rules, so say so plainly.
export function coverageNote(session) {
  const ft = session?.funder?.templates || [];
  if (!ft.some((t) => t.id === 'own-chain')) return '';
  const lib = ft.filter((t) => t.id !== 'own-chain' && ['confirmed', 'partly'].includes(t.status));
  // One visible line; the full explanation is on hover (title) and for screen readers.
  const full = lib.length
    ? 'Part of your thesis is your own chain of steps. On those steps there was no pushback (the library has no standard argument to compare with), and options are matched to your sentences by keyword rules only, so treat their fit as weak.'
    : 'Your thesis is outside the threat-model library, which covers loss of control. You used your own chain, so there was no pushback at the cruxes, and options are matched to your sentences by keyword rules only. Treat fit scores as weak and read each option yourself.';
  const body = `keyword matching only, no pushback<span class="sr-only">. ${esc(full)}</span>`;
  return `<div class="callout warn cov-note" role="note" title="${esc(full)}"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 4.3L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17.2" r="0.6"/></svg><div><b>${lib.length ? 'Partly your own chain:' : 'Outside the library:'}</b> ${body}</div></div>`;
}

// Display names for gate checks. The track-record check can pass on a claim supported by tool research, which is
// never called verified, so it is shown as "Track record"; "handled before" suggested past delivery, which the
// check does not test (it uses funding already received, possibly for this same project).
export function checkName(c) {
  if (!c) return '';
  if (c.id === 'track') return 'Track record';
  return String(c.label || '').replace('Ask is in proportion to verified funding handled before', 'Ask is in proportion to verified funding received');
}

// Library text shown on screen in British English where the source data uses American spelling.
export const british = (t) => String(t ?? '').replace(/\badvisor(s?)\b/g, 'adviser$1').replace(/\bAdvisor(s?)\b/g, 'Adviser$1');

// A phrase a threat-model match rests on: shown as the funder's words only when they actually wrote it;
// otherwise it is a library keyword matched loosely ("deployed internally" for "internal deployment") and says so.
const normWords = (t) => String(t || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
export const saidVerbatim = (p, said) => !!said && normWords(said).includes(normWords(p).trim());
export function phraseChip(p, said) {
  return saidVerbatim(p, said)
    ? `<span class="quote-inline">${esc(p)}</span>`
    : `<span class="tool-kw" title="A keyword from the threat-model library, matched loosely to your words; not your exact words">${esc(p)}<span class="sr-only"> (library keyword, not your exact words)</span></span>`;
}

/** The path an option's fit rests on: the best path of the threat model with the highest weighted score, as in the
 *  fit arithmetic (src/console.js bestPath does the same for Pipeline rows). Falls back to the first path. */
export function fitBest(fit) {
  const pt = (fit?.per_template || []).filter((x) => x.best?.template).sort((a, b) => b.weight * b.tfit - a.weight * a.tfit)[0];
  return pt?.best || fit?.paths?.[0] || null;
}
