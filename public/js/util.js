// Shared helpers. All applicant and funder text is untrusted: interpolate it only through esc(), and links only
// through link()/safeUrl() (http and https only, rel="noopener noreferrer").
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
export const link = (u, text, cls = '') => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ''}>${esc(text)}</a>` : esc(text));
export const money = (n) => (n == null || isNaN(n) ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}m` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
export const pct = (x) => `${Math.round((x || 0) * 100)}`;
export const when = (iso, opts = { dateStyle: 'medium', timeStyle: 'short' }) => (iso ? new Date(iso).toLocaleString('en-GB', opts) : '—');
export const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}

// Tiny event bus so modules stay decoupled.
const handlers = {};
export const on = (ev, fn) => { (handlers[ev] ||= []).push(fn); };
export const emit = (ev, ...a) => { for (const fn of handlers[ev] || []) fn(...a); };

export function toast(msg, kind = 'info', ms = 3400) {
  const host = $('#toasts');
  if (!host) return;
  for (const old of [...host.children]) old.remove(); // one message at a time
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.parentNode && el.parentNode.removeChild(el), 300); }, ms);
}

// Text measuring for deterministic SVG layout (uses the loaded web fonts).
const ctx = document.createElement('canvas').getContext('2d');
export function textWidth(text, font) { ctx.font = font; return ctx.measureText(String(text ?? '')).width; }
export function wrapText(text, font, maxWidth) {
  ctx.font = font;
  const out = [];
  for (const para of String(text ?? '').split(/\n+/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let cur = '';
    for (const w of words) {
      const tryLine = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(tryLine).width <= maxWidth) { cur = tryLine; continue; }
      if (cur) out.push(cur);
      if (ctx.measureText(w).width > maxWidth) {
        // a single over-long token: break it by characters so nothing is lost
        let chunk = '';
        for (const ch of w) { if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { out.push(chunk); chunk = ch; } else chunk += ch; }
        cur = chunk;
      } else cur = w;
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [''];
}
export function clampLines(lines, n) {
  if (lines.length <= n) return lines;
  const kept = lines.slice(0, n);
  kept[n - 1] = `${kept[n - 1].replace(/\s+\S*$/, '')}…`;
  return kept;
}

/** "1 option", "2 options"; and the verb to match ("1 passes", "2 pass"). */
export const nOf = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const passes = (n) => `${n} ${n === 1 ? 'passes' : 'pass'}`;

/** Mark phrases inside text. phrases: [{ text, colour? }] or strings. Matches on raw text; every piece is escaped. */
export function markText(text, phrases) {
  const raw = String(text ?? '');
  const low = raw.toLowerCase();
  const items = (phrases || []).map((p) => (typeof p === 'string' ? { text: p } : p)).filter((p) => p.text).sort((a, b) => b.text.length - a.text.length);
  const ranges = [];
  for (const p of items) {
    const i = low.indexOf(String(p.text).toLowerCase());
    if (i >= 0 && !ranges.some(([a, b]) => i < b && i + p.text.length > a)) ranges.push([i, i + p.text.length, p.colour]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [a, b, c] of ranges) { out += `${esc(raw.slice(at, a))}<mark${c ? ` style="--tm:${c}"` : ''}>${esc(raw.slice(a, b))}</mark>`; at = b; }
  return out + esc(raw.slice(at));
}

// Threat-model line colours (CSS custom properties --tm-0..5, --tm-own).
const TM_ORDER = ['scheming', 'power-seeking', 'gradual-disempowerment', 'automated-ai-rnd', 'goal-misgeneralisation', 'race-to-deploy'];
export function tmIndex(id) {
  if (id === 'own-chain') return 'own';
  const i = TM_ORDER.indexOf(id);
  return i >= 0 ? String(i) : String([...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % 6);
}
export const tmColour = (id) => `var(--tm-${tmIndex(id)})`;

export const KIND_LABEL = { goal: 'What you want to change', worry: 'How it goes wrong', crux: 'Your view on a step', crux_reason: 'Your reasoning', past_grants: 'Grants you would make or regret', grant_size: 'Grant size', budget: 'Budget', constraints: 'Limits', correction: 'Your correction', first_read: 'First read' };
export const STANCE_LABEL = { agree: 'agree with the standard view', emphasised: 'agree, and stress it', partly: 'partly differ', depart: 'differ from the standard view', reject_framing: 'reject the framing', unanswered: 'were not asked' };
export const STANCE_SHORT = { agree: 'You agree', emphasised: 'You agree and stress it', partly: 'You partly differ', depart: 'You differ', reject_framing: 'You reject the framing' };
export const DISPUTED = new Set(['depart', 'partly', 'reject_framing']);
export const VERDICT = {
  supported: { label: 'supported by tool research', cls: 'researched' },
  'partly supported': { label: 'partly supported', cls: 'partly' },
  contradicted: { label: 'contradicted', cls: 'contra' },
  'not found': { label: 'not found', cls: 'quiet' },
  'could not check': { label: 'could not check', cls: 'quiet' },
};
