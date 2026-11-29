// Private stack slot: a funder's own application list and talent list, uploaded as CSV or JSON.
// Stored only under data/local/private (git-ignored) and evaluated exactly like public opportunities.
// Nothing private is preloaded. Every field from an upload is "claimed by applicant" unless the funder
// marks a column as verified (columns ending in _verified, e.g. prior_funding_verified).
import { claim, excerpt, firstSentences, extractCitations, money } from './records.js';
import { privateApps, privateTalent } from './store.js';

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}

function parseUpload({ format, content }) {
  if (format === 'json') { const d = JSON.parse(content); return Array.isArray(d) ? d : d.applications || d.rows || []; }
  return parseCSV(content);
}
const num = (v) => { const n = Number(String(v || '').replace(/[^0-9.]/g, '')); return n || null; };

export function toOpportunity(r, i) {
  const title = r.title || r.project || r.name || `Application ${i + 1}`;
  const summary = r.summary || r.description || r.what || '';
  const id = `private:${(r.id || title).toString().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${i}`;
  const ref = 'local upload (private)';
  const signals = { prior_grants: [], endorsements: [], platform_funding: [] };
  const priorAmt = num(r.prior_funding_verified);
  if (priorAmt) signals.prior_grants.push({ text: `Prior funding ${money(priorAmt)} (marked verified by you)`, amount: priorAmt, status: 'verified', verified_by: 'the funder (your upload)', source_url: null });
  const claimedPrior = num(r.prior_funding);
  const claims = [claim('What they say they will do', firstSentences(summary, 2), null, 'summary')];
  if (r.track_record) claims.push(claim('Track record they state', excerpt(r.track_record, 400), null, 'track_record'));
  if (claimedPrior) claims.push(claim('Prior funding they state', money(claimedPrior), null, 'prior_funding'));
  return {
    id, source: 'private', source_label: 'Your applications (local)', source_url: null, fetched_at: new Date().toISOString(),
    title, what: excerpt(summary, 320),
    who: { name: r.applicant || r.organisation || r.organization || r.lead || 'Applicant', org: r.organisation || r.organization ? { name: r.organisation || r.organization, website: r.website || null } : null, website: r.website || null, kind: r.organisation || r.organization ? 'organisation' : 'unknown' },
    amount: { min: num(r.amount_min || r.minimum || r.amount), ideal: num(r.amount_ideal || r.ideal || r.amount), currency: 'USD', status: 'stated in application' },
    platform_tags: (r.tags || '').split(/[;|]/).map((x) => x.trim()).filter(Boolean),
    text: [title, summary, r.track_record, r.theory_of_change].filter(Boolean).join('\n'),
    claims, signals, cited: extractCitations([summary, r.track_record].join(' ')), private: true, ref,
  };
}

export function uploadApplications(payload, { replace = true } = {}) {
  const rows = parseUpload(payload);
  const existing = replace ? [] : privateApps.list();
  const all = [...existing, ...rows];
  privateApps.save(all);
  return { count: all.length };
}
export function privateOpportunities() { return privateApps.list().map(toOpportunity); }

export function uploadTalent(payload, { replace = true } = {}) {
  const rows = parseUpload(payload).map((r) => ({ name: r.name || r.person || 'Unnamed', role: r.role || r.title || '', skills: r.skills || r.expertise || '', notes: r.notes || '' }));
  const all = replace ? rows : [...privateTalent.list(), ...rows];
  privateTalent.save(all);
  return { count: all.length };
}
