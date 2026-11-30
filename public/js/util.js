// Shared helpers. All applicant and funder text is untrusted: every interpolation goes through esc(),
// every link through link()/safeUrl() (http and https only, rel="noopener noreferrer").
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
export const link = (u, text, cls = '') => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ''}>${esc(text)}</a>` : esc(text));
export const money = (n) => (n == null || isNaN(n) ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}m` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
export const moneyFull = (n) => (n == null || isNaN(n) ? '—' : `$${Math.round(n).toLocaleString('en-GB')}`);
export const pct = (x) => `${Math.round((x || 0) * 100)}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
// Dates are set with non-breaking spaces so they never split across lines ("30 / November 2026").
const nb = (t) => t.replace(/ /g, '\u00a0');
export const fmtDate = (d) => (d ? nb(new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : '—');
export const fmtShort = (d) => (d ? nb(new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) : '—');
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
export const fmtDateTime = (d) => (d ? `${fmtDate(d)}, ${fmtTime(d)}` : '—');
// Curly quotes around verbatim text (the text itself is never changed).
export const q = (s) => `“${esc(s)}”`;
// Verbatim applicant text in quotation marks, with any http(s) URL set as a short, safe link. A markdown autolink (<https://…>) loses its brackets.
const linkPart = (raw) => {
  const u = raw.startsWith('<') ? raw.slice(1, -1) : raw;
  if (!safeUrl(u)) return esc(raw);
  const short = u.replace(/^https?:\/\/(www\.)?/, '');
  return `<a class="inline-url" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(u)}">${esc(short.slice(0, 32))}${short.length > 32 ? '…' : ''}</a>`;
};
export const qLinked = (s) => `“${String(s ?? '').split(/(<https?:\/\/[^\s<>"]+>|https?:\/\/[^\s<>"')\]]+)/g).map((part, i) => (i % 2 ? linkPart(part) : esc(part))).join('')}”`;
// A crux answer may be a button, typed words, or both. The engine stores the typed words (or, with none, a fixed
// line for the button) and the button in ref.choice. Split them so a button is never shown as the funder's words.
const CHOICE_LABEL = { same: 'It doesn’t differ', partly: 'Partly', differs: 'It differs', reject: 'I reject this framing' };
const CHOICE_LINE = { same: "It doesn't differ.", partly: 'Partly.', differs: 'It differs.', reject: 'I reject this framing.' };
export const choiceParts = (st) => ({ label: CHOICE_LABEL[st?.ref?.choice] || null, typed: st && st.text !== CHOICE_LINE[st?.ref?.choice] ? st.text : null });
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const words = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
export const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}

// Status marks: legible in black and white (a drawn shape + a label); colour only reinforces.
const C = '<circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.4"/>';
const SHAPES = {
  verified: '<circle cx="6" cy="6" r="5" fill="currentColor"/>',
  claimed: C,
  supported: `${C}<path d="M6 1.4a4.6 4.6 0 0 0 0 9.2z" fill="currentColor"/>`,
  'partly supported': `${C}<path d="M6 6V1.4A4.6 4.6 0 0 0 1.4 6z" fill="currentColor"/>`,
  contradicted: '<path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  'not found': `${C}<path d="M2.6 9.4l6.8-6.8" stroke="currentColor" stroke-width="1.4"/>`,
  'could not check': '<circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 1.6"/>',
};
export const MARKS = {
  verified: { cls: 'm-verified', label: 'verified' },
  claimed: { cls: 'm-claimed', label: 'claimed by applicant' },
  supported: { cls: 'm-supported', label: 'supported by tool research' },
  'partly supported': { cls: 'm-partly', label: 'partly supported' },
  contradicted: { cls: 'm-contradicted', label: 'contradicted' },
  'not found': { cls: 'm-notfound', label: 'not found' },
  'could not check': { cls: 'm-unchecked', label: 'could not check' },
};
export const glyph = (kind) => `<svg class="glyph" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">${SHAPES[kind] || C}</svg>`;
export function mark(kind, opts = {}) {
  const m = MARKS[kind] || { cls: 'm-other', label: kind };
  return `<span class="mark ${m.cls}"${opts.title ? ` title="${esc(opts.title)}"` : ''}>${glyph(kind)}${opts.short ? `<span class="sr-only">${esc(m.label)}</span>` : `<span class="lbl">${esc(m.label)}</span>`}</span>`;
}
export const CHECK = { pass: '✓', fail: '✗', unknown: '?', 'n/a': '–' };
export const CHECK_LABEL = { pass: 'passes', fail: 'fails', unknown: 'unknown', 'n/a': 'not applicable' };

export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}

// Typeset tool and library text (never the funder’s or an applicant’s words): straight quotes become curly.
export const curly = (s) => String(s ?? '').replace(/ - /g, ' – ').replace(/(^|[\s(\[—–-])"(?=\S)/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[—–-])'(?=\S)/g, '$1‘').replace(/'/g, '’');
export const ty = (s) => esc(curly(String(s ?? '').replace(/^Your account resembles/, 'Your view resembles')));

// On a phone, data tables stack into labelled rows: copy each column heading onto its cells.
export function labelTables(root) {
  for (const t of root.querySelectorAll('table.data')) {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    for (const tr of t.querySelectorAll('tbody tr, tfoot tr')) [...tr.children].forEach((td, i) => { if (heads[i] && !td.dataset.label) td.dataset.label = heads[i]; });
  }
}
