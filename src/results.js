// Builds what the funder sees after the first read: the map (beliefs -> threat models -> steps -> options),
// the before/after comparison with their first read, and gap-finding.
import { loadLibrary } from './library.js';
import { sessionTemplates } from './elicitation.js';
import { rankingConfig } from './config.js';
import { normTitle, money } from './records.js';
import { privateTalent } from './store.js';
import { classify } from './classify.js';
import { loadGapEvidence, gapVerdict } from './research/gaps.js';

// ---------- map ----------
export function buildMap(session, ranked) {
  const cfg = rankingConfig();
  const templates = sessionTemplates(session);
  const ftById = Object.fromEntries(session.funder.templates.map((t) => [t.id, t]));
  const nodes = [], edges = [];
  const add = (n) => { if (!nodes.find((x) => x.id === n.id)) nodes.push(n); };

  const active = templates.filter((t) => (ftById[t.id]?.status || 'rejected') !== 'rejected');
  // Column 0: the funder's own words (verbatim).
  const beliefKinds = ['goal', 'worry', 'crux', 'crux_reason', 'past_grants'];
  for (const st of session.statements.filter((x) => beliefKinds.includes(x.kind))) {
    add({ id: `b:${st.id}`, col: 0, kind: 'belief', statement_kind: st.kind, text: st.text, statement_id: st.id, at: st.at });
  }
  // Column 1: threat models (adapted).
  for (const t of active) {
    const ft = ftById[t.id];
    add({ id: `t:${t.id}`, col: 1, kind: 'template', text: t.name, status: ft.status, template: t.id, one_line: t.one_line || 'Built from your own sentences.' });
    // belief -> template: from match evidence and crux statements.
    const m = session.matches.find((x) => x.template === t.id);
    for (const e of m?.evidence || []) edges.push({ from: `b:${e.statement_id}`, to: `t:${t.id}`, kind: 'matched', phrases: e.phrases });
    if (t.id === 'own-chain') for (const st of t.steps) edges.push({ from: `b:${st.statement_id}`, to: `t:${t.id}`, kind: 'own' });
    // Column 2: steps.
    for (const step of t.steps) {
      const state = ft.steps?.[step.id] || 'unanswered';
      const note = (ft.notes || []).find((n) => n.step === step.id);
      add({ id: `s:${t.id}:${step.id}`, col: 2, kind: 'step', text: step.label, template: t.id, step: step.id, state, reasoning: note?.reasoning || null, description: step.description });
      edges.push({ from: `t:${t.id}`, to: `s:${t.id}:${step.id}`, kind: 'chain' });
    }
  }
  for (const st of session.statements.filter((x) => x.kind === 'crux' || x.kind === 'crux_reason')) {
    if (st.ref?.template && st.ref?.step) edges.push({ from: `b:${st.id}`, to: `s:${st.ref.template}:${st.ref.step}`, kind: 'position' });
  }
  // Column 3: options (shortlist, plus fallback flagged).
  for (const [i, r] of ranked.shortlist.slice(0, cfg.shortlist.max_map_options).entries()) {
    add({ id: `o:${r.id}`, col: 3, kind: 'option', text: r.opportunity.title, rank: i + 1, passed: r.gate.passed, fallback: !!r.fallback, private: r.opportunity.source === 'private', fit: r.fit.score });
    const seen = new Set();
    for (const p of r.fit.paths) {
      const sid = `s:${p.template}:${p.step}`;
      if (seen.has(sid)) continue; seen.add(sid);
      edges.push({ from: sid, to: `o:${r.id}`, kind: 'addresses', intervention: p.intervention_name, weight: p.contrib });
    }
  }
  // Drop edges to nodes that do not exist (e.g. rejected templates).
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}

// ---------- first read vs tool ----------
const STOP = new Set(['project', 'research', 'safety', 'funding', 'fund', 'grant', 'the', 'and', 'for', 'with', 'from', 'into', 'about', 'their', 'would', 'models', 'model', 'work', 'program', 'programme', 'ai']);
function sigTokens(s) { return normTitle(s).split(' ').filter((w) => w.length >= 4 && !STOP.has(w)); }

