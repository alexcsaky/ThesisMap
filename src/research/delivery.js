// Delivery agent: did this team deliver what it promised last time?
// Source: Manifund's official MCP server (get_user -> past projects; get_comments -> progress updates and final
// reports; get_project -> the original proposal). With Claude, the original promises are compared with the
// final report; without it, the outcome is labelled from the presence and timing of reports.
import { manifundUser, manifundComments, manifundProject } from './tools.js';
import { fetchCached } from '../cache.js';
import { jsonCall, llmStatus } from '../llm.js';
import { excerpt } from '../records.js';

const OVERDUE_MONTHS = 9;
const MAX_PAST = 6;

/** Outcome label from reports (same rule as the back-test). */
export function labelOutcome({ stage, created_at, comments }, now = Date.now()) {
  const finals = comments.filter((c) => c.special_type === 'final report');
  const updates = comments.filter((c) => c.special_type === 'progress update');
  const ageMonths = (now - Date.parse(created_at)) / (30.44 * 864e5);
  if (!['active', 'complete'].includes(stage)) return { label: 'not funded', finals, updates };
  if (finals.length || (stage === 'complete' && updates.length)) return { label: 'delivered (reported)', finals, updates };
  if (ageMonths > OVERDUE_MONTHS) return { label: 'no report', finals, updates };
  return { label: 'in progress', finals, updates };
}

/** Find the lead's Manifund username: from the listing, or by exact full-name match (recorded as such). */
async function resolveUsername(o) {
  const m = (o.who?.profile_url || '').match(/manifund\.org\/([^/?#]+)$/);
  if (m) return { username: decodeURIComponent(m[1]), how: 'listing profile' };
  const name = o.who?.lead_name;
  if (!name || name.split(' ').length < 2) return null;
  const r = await fetchCached(`https://manifund.org/api/v0/users?name=${encodeURIComponent(name)}`, { maxAgeHours: 24 * 7, minIntervalMs: 1200 });
  const exact = (Array.isArray(r.data) ? r.data : []).filter((u) => (u.full_name || '').trim().toLowerCase() === name.trim().toLowerCase());
  if (exact.length === 1) return { username: exact[0].username, how: `exact name match on Manifund ("${name}")` };
  return null;
}

async function judgeDelivery(proposal, report) {
  const schema = { type: 'object', additionalProperties: false, required: ['promised', 'verdict', 'reason'], properties: { promised: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['promise', 'status', 'report_quote'], properties: { promise: { type: 'string' }, status: { type: 'string', enum: ['delivered', 'partly', 'not delivered', 'not mentioned'] }, report_quote: { type: 'string' } } } }, verdict: { type: 'string', enum: ['delivered', 'mostly delivered', 'partly delivered', 'not delivered', 'unclear'] }, reason: { type: 'string' } } };
  const r = await jsonCall('Compare what a grantee promised in their funding proposal with what their own final report or updates say was done. List the main promised outputs (at most 6). For each, quote the report sentence that bears on it (exact substring, or empty if none). Self-reports are claims: judge what the report says was done, not whether it is true.',
    `PROPOSAL:\n${proposal.slice(0, 12000)}\n\nREPORTS (final report and progress updates):\n${report.slice(0, 12000)}`, schema, { worker: true });
  if (!r) return null;
  r.promised = r.promised.map((p) => ({ ...p, report_quote: p.report_quote && report.includes(p.report_quote) ? p.report_quote : '' }));
  return r;
}

export async function checkDelivery(o) {
  const who = await resolveUsername(o);
  if (!who) return { status: 'no record found', summary: 'No Manifund account could be linked to this applicant, so past delivery could not be checked.', past: [], method: 'none' };
  const u = await manifundUser(who.username);
  if (!u.ok || typeof u.data !== 'object') return { status: 'no record found', summary: `Manifund user ${who.username} could not be read.`, past: [], method: 'none' };
  const currentSlug = (o.source_url || '').split('/projects/')[1] || '';
  const past = (u.data.projects || []).filter((p) => p.slug !== currentSlug && Date.parse(p.created_at) < Date.parse(o.created_at || Date.now())).slice(0, MAX_PAST);
  const llm = llmStatus().enabled;
  const rows = [];
  for (const p of past) {
    const cm = await manifundComments(p.slug);
    const comments = Array.isArray(cm.data) ? cm.data : [];
    const { label, finals, updates } = labelOutcome({ stage: p.stage, created_at: p.created_at, comments });
    const row = { title: p.title, url: p.url, stage: p.stage, created: p.created_at.slice(0, 10), label, updates: updates.length, final_report: finals[0] ? { date: finals[0].created_at.slice(0, 10), excerpt: excerpt(finals[0].content, 300), url: p.url } : null, comparison: null };
    if (llm && (finals.length || updates.length) && label !== 'not funded') {
      const pr = await manifundProject(p.slug);
      const proposal = typeof pr.data === 'object' ? (pr.data.description || JSON.stringify(pr.data).slice(0, 8000)) : String(pr.data || '');
      row.comparison = await judgeDelivery(proposal, [...finals, ...updates].map((c) => `[${c.special_type}, ${c.created_at.slice(0, 10)}] ${c.content}`).join('\n\n'));
    }
    rows.push(row);
  }
  const funded = rows.filter((r) => r.label !== 'not funded');
  const delivered = funded.filter((r) => r.label === 'delivered (reported)' && (!r.comparison || !['not delivered'].includes(r.comparison.verdict)));
  const noReport = funded.filter((r) => r.label === 'no report');
  const decided = delivered.length + noReport.length;
  const rate = decided ? delivered.length / decided : null;
  const status = !funded.length ? 'no past funded projects' : decided === 0 ? 'too early to tell' : rate >= 0.75 ? 'good record' : rate >= 0.5 ? 'mixed record' : 'poor record';
  return {
    status, rate, matched_by: who.how, username: who.username, profile_url: `https://manifund.org/${who.username}`,
    funded: funded.length, delivered: delivered.length, no_report: noReport.length,
    summary: funded.length ? `${delivered.length} of ${decided} decided past Manifund projects have a final report or completed updates${noReport.length ? `; ${noReport.length} funded more than ${OVERDUE_MONTHS} months ago with no report` : ''}.` : 'No earlier funded Manifund projects.',
    past: rows, method: llm ? 'Manifund MCP + Claude comparison of promises and reports' : 'Manifund MCP; outcome from presence and timing of reports',
  };
}
