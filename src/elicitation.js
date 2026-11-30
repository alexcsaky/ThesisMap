// Conversational elicitation. A small state machine that follows the rules in docs/elicitation-research.md
// (A1..A15). The funder's words are stored verbatim as statements; everything the tool infers is stored
// separately and labelled as an inference with links to the statements it rests on.
import { loadLibrary } from './library.js';
import { classify } from './classify.js';
import { jsonCall, llmStatus } from './llm.js';
import { newId } from './store.js';
import { money } from './records.js';

const MAX_TEMPLATES_FOR_CRUX = 2;
const MAX_CRUXES_PER_TEMPLATE = 2;
const now = () => new Date().toISOString();

// Stages in order. 'progress' is shown to the funder (A14).
export const STAGES = ['goal', 'worry', 'worry_more', 'confirm', 'crux', 'past', 'grant_size', 'budget', 'constraints', 'summary', 'first_read', 'results'];

export function newSession({ persona = null } = {}) {
  const s = {
    id: newId(),
    created_at: now(),
    persona,
    stage: 'goal',
    turns: [],
    statements: [],
    inferences: [],
    matches: [],
    crux_queue: [],
    crux_pos: 0,
    pending_challenge: null,
    funder: { templates: [], money: { typical_grant: {}, total_budget: null }, constraints: { exclude_interventions: [], notes: [] } },
    first_read: null,
    shown: [],
    decisions: [],
    events: [{ at: now(), type: 'session_started', llm: llmStatus() }],
  };
  ask(s, 'goal', 'What do you most want your AI safety giving to change? Answer in your own words; a sentence or two is plenty.', { hint: 'For example: what would be different in five years if your grants worked?' });
  return s;
}

function tool(s, text, extra = {}) {
  const t = { id: `t${s.turns.length + 1}`, role: 'tool', at: now(), text, ...extra };
  s.turns.push(t);
  return t;
}
function ask(s, stage, text, extra = {}) {
  s.stage = stage;
  return tool(s, text, { stage, progress: progress(stage), ...extra });
}
function progress(stage) {
  const i = STAGES.indexOf(stage);
  return { step: Math.max(1, i + 1), of: STAGES.length - 1 };
}
function addStatement(s, kind, text, ref = {}) {
  const turn = { id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text, stage: s.stage };
  s.turns.push(turn);
  const st = { id: `q${s.statements.length + 1}`, turn_id: turn.id, kind, text, at: turn.at, ref };
  s.statements.push(st);
  return st;
}
function addInference(s, kind, text, basis = [], extra = {}) {
  const inf = { id: `i${s.inferences.length + 1}`, kind, text, basis, at: now(), label: 'Tool inference', ...extra };
  s.inferences.push(inf);
  return inf;
}

