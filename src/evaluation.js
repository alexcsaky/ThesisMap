// Evaluation and learning loop:
//   - back-test of the gate on historical Manifund outcomes (scripts/backtest.js -> data/eval/backtest.json);
//   - override analysis: where funders' decisions depart from the tool's ranking (decision log);
//   - blind set: options without tool scores, for experienced grantmakers to rate; agreement once returned;
//   - chat-model ablation (scripts/ablation.js -> data/eval/ablation.json): does the tool beat asking a chat model?
import { csvCell } from './csv.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './cache.js';
import { LOCAL, listSessions } from './store.js';
import { parseCSV } from './private.js';

const EVAL = join(ROOT, 'data', 'eval');
const LOCAL_EVAL = join(LOCAL, 'eval');
mkdirSync(EVAL, { recursive: true });
mkdirSync(LOCAL_EVAL, { recursive: true });
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

export function overrideAnalysis() {
  const sessions = listSessions().filter((s) => !s.persona);
  const decisions = sessions.flatMap((s) => s.decisions.map((d) => ({ ...d, session: s.id })));
  const by = (k) => decisions.filter((d) => d.decision === k);
  const ranks = (arr) => arr.map((d) => d.tool_rank).filter((x) => x != null);
  const mean = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
  const fund = by('fund'), pass = by('pass');
  return {
    sessions: sessions.length,
    sessions_with_first_read: sessions.filter((s) => s.first_read).length,
    decisions: decisions.length,
    fund: fund.length, maybe: by('maybe').length, pass: pass.length,
    fund_in_top5: fund.filter((d) => d.tool_rank && d.tool_rank <= 5).length,
    fund_gate_failed: fund.filter((d) => d.gate_passed === false).length,
    fund_outside_shortlist: fund.filter((d) => !d.in_shortlist).length,
    pass_in_top3: pass.filter((d) => d.tool_rank && d.tool_rank <= 3).length,
    mean_rank_funded: mean(ranks(fund)), mean_rank_passed: mean(ranks(pass)),
    notes: decisions.filter((d) => d.note).slice(-20).map((d) => ({ decision: d.decision, title: d.title, rank: d.tool_rank, note: d.note })),
    caveat: sessions.length < 10 ? 'Fewer than 10 real sessions: read these as anecdotes, not rates. Demo-persona sessions are excluded.' : null,
  };
}

/** A blind set: options with what the applicant says and the ask, without any tool score. */
export function blindSetCsv(ranked, n = 20) {
  const pool = ranked.all.filter((r) => r.fit.score >= 0.2 && !r.excluded && r.opportunity.source !== 'private');
  const pick = [...pool].sort(() => Math.random() - 0.5).slice(0, n);
  const key = pick.map((r, i) => ({ item: `B${i + 1}`, id: r.id, gate_passed: r.gate.passed, fit: r.fit.score }));
  writeFileSync(join(LOCAL_EVAL, `blind-key-${Date.now()}.json`), JSON.stringify(key, null, 1));
  const esc = (v) => csvCell(v ?? '', { alwaysQuote: true });
  const rows = pick.map((r, i) => [`B${i + 1}`, r.opportunity.title, r.opportunity.what, r.opportunity.amount?.min || '', r.opportunity.amount?.ideal || '', r.opportunity.source_url, '', '', ''].map(esc).join(','));
  return ['item,title,what_they_say,ask_min,ask_ideal,link,would_fund_1_to_5,can_use_money_well_1_to_5,comment', ...rows].join('\n');
}

function spearman(a, b) {
  const rank = (v) => { const s = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = Array(v.length); s.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const ra = rank(a), rb = rank(b), n = a.length;
  const d2 = ra.reduce((acc, x, i) => acc + (x - rb[i]) ** 2, 0);
  return n > 2 ? +(1 - (6 * d2) / (n * (n * n - 1))).toFixed(2) : null;
}

/** Import a rated blind set (CSV) and compute agreement with the tool. */
export function importRatings(csv, rater = 'anonymous') {
  const rows = parseCSV(csv).filter((r) => r.item && r.would_fund_1_to_5);
  const keys = require_keys();
  const merged = rows.map((r) => ({ ...r, key: keys[r.item] })).filter((r) => r.key);
  if (!merged.length) return { error: 'No rated rows matched a blind-set key on this machine.' };
  const fund = merged.map((r) => Number(r.would_fund_1_to_5));
  const absorb = merged.map((r) => Number(r.can_use_money_well_1_to_5) || null);
  const gateAgree = merged.filter((r, i) => (absorb[i] != null) && ((absorb[i] >= 3) === r.key.gate_passed)).length;
  const result = { at: new Date().toISOString(), rater, n: merged.length, spearman_fit_vs_would_fund: spearman(merged.map((r) => r.key.fit), fund), gate_agreement: absorb.filter((x) => x != null).length ? +(gateAgree / absorb.filter((x) => x != null).length).toFixed(2) : null };
  const all = readJson(join(LOCAL_EVAL, 'ratings.json')) || [];
  all.push({ ...result, rows: merged.map((r) => ({ item: r.item, id: r.key.id, would_fund: Number(r.would_fund_1_to_5), absorb: Number(r.can_use_money_well_1_to_5) || null, comment: r.comment })) });
  writeFileSync(join(LOCAL_EVAL, 'ratings.json'), JSON.stringify(all, null, 1));
  return result;
}
/** Keys of the most recent blind set exported on this machine (item -> option id and tool scores). */
function require_keys() {
  const files = existsSync(LOCAL_EVAL) ? readdirSync(LOCAL_EVAL).filter((f) => f.startsWith('blind-key-')).sort() : [];
  if (!files.length) return {};
  return Object.fromEntries(JSON.parse(readFileSync(join(LOCAL_EVAL, files.at(-1)), 'utf8')).map((k) => [k.item, k]));
}

export function evaluationSummary() {
  const ratings = readJson(join(LOCAL_EVAL, 'ratings.json')) || [];
  return {
    backtest: readJson(join(EVAL, 'backtest.json')),
    ablation: readJson(join(EVAL, 'ablation.json')),
    overrides: overrideAnalysis(),
    blind_ratings: ratings.map(({ rows, ...r }) => r),
  };
}