export function compareFirstRead(session, ranked) {
  const fr = session.first_read;
  if (!fr) return null;
  const { interventionById } = loadLibrary();
  const frText = normTitle(fr.text);
  const frTokens = new Set(sigTokens(fr.text));
  const shortIds = new Set(ranked.shortlist.map((r) => r.id));

  // Options the funder named (by title or organisation).
  const named = [];
  for (const [idx, r] of ranked.all.entries()) {
    const o = r.opportunity;
    const titleToks = sigTokens(o.title);
    const orgName = o.who?.org?.name ? normTitle(o.who.org.name) : null;
    const overlap = titleToks.filter((w) => frTokens.has(w));
    const byTitle = titleToks.length && (frText.includes(normTitle(o.title)) || (overlap.length >= 2 && overlap.length / titleToks.length >= 0.5));
    const byOrg = orgName && orgName.length > 3 && frText.includes(orgName);
    if (byTitle || byOrg) {
      const inShort = shortIds.has(r.id);
      named.push({
        id: r.id, title: o.title, matched_on: byOrg ? `organisation "${o.who.org.name}"` : `title words: ${overlap.join(', ')}`,
        tool_rank: idx + 1, in_shortlist: inShort, gate_passed: r.gate.passed, fit: r.fit.score,
        why: inShort ? 'The tool also shortlists this.' : !r.gate.passed ? `The tool does not shortlist it: it fails the quality gate (${r.gate.checks.filter((c) => c.result === 'fail').map((c) => c.label.toLowerCase()).join('; ')}).` : r.excluded ? `Excluded by your constraints: ${r.excluded}` : `It passes the gate but fits your threat models less well (fit ${r.fit.score}).`,
      });
    }
  }

  // Kinds of work.
  const frIvs = Object.entries(fr.interventions || {}).filter(([, v]) => v.score >= 0.3).map(([k]) => k);
  const toolIvCount = {};
  for (const r of ranked.shortlist) { const top = r.fit.paths[0]?.intervention; if (top) toolIvCount[top] = (toolIvCount[top] || 0) + 1; }
  const toolIvs = Object.keys(toolIvCount);
  const name = (id) => interventionById[id]?.name || id;
  const supplyPassing = (iid) => ranked.all.filter((r) => r.gate.passed && (r.interventions[iid]?.score || 0) >= 0.4).length;
  const agree = frIvs.filter((x) => toolIvs.includes(x)).map((id) => ({ id, name: name(id), tool_options: toolIvCount[id] }));
  const toolOnly = toolIvs.filter((x) => !frIvs.includes(x)).map((id) => ({ id, name: name(id), tool_options: toolIvCount[id], why: 'Addresses a step in your threat models; you did not mention this kind of work.' }));
  const funderOnly = frIvs.filter((x) => !toolIvs.includes(x)).map((id) => {
    const supply = supplyPassing(id);
    return { id, name: name(id), why: supply === 0 ? 'No open option of this kind passes the quality gate right now (see gaps).' : `${supply} open option${supply > 1 ? 's' : ''} of this kind pass${supply === 1 ? 'es' : ''} the gate but rank lower against the steps you stressed.` };
  });
  const amt = fr.amounts?.length ? Math.max(...fr.amounts) : null;
  const G = session.funder.money.typical_grant?.best;
  return {
    first_read: { text: fr.text, at: fr.at, statement_id: fr.statement_id },
    named, agree, tool_only: toolOnly, funder_only: funderOnly,
    amount_note: amt && G ? (amt > 2 * G ? `Your first read mentions ${money(amt)}, above your typical grant of ${money(G)}.` : `Your first read mentions ${money(amt)}; your typical grant is ${money(G)}.`) : null,
  };
}

// ---------- gaps ----------
export function findGaps(session, ranked, opportunities, plans) {
  const cfg = rankingConfig();
  const templates = sessionTemplates(session);
  const ftById = Object.fromEntries(session.funder.templates.map((t) => [t.id, t]));
  const { interventionById } = loadLibrary();
  const cands = [];
  for (const t of templates) {
    const ft = ftById[t.id];
    const wt = cfg.fit.template_weight[ft.status] ?? 0;
    if (wt <= 0) continue;
    for (const step of t.steps) {
      const state = ft.steps?.[step.id] || 'unanswered';
      const ws = cfg.fit.step_weight[state] ?? 1;
      for (const iid of step.interventions || []) {
        const supplyAll = ranked.all.filter((r) => !r.excluded && (r.interventions[iid]?.score || 0) >= cfg.gaps.min_intervention_score);
        const supplyPass = supplyAll.filter((r) => r.gate.passed);
        const demand = wt * ws;
        cands.push({ template: t.id, template_name: t.name, step: step.id, step_label: step.label, step_state: state, intervention: iid, intervention_name: interventionById[iid]?.name || iid, demand, supply_passing: supplyPass.length, supply_any: supplyAll.length, score: demand / (1 + supplyPass.length + 0.25 * (supplyAll.length - supplyPass.length)) });
      }
    }
  }
  const gev = loadGapEvidence().pairs || {};
  const levelWeight = { 'likely gap': 1, 'partly covered': 0.8, 'active elsewhere': 0.6, unchecked: 0.9 };
  for (const c of cands) { c.evidence = gev[`${c.template}:${c.step}:${c.intervention}`] || null; c.verdict = gapVerdict(c.evidence); c.score *= levelWeight[c.verdict.level] ?? 1; }
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  const usedIv = new Set();
  for (const c of cands) {
    if (picked.length >= cfg.gaps.max_gaps) break;
    if (usedIv.has(c.intervention) || c.supply_passing > cfg.gaps.max_supply_passing) continue;
    usedIv.add(c.intervention);
    picked.push(c);
  }
  const talent = privateTalent.list();
  return picked.map((c) => {
    const plan = plans[c.intervention] || plans._default;
    const t = templates.find((x) => x.id === c.template);
    return {
      ...c,
      title: fill(plan.title, c),
      what: fill(plan.what, c),
      first_steps: plan.first_steps.map((s) => fill(s, c)),
      cost: plan.cost,
      why_gap: `${c.supply_passing} open option${c.supply_passing === 1 ? '' : 's'} that pass the quality gate address "${c.step_label}" through ${c.intervention_name.toLowerCase()} (${c.supply_any} including those that fail it). You ${stateText(c.step_state)} this step.`,
      profile: plan.profile,
      evidence_note: c.verdict.text,
      gap_level: c.verdict.level,
      literature: c.evidence ? { query: c.evidence.query, papers_total: c.evidence.papers_total, top_papers: c.evidence.top_papers.slice(0, 3), recent_grants: c.evidence.recent_grants, search_url: c.evidence.search_url } : null,
      people: [...literaturePeople(c.evidence), ...publicPeople(c, t, opportunities)].filter((p, i, arr) => arr.findIndex((x) => x.name.toLowerCase() === p.name.toLowerCase()) === i).slice(0, 8),
      private_talent: matchTalent(talent, c),
    };
  });
}
function stateText(st) { return { agree: 'accept the standard argument for', emphasised: 'stressed', partly: 'partly accept', depart: 'doubt', unanswered: 'did not discuss', reject_framing: 'reject the framing of' }[st] || 'discussed'; }
function fill(s, c) { return s.replaceAll('{step}', c.step_label.toLowerCase()).replaceAll('{template}', c.template_name); }