// ---------- template matching ----------
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function phraseHits(text, phrases) {
  const T = ` ${text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ')} `;
  return phrases.filter((p) => new RegExp(`\\s${esc(p.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').trim())}`).test(T));
}
// Looser match for lay phrasing: every content word of the phrase appears (by stem) in one sentence.
const STOPW = new Set(['the', 'and', 'that', 'with', 'from', 'into', 'than', 'they', 'them', 'their', 'what', 'when', 'will', 'would', 'this', 'there', 'being', 'have', 'does', 'doing', 'until', 'about', 'ours']);
const stem = (w) => (w.length >= 6 ? w.slice(0, 5) : w);
function looseHits(text, phrases) {
  const sentences = text.toLowerCase().split(/[.!?;\n]+/).map((x) => new Set((x.match(/[a-z']+/g) || []).map(stem)));
  return phrases.filter((p) => {
    const words = (p.toLowerCase().match(/[a-z']+/g) || []).filter((w) => w.length >= 4 && !STOPW.has(w));
    if (words.length < 2) return false;
    return sentences.some((set) => words.every((w) => set.has(stem(w))));
  });
}

export async function matchTemplates(statements) {
  const { templates } = loadLibrary();
  const scores = templates.map((t) => {
    const evidence = [];
    let w = 0;
    for (const st of statements) {
      const exact = phraseHits(st.text, t.match_keywords || []);
      const loose = looseHits(st.text, (t.match_keywords || []).filter((k) => !exact.includes(k)));
      const hits = [...exact, ...loose];
      if (hits.length) { evidence.push({ statement_id: st.id, phrases: hits }); w += exact.reduce((a, h) => a + (h.includes(' ') ? 1.5 : 1), 0) + 0.8 * loose.length; }
    }
    return { template: t.id, name: t.name, score: +(1 - Math.exp(-w / 3)).toFixed(3), evidence, method: 'keywords' };
  });
  // Optional LLM pass: can raise a score and add verbatim quotes; never lowers keyword evidence.
  const llm = await llmMatch(statements, templates);
  if (llm) {
    for (const m of llm) {
      const row = scores.find((x) => x.template === m.id);
      if (!row) continue;
      const quotes = (m.quotes || []).filter((q) => q && statements.some((st) => st.text.includes(q)));
      if (m.score > row.score) { row.score = +m.score.toFixed(3); row.method = 'llm+keywords'; }
      for (const q of quotes) {
        const st = statements.find((x) => x.text.includes(q));
        row.evidence.push({ statement_id: st.id, phrases: [q], via: 'llm' });
      }
      if (m.why) row.llm_why = m.why;
    }
  }
  return scores.sort((a, b) => b.score - a.score);
}

async function llmMatch(statements, templates) {
  if (!llmStatus().enabled) return null;
  const sys = 'You match a funder\'s own description of how AI could go wrong to standard threat-model templates. Score each template 0-1 for how well it captures what the funder actually said (not what they might believe). Quote only exact substrings of the funder\'s words as evidence. Be conservative.';
  const user = `FUNDER STATEMENTS:\n${statements.map((s) => `[${s.id}] ${s.text}`).join('\n')}\n\nTEMPLATES:\n${templates.map((t) => `- ${t.id}: ${t.name}. ${t.one_line}`).join('\n')}`;
  const schema = { type: 'object', additionalProperties: false, required: ['matches'], properties: { matches: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'score', 'quotes', 'why'], properties: { id: { type: 'string' }, score: { type: 'number' }, quotes: { type: 'array', items: { type: 'string' } }, why: { type: 'string' } } } } } };
  const r = await jsonCall(sys, user, schema);
  return r?.matches || null;
}

// ---------- crux stance ----------
const GENERIC_DEPART = ['disagree', "don't think", 'do not think', "don't buy", 'not convinced', 'unconvinced', 'unlikely', 'overrated', 'overstated', 'i doubt', 'doubtful', 'not really', 'wrong', 'mistaken', 'sceptical', 'skeptical', 'differs', 'different', 'no,', 'not how', 'less worried', 'not worried'];
const GENERIC_AGREE = ['agree', 'yes', 'that matches', 'same', "doesn't differ", 'does not differ', 'right', 'exactly', 'broadly', 'pretty much', 'that is my view', "that's my view"];
const EMPHASIS = ['key step', 'most important', 'crucial', 'the main', 'biggest', 'central', 'this is the crux', 'critical'];
const REASON = /\b(because|since|given|evidence|seen|data|so that|therefore|for example|e\.g\.|for instance|historically|track record|experience|in practice|research|paper|study)\b/i;

export async function cruxStance(text, crux) {
  const t = text.toLowerCase();
  const dep = phraseHits(t, [...(crux.depart_keywords || []), ...GENERIC_DEPART]);
  const agr = phraseHits(t, [...(crux.agree_keywords || []), ...GENERIC_AGREE]);
  let stance = 'partly';
  if (dep.length && !agr.length) stance = 'depart';
  else if (agr.length && !dep.length) stance = 'agree';
  let method = 'keywords';
  if (llmStatus().enabled) {
    const schema = { type: 'object', additionalProperties: false, required: ['stance', 'emphasised'], properties: { stance: { type: 'string', enum: ['agree', 'partly', 'depart', 'reject_framing'] }, emphasised: { type: 'boolean' } } };
    const r = await jsonCall('Classify how a funder\'s reply relates to the standard argument for one step of an AI threat model. agree = no real difference; partly = accepts some of it; depart = disagrees with the step; reject_framing = rejects the question or framing. emphasised = they say this step is especially important.', `STANDARD ARGUMENT: ${crux.standard_view}\n\nFUNDER REPLY: ${text}`, schema, { maxTokens: 500 });
    if (r) { stance = r.stance; method = 'llm'; if (r.emphasised && stance === 'agree') stance = 'emphasised'; }
  }
  if (method === 'keywords' && stance === 'agree' && phraseHits(t, EMPHASIS).length) stance = 'emphasised';
  return { stance, method, depart_phrases: dep, agree_phrases: agr };
}

// ---------- money and constraints ----------
export function parseAmounts(text) {
  const out = [];
  const re = /(?:\$|£|€|usd\s*)?\s*(\d+(?:[.,]\d+)*)\s*(k|thousand|m|mn|million|bn|billion)?\b/gi;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    let n = parseFloat(m[1].replace(/,/g, ''));
    const unit = (m[2] || '').toLowerCase();
    if (unit === 'k' || unit === 'thousand') n *= 1e3;
    else if (['m', 'mn', 'million'].includes(unit)) n *= 1e6;
    else if (['bn', 'billion'].includes(unit)) n *= 1e9;
    const hasCurrency = /[$£€]|usd/i.test(raw);
    if (!unit && !hasCurrency && n < 1000) continue; // bare small numbers ("2 years") are not money
    out.push(n);
  }
  return out;
}

export function parseGrantSize(text) {
  const a = parseAmounts(text);
  if (!a.length) return {};
  if (a.length === 1) return { low: a[0], high: a[0], best: a[0] };
  const sorted = [...a].sort((x, y) => x - y);
  const usually = text.match(/(usually|typically|normally|mostly|best guess|around|about)\s*(?:\$|£|€)?\s*(\d[\d.,]*\s*(?:k|m|thousand|million)?)/i);
  let best = usually ? parseAmounts(usually[0])[0] : null;
  if (!best) best = a.length >= 3 ? a[2] : Math.round(Math.sqrt(sorted[0] * sorted[sorted.length - 1]));
  return { low: sorted[0], high: sorted[sorted.length - 1], best };
}

const EXCLUDE_PATTERNS = [
  [/no (policy|governance|politic)/i, 'governance-policy'],
  [/no (comms|communications|advocacy|media|outreach)/i, 'comms-advocacy'],
  [/no (field[- ]?building|training programmes?|fellowships?|community)/i, 'field-building'],
  [/no (interp|interpretability)/i, 'interp'],
  [/no (evals?|evaluations?|benchmarks?)/i, 'evals'],
  [/no (theory|agent foundations|theoretical)/i, 'agent-foundations'],
  [/no (forecasting|strategy research)/i, 'strategy-forecasting'],
  [/no (compute|hardware)/i, 'compute-governance'],
  [/no (international|treat)/i, 'international-coordination'],
];
export function parseConstraints(text) {
  const c = { exclude_interventions: [], exclude_keywords: [], organisations_only: false, max_ask_usd: null, applied: [], not_applied: [] };
  for (const [re, id] of EXCLUDE_PATTERNS) if (re.test(text)) { c.exclude_interventions.push(id); c.applied.push(`Exclude ${id} work`); }
  if (/no lobby/i.test(text)) { c.exclude_keywords = ['lobby']; c.applied.push('Exclude listings that mention lobbying'); }
  if (/(organi[sz]ations? only|only organi[sz]ations?|no individuals|not individuals|registered (charit|non-?profit)|only (orgs|charities))/i.test(text)) { c.organisations_only = true; c.applied.push('Organisations only'); }
  const max = text.match(/(max(imum)?|no more than|up to|cap(ped)? at|under)(\s+[a-z]+){0,2}\s*(?:\$|£|€)?\s*\d[\d.,]*\s*(k|m|thousand|million)?/i);
  if (max) { c.max_ask_usd = parseAmounts(max[0])[0] || null; if (c.max_ask_usd) c.applied.push(`Maximum ask ${money(c.max_ask_usd)}`); }
  const residue = text.split(/[.;\n]/).map((x) => x.trim()).filter((x) => x && !EXCLUDE_PATTERNS.some(([re]) => re.test(x)) && !/no lobby/i.test(x) && !/organi[sz]ations? only|individuals|max|no more than|up to|cap/i.test(x) && !/^(none|no|nothing|n\/a|no constraints)\.?$/i.test(x));
  c.not_applied = residue;
  return c;
}

// ---------- the conversation ----------
/** Advance the conversation with the funder's input: { text, choice, statuses }. Mutates and returns session. */
export async function advance(s, input = {}) {
  const text = (input.text || '').trim();
  const choice = input.choice || null;
  s.events.push({ at: now(), type: 'reply', stage: s.stage, choice, chars: text.length });

  switch (s.stage) {
    case 'goal': {
      if (!text) return remind(s, 'A sentence in your own words is enough.');
      addStatement(s, 'goal', text);
      ask(s, 'worry', 'In your own words, how do you think things could go badly wrong with AI? Tell it as a story if that helps: what happens first, and what follows.', { hint: 'No need to use technical terms. I will only show you standard threat models after you have told me yours.' });
      return s;
    }
    case 'worry': {
      if (!text) return remind(s, 'Even a rough sketch helps: what goes wrong first?');
      addStatement(s, 'worry', text);
      ask(s, 'worry_more', 'Is there anything else on how it goes wrong: a second route, or a part of the story you would stress?', { chips: [{ label: 'Nothing to add', choice: 'skip' }] });
      return s;
    }
    case 'worry_more': {
      if (text && choice !== 'skip') addStatement(s, 'worry', text);
      else s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(nothing to add)', stage: s.stage });
      const worries = s.statements.filter((x) => x.kind === 'worry' || x.kind === 'goal');
      s.matches = await matchTemplates(worries);
      const { templates } = loadLibrary();
      let shown = s.matches.filter((m) => m.score >= 0.2).slice(0, 3);
      const weak = !shown.length;
      if (weak) shown = s.matches.slice(0, templates.length);
      for (const m of shown) {
        const phrases = m.evidence.flatMap((e) => e.phrases.map((p) => ({ p, sid: e.statement_id })));
        addInference(s, 'template_match', `Your account resembles "${m.name}" (match ${Math.round(m.score * 100)}%).`, [...new Set(phrases.map((x) => x.sid))], { template: m.template, phrases: phrases.map((x) => x.p).slice(0, 6), method: m.method });
      }
      ask(s, 'confirm', weak
        ? 'I could not match your account confidently to a standard threat model. Here is the whole library. Mark any that fit, or keep your own chain.'
        : 'Tool inference: your account sounds closest to these standard threat models. Each shows the words of yours it rests on. Mark each one; you can reject any of them, or keep your own chain instead.', {
        card: { type: 'template_confirm', options: shown.map((m) => ({ id: m.template, name: m.name, score: m.score, phrases: [...new Set(m.evidence.flatMap((e) => e.phrases))].slice(0, 6), one_line: loadLibrary().templateById[m.template]?.one_line, why: m.llm_why || null })) },
      });
      return s;
    }
    case 'confirm': {
      const statuses = input.statuses || {};
      const own = choice === 'own_chain';
      const { templateById } = loadLibrary();
      s.funder.templates = [];
      const lines = [];
      for (const [id, st] of Object.entries(statuses)) {
        if (!templateById[id]) continue;
        const status = { fits: 'confirmed', partly: 'partly', no: 'rejected' }[st] || 'inferred_unconfirmed';
        s.funder.templates.push({ id, status, steps: {}, notes: [] });
        lines.push(`${templateById[id].name}: ${st === 'fits' ? 'fits' : st === 'partly' ? 'partly fits' : st === 'no' ? 'does not fit' : 'unmarked'}`);
      }
      s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: own ? 'None fit. Use my own chain.' : lines.join('; ') || '(no marks)', stage: s.stage });
      s.events.push({ at: now(), type: 'template_marks', statuses, own_chain: own });
      if (own || !s.funder.templates.some((t) => t.status === 'confirmed' || t.status === 'partly')) {
        buildOwnChain(s);
      }
      buildCruxQueue(s);
      return nextCrux(s);
    }
    case 'crux': {
      const item = s.crux_queue[s.crux_pos];
      const { templateById } = loadLibrary();
      const t = templateById[item.template];
      const crux = t.cruxes.find((c) => c.id === item.crux);
      const ft = s.funder.templates.find((x) => x.id === t.id);
      if (s.pending_challenge) {
        // The funder is explaining a departure.
        if (choice === 'accept') {
          // Additive: having seen the challenge, the funder adopts the consensus view on this step (an accepted
          // amendment). Their words, if any, are kept verbatim; the step is weighted as agreed from now on.
          const st = addStatement(s, 'crux_amendment', text || 'I accept the consensus view on this step.', { template: t.id, crux: crux.id, step: crux.step, choice: 'accept' });
          ft.steps[crux.step] = 'agree';
          ft.notes.push({ crux: crux.id, step: crux.step, reasoning: 'accepted consensus', statement_id: st.id });
          addInference(s, 'crux_stance', `Position revised after the challenge: now agrees with the standard argument on "${stepLabel(t, crux.step)}".`, [st.id], { template: t.id, step: crux.step, crux: crux.id });
          s.pending_challenge = null;
          s.crux_pos++;
          return nextCrux(s);
        }
        if (choice === 'skip' || !text) {
          s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(skipped)', stage: s.stage });
          ft.notes.push({ crux: crux.id, step: crux.step, reasoning: 'not given' });
        } else {
          const st = addStatement(s, 'crux_reason', text, { template: t.id, crux: crux.id, step: crux.step });
          const explained = REASON.test(text) || text.length > 140;
          ft.notes.push({ crux: crux.id, step: crux.step, reasoning: explained ? 'explained' : 'brief', statement_id: st.id });
          addInference(s, 'reasoning_check', explained ? 'Reason given for departing from the standard argument.' : 'Departure stated briefly; no reason or evidence given yet.', [st.id], { template: t.id, step: crux.step, crux: crux.id, explained });
        }
        s.pending_challenge = null;
        s.crux_pos++;
        return nextCrux(s);
      }
      // First reply to the crux question.
      if (choice === 'skip') {
        s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(skipped)', stage: s.stage });
        s.crux_pos++;
        return nextCrux(s);
      }
      const choiceMap = { same: 'agree', partly: 'partly', differs: 'depart', reject: 'reject_framing' };
      let stance, method = 'choice', departPhrases = [];
      if (choice && choiceMap[choice]) stance = choiceMap[choice];
      if (text) {
        const r = await cruxStance(text, crux);
        if (!stance) { stance = r.stance; method = r.method; }
        departPhrases = r.depart_phrases;
        if (stance === 'agree' && r.stance === 'emphasised') stance = 'emphasised';
      }
      const display = text || { agree: 'It doesn\'t differ.', partly: 'Partly.', depart: 'It differs.', reject_framing: 'I reject this framing.' }[stance];
      const st = addStatement(s, 'crux', display, { template: t.id, crux: crux.id, step: crux.step, choice });
      ft.steps[crux.step] = stance;
      addInference(s, 'crux_stance', `Read as: ${stanceLabel(stance)} on "${stepLabel(t, crux.step)}".`, [st.id], { template: t.id, step: crux.step, crux: crux.id, stance, method });
      if (['depart', 'partly', 'reject_framing'].includes(stance)) {
        s.pending_challenge = { template: t.id, crux: crux.id };
        const dep0 = pickDeparture(crux, text, departPhrases);
        const dep = dep0 ? { ...dep0, source_title: dep0.source ? (t.sources.find((x) => x.url === dep0.source)?.title || null) : null } : null;
        const body = stance === 'reject_framing'
          ? 'Noted that you reject the framing. How would you frame this step instead, and why?'
          : `That differs from the usual argument. ${dep ? `A known version of that position is: "${dep.view}" If that is close to yours, it would mean: ${dep.implication}${dep.source ? '' : ''} ` : ''}What is your reasoning, and what would change your mind about this step?`;
        ask(s, 'crux', body, { chips: [{ label: 'Skip', choice: 'skip' }, { label: 'I accept the consensus view after all', choice: 'accept' }], departure: dep || null, sub: 'challenge', ref: { template: t.id, crux: crux.id, step: crux.step } });
        return s;
      }
      s.crux_pos++;
      return nextCrux(s);
    }
    case 'past': {
      if (text && choice !== 'skip') addStatement(s, 'past_grants', text);
      else s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(skipped)', stage: s.stage });
      ask(s, 'grant_size', 'Roughly what do you give per grant? A low, a high and a best guess is fine.', { hint: 'For example: "$20k to $150k, usually about $50k".' });
      return s;
    }
    case 'grant_size': {
      const g = parseGrantSize(text);
      if (!g.best) return remind(s, 'I could not read an amount. Try something like "$25k to $100k, usually $50k".');
      addStatement(s, 'grant_size', text);
      s.funder.money.typical_grant = g;
      addInference(s, 'money', `Read as: typical grant ${money(g.best)} (range ${money(g.low)} to ${money(g.high)}).`, [s.statements.at(-1).id]);
      ask(s, 'budget', 'And roughly what is your total budget for grants over the next year?', { chips: [{ label: 'Prefer not to say', choice: 'skip' }] });
      return s;
    }
    case 'budget': {
      if (text && choice !== 'skip') {
        const a = parseAmounts(text);
        addStatement(s, 'budget', text);
        if (a.length) { s.funder.money.total_budget = Math.max(...a); addInference(s, 'money', `Read as: total budget ${money(s.funder.money.total_budget)}.`, [s.statements.at(-1).id]); }
      } else s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(prefer not to say)', stage: s.stage });
      ask(s, 'constraints', 'Anything you will not fund, or must have? For example: organisations only, no policy work, a maximum ask, a region.', { chips: [{ label: 'No constraints', choice: 'skip' }] });
      return s;
    }
    case 'constraints': {
      if (text && choice !== 'skip') {
        addStatement(s, 'constraints', text);
        const c = parseConstraints(text);
        s.funder.constraints = { ...c, text };
        addInference(s, 'constraints', c.applied.length ? `Applied as filters: ${c.applied.join('; ')}.` : 'No machine-applied filters.', [s.statements.at(-1).id], { not_applied: c.not_applied });
      } else s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: '(no constraints)', stage: s.stage });
      ask(s, 'summary', 'Here is what I heard, in your words, with my inferences labelled. What is wrong or missing?', { card: { type: 'summary' }, chips: [{ label: 'Looks right', choice: 'ok' }] });
      return s;
    }
    case 'summary': {
      if (text && choice !== 'ok') {
        addStatement(s, 'correction', text);
        const g = /grant|per|typical|usually/i.test(text) ? parseGrantSize(text) : {};
        if (g.best) { s.funder.money.typical_grant = g; addInference(s, 'money', `Corrected: typical grant ${money(g.best)}.`, [s.statements.at(-1).id]); }
        if (/budget|total/i.test(text)) { const a = parseAmounts(text); if (a.length) s.funder.money.total_budget = Math.max(...a); }
        const c = parseConstraints(text);
        if (c.applied.length) {
          s.funder.constraints.exclude_interventions = [...new Set([...(s.funder.constraints.exclude_interventions || []), ...c.exclude_interventions])];
          if (c.organisations_only) s.funder.constraints.organisations_only = true;
          if (c.max_ask_usd) s.funder.constraints.max_ask_usd = c.max_ask_usd;
        }
        ask(s, 'summary', 'Thanks, recorded in your words. Anything else wrong or missing?', { card: { type: 'summary' }, chips: [{ label: 'Looks right now', choice: 'ok' }] });
        return s;
      }
      s.turns.push({ id: `t${s.turns.length + 1}`, role: 'funder', at: now(), text: 'Looks right.', stage: s.stage });
      ask(s, 'first_read', 'Before you see anything the tool suggests: what would you fund today, and roughly how much? Name projects, organisations or kinds of work.', { hint: 'This is recorded as your first read, so we can show later where the tool agrees and differs. It cannot be edited afterwards.' });
      return s;
    }
    case 'first_read': {
      if (!text) return remind(s, 'Even "I don\'t know yet" is a useful first read.');
      const st = addStatement(s, 'first_read', text);
      s.first_read = { statement_id: st.id, text, at: st.at, locked: true, interventions: classify({ summary: text, lay: true }), amounts: parseAmounts(text) };
      s.stage = 'results';
      tool(s, 'Recorded. Your map and shortlist are ready.', { stage: 'results', progress: progress('results') });
      s.events.push({ at: now(), type: 'first_read_locked' });
      return s;
    }
    default:
      return s;
  }
}

