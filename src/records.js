// Shared helpers for the single opportunity record shape. Every claim carries a source and a status.
export const CLAIMED = 'claimed by applicant';
export const VERIFIED = 'verified';

export function claim(label, text, source_url, field) {
  return { label, text, source_url, status: CLAIMED, field };
}
export function verified(text, source_url, verified_by, checked_at, extra = {}) {
  return { text, source_url, status: VERIFIED, verified_by, checked_at, ...extra };
}

export function stripMd(s = '') {
  return String(s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export function excerpt(s = '', n = 500) {
  const t = stripMd(s);
  return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t;
}
export function firstSentences(s = '', k = 2) {
  const t = stripMd(s);
  const parts = t.match(/[^.!?]+[.!?]+/g) || [t];
  return excerpt(parts.slice(0, k).join(' '), 320);
}

// Organisations an application might cite. Used to run reliability checks on the bodies an
// application leans on, rather than on the applicant personally.
const KNOWN_ORGS = [
  'Anthropic', 'OpenAI', 'Google DeepMind', 'DeepMind', 'METR', 'Apollo Research', 'Redwood Research', 'MATS',
  'Alignment Research Center', 'FAR AI', 'FAR.AI', 'UK AISI', 'AI Security Institute', 'CAISI', 'Epoch AI', 'GovAI',
  'Centre for the Governance of AI', 'CSER', 'MIRI', 'Conjecture', 'EleutherAI', 'Apart Research', 'BlueDot Impact',
  'SPAR', 'LASR', 'Coefficient Giving', 'Open Philanthropy', 'Long-Term Future Fund', 'LTFF', 'Survival and Flourishing Fund',
  'Manifund', 'CeSIA', 'SaferAI', 'Future of Life Institute', 'Center for AI Safety', 'AI Futures Project', 'Forethought',
  'Palisade Research', 'Timaeus', 'Goodfire', 'Transluce', 'Haize Labs', 'Gray Swan', 'ARIA', 'Schmidt Sciences',
  'NeurIPS', 'ICML', 'ICLR', 'University of Oxford', 'University of Cambridge', 'Stanford', 'MIT', 'UC Berkeley', 'CHAI',
  'Mila', 'Vector Institute', 'AISI',
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ORG_RES = KNOWN_ORGS.map((o) => [o, new RegExp(`(^|[^A-Za-z])${esc(o)}([^A-Za-z]|$)`)]);

export function extractCitations(text = '') {
  const s = String(text);
  const urls = [...new Set((s.match(/https?:\/\/[^\s)\]>"']+/g) || []).map((u) => u.replace(/[.,;]+$/, '')))];
  const domains = [...new Set(urls.map((u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } }).filter(Boolean))];
  const orgs = ORG_RES.filter(([, re]) => re.test(s)).map(([o]) => o);
  return { urls: urls.slice(0, 20), domains: domains.slice(0, 15), orgs: [...new Set(orgs)] };
}

export function normTitle(t = '') {
  return t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function money(n) {
  if (n == null || isNaN(n)) return '—';
  n = Number(n);
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}m`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return `$${Math.round(n)}`;
}