// People from public sources only: authors of the template's sources, and people who publicly listed
// related work on Manifund or grantmaking.ai. Professional information only, each with its source.
function publicPeople(c, t, opportunities) {
  const people = [];
  // Related public work first: listings of the same kind of work, then authors of the most relevant sources.
  const related = opportunities
    .filter((o) => (o._ivs?.[c.intervention]?.score || 0) >= 0.5 && o.source !== 'private' && (o.who?.org?.name || looksLikeName(o.who?.lead_name)))
    .sort((a, b) => (b._ivs[c.intervention].score) - (a._ivs[c.intervention].score))
    .slice(0, 3);
  for (const o of related) {
    people.push({ name: o.who.org?.name || o.who.lead_name, basis: `Publicly listed related work on ${o.source_label}: "${o.title}". Listing details are claimed by the applicant.`, source_url: o.source_url, kind: o.who.org ? 'organisation' : 'listed project lead' });
  }
  const rankedSources = [...(t?.sources || [])]
    .map((src) => ({ src, rel: (classify({ summary: `${src.title} ${src.summary || ''}`, lay: true })[c.intervention]?.score || 0) + (src.role === 'primary' ? 0.05 : 0) }))
    .sort((a, b) => b.rel - a.rel)
    .slice(0, 2)
    .map((x) => x.src);
  for (const s of rankedSources) {
    for (const a of String(s.author || '').split(/,| and |&/).map((x) => x.trim()).filter((x) => x && !/et al|staff|team|unknown/i.test(x) && x.split(' ').length <= 4).slice(0, 3)) {
      people.push({ name: a, basis: `Author of "${s.title}" (${s.publisher || 'publication'}, ${s.year || 'n.d.'}), a source for the ${t.name} template.`, source_url: s.url, kind: 'author' });
    }
  }
  const seen = new Set();
  return people.filter((p) => { const k = p.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6)
    .map((p) => ({ ...p, label: 'Suggestion for you to check. Public professional information only; no contact details.' }));
}

// A lead name from a listing is used only if it looks like a real person's name (two or more capitalised words).
function looksLikeName(n) { return typeof n === 'string' && /^[A-Z\u00C0-\u017F][\p{L}'.-]+(\s+[A-Z\u00C0-\u017F][\p{L}'.-]+)+$/u.test(n.trim()) && n.length < 50; }

// People from publication records: authors of recent papers on this step and kind of work.
function literaturePeople(ev) {
  if (!ev?.authors?.length) return [];
  return ev.authors.filter((a) => a.name && a.name.split(' ').length >= 2).slice(0, 4).map((a) => ({
    name: a.name,
    basis: `Author of ${a.papers.length > 1 ? `${a.papers.length} recent papers` : 'a recent paper'} on this topic, e.g. "${a.papers[0].title}" (${a.papers[0].year || 'n.d.'}). Found by searching OpenAlex (titles and abstracts since two years ago) for "${ev.query}".`,
    source_url: a.papers[0].url, kind: 'publication author',
    label: 'Suggestion for you to check. Public professional information only; no contact details.',
  }));
}

function matchTalent(rows, c) {
  if (!rows.length) return { connected: false, matches: [] };
  const matches = rows.map((r) => {
    const ivs = classify({ body: `${r.skills || ''} ${r.notes || ''} ${r.role || ''}` });
    return { name: r.name, role: r.role || null, score: ivs[c.intervention]?.score || 0, evidence: ivs[c.intervention]?.hits || [] };
  }).filter((m) => m.score >= 0.3).sort((a, b) => b.score - a.score).slice(0, 5);
  return { connected: true, matches };
}