function remind(s, text) { tool(s, text, { stage: s.stage, reminder: true }); return s; }
function stanceLabel(st) { return { agree: 'no real difference from the standard argument', partly: 'partly differs', depart: 'differs', reject_framing: 'rejects the framing', emphasised: 'agrees and stresses this step', unanswered: 'not discussed' }[st] || st; }
function stepLabel(t, sid) { return t.steps.find((x) => x.id === sid)?.label || sid; }

function pickDeparture(crux, text, phrases) {
  const deps = crux.common_departures || [];
  if (!deps.length) return null;
  if (!text) return deps[0];
  const words = new Set(text.toLowerCase().match(/[a-z]{5,}/g) || []);
  let best = deps[0], bestN = -1;
  for (const d of deps) {
    const n = (d.view.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => words.has(w)).length;
    if (n > bestN) { best = d; bestN = n; }
  }
  return best;
}

function buildOwnChain(s) {
  // The funder's own causal chain: their sentences become steps, each tagged with interventions.
  const worries = s.statements.filter((x) => x.kind === 'worry');
  const sentences = worries.flatMap((w) => (w.text.match(/[^.!?]+[.!?]*/g) || [w.text]).map((t) => ({ t: t.trim(), sid: w.id }))).filter((x) => x.t.length > 12).slice(0, 6);
  const steps = sentences.map((x, i) => {
    const ivs = classify({ summary: x.t, lay: true });
    const top = Object.entries(ivs).sort((a, b) => b[1].score - a[1].score).slice(0, 3).map(([k]) => k);
    return { id: `s${i + 1}`, label: x.t.length > 60 ? x.t.slice(0, 57) + '…' : x.t, description: x.t, statement_id: x.sid, interventions: top.length ? top : ['strategy-forecasting'] };
  });
  s.own_chain = { id: 'own-chain', name: 'Your own chain', family: 'funder', steps, cruxes: [], sources: [] };
  s.funder.templates.push({ id: 'own-chain', status: 'confirmed', steps: {}, notes: [] });
  addInference(s, 'own_chain', 'Built your own chain from your sentences; interventions per step are tool inferences.', worries.map((w) => w.id));
}

