// Summary of a session for listing it as a document on the shelf (additive fields for GET /api/sessions).
// The opening line is the funder's first goal statement, verbatim; nothing is paraphrased.
export function sessionSummary(s) {
  const goal = (s.statements || []).find((x) => x.kind === 'goal');
  return {
    id: s.id, created_at: s.created_at, stage: s.stage, persona: s.persona, decisions: (s.decisions || []).length,
    opening: goal ? goal.text : null,
    first_read_at: s.first_read?.at || null,
    templates: (s.funder?.templates || []).filter((t) => t.status !== 'rejected').map((t) => t.id),
    updated_at: s.updated_at || s.created_at,
  };
}
