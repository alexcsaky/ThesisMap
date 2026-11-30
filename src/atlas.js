// Atlas helpers (additive). Used by the map-first front end:
//   - liveMap: the map as it stands during the conversation, before any option is shown. Before the funder
//     marks threat models, the tool's candidate matches are included and labelled as tool inferences.
//   - whatIfSession: a copy of a session with chosen crux positions flipped, for a "what if I am wrong" preview.
//     The stored session is never changed; the funder's recorded words and stances stay as they were.
import { loadLibrary } from './library.js';
import { buildMap } from './results.js';
import { flipState } from './portfolio.js';
import { sessionTemplates } from './elicitation.js';

export function liveMap(session) {
  const map = buildMap(session, { shortlist: [] });
  const candidates = [];
  if (!session.funder.templates.length && session.matches?.length) {
    const { templateById } = loadLibrary();
    const shown = session.inferences.filter((i) => i.kind === 'template_match').map((i) => i.template);
    for (const m of session.matches.filter((x) => shown.includes(x.template))) {
      const t = templateById[m.template];
      if (!t) continue;
      const id = `t:${t.id}`;
      map.nodes.push({ id, col: 1, kind: 'template', text: t.name, status: 'candidate', template: t.id, one_line: t.one_line, score: m.score, inference: true });
      for (const e of m.evidence || []) {
        if (map.nodes.some((n) => n.id === `b:${e.statement_id}`)) map.edges.push({ from: `b:${e.statement_id}`, to: id, kind: 'matched', phrases: e.phrases });
      }
      candidates.push({ template: t.id, name: t.name, score: m.score, steps: t.steps.map((s) => ({ id: s.id, label: s.label })) });
    }
  }
  return { stage: session.stage, nodes: map.nodes, edges: map.edges, candidates };
}

/** flips: array of "templateId:stepId". Returns a deep copy with those steps flipped (agree <-> depart). */
export function whatIfSession(session, flips = []) {
  const s = JSON.parse(JSON.stringify(session));
  const applied = [];
  const templates = sessionTemplates(session);
  for (const f of [...new Set(flips.map(String))]) {
    const [tid, sid] = f.split(':');
    const ft = s.funder.templates.find((t) => t.id === tid);
    if (!ft || ft.status === 'rejected' || !sid) continue;
    if (!templates.find((t) => t.id === tid)?.steps?.some((st) => st.id === sid)) continue;
    const from = ft.steps?.[sid] || 'unanswered';
    const to = flipState(from);
    ft.steps = { ...(ft.steps || {}), [sid]: to };
    applied.push({ template: tid, step: sid, from, to });
  }
  return { session: s, applied };
}