function buildCruxQueue(s) {
  const { templateById } = loadLibrary();
  const worryText = s.statements.filter((x) => x.kind === 'worry' || x.kind === 'goal').map((x) => x.text).join(' ');
  const ranked = s.funder.templates.filter((t) => t.status === 'confirmed' || t.status === 'partly').filter((t) => templateById[t.id])
    .sort((a, b) => (a.status === 'confirmed' ? -1 : 1) - (b.status === 'confirmed' ? -1 : 1) || (s.matches.find((m) => m.template === b.id)?.score || 0) - (s.matches.find((m) => m.template === a.id)?.score || 0))
    .slice(0, MAX_TEMPLATES_FOR_CRUX);
  s.crux_queue = [];
  for (const ft of ranked) {
    const t = templateById[ft.id];
    const scored = t.cruxes.map((c, i) => ({ c, i, dep: phraseHits(worryText, c.depart_keywords || []).length }))
      .sort((a, b) => b.dep - a.dep || a.i - b.i).slice(0, MAX_CRUXES_PER_TEMPLATE);
    for (const x of scored) s.crux_queue.push({ template: t.id, crux: x.c.id });
  }
  s.crux_pos = 0;
}

function nextCrux(s) {
  const { templateById } = loadLibrary();
  if (s.crux_pos >= s.crux_queue.length) {
    ask(s, 'past', 'Think of one grant, yours or anyone\'s, you would be glad to have made, and one you would regret. What separates them?', { chips: [{ label: 'Skip', choice: 'skip' }], hint: 'Optional. It helps show what you value in a grantee, in your words.' });
    return s;
  }
  const item = s.crux_queue[s.crux_pos];
  const t = templateById[item.template];
  const crux = t.cruxes.find((c) => c.id === item.crux);
  const src = crux.standard_source ? (t.sources.find((x) => x.url === crux.standard_source) || { url: crux.standard_source, title: crux.standard_source }) : t.sources[0];
  ask(s, 'crux', `On the step "${stepLabel(t, crux.step)}" in ${t.name}: this step is usually argued as follows.`, {
    card: { type: 'crux', template: t.id, template_name: t.name, step: crux.step, step_label: stepLabel(t, crux.step), question: crux.question, standard_view: crux.standard_view, source: src ? { title: src.title, url: src.url, author: src.author } : null, n: s.crux_pos + 1, of: s.crux_queue.length },
    followup: 'How does your view differ, if at all?',
    chips: [{ label: "It doesn't differ", choice: 'same' }, { label: 'Partly', choice: 'partly' }, { label: 'It differs', choice: 'differs' }, { label: 'I reject this framing', choice: 'reject' }, { label: 'Skip', choice: 'skip' }],
  });
  return s;
}

/** Template objects for this session: library templates plus the funder's own chain if they built one. */
export function sessionTemplates(s) {
  const { templateById } = loadLibrary();
  return s.funder.templates.map((ft) => (ft.id === 'own-chain' ? s.own_chain : templateById[ft.id])).filter(Boolean);
}
