// Optional LLM assist. Used only when ANTHROPIC_API_KEY is set; every caller has a deterministic fallback,
// so the whole flow runs without a key. The LLM never writes the funder's words: it only classifies, and any
// quote it returns is checked to be a verbatim substring of what the funder said.
let client = null;
let disabledReason = null;

export function llmStatus() {
  if (!process.env.ANTHROPIC_API_KEY) return { enabled: false, reason: 'ANTHROPIC_API_KEY not set: using the deterministic matcher' };
  if (disabledReason) return { enabled: false, reason: disabledReason };
  return { enabled: true, model: model() };
}
const model = () => process.env.THESISMAP_MODEL || 'claude-opus-5-5';

async function getClient() {
  if (client) return client;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  client = new Anthropic();
  return client;
}

/** Ask for JSON matching `schema`. Returns parsed object or null on any failure. */
export async function jsonCall(system, user, schema, { maxTokens = 2000 } = {}) {
  if (!llmStatus().enabled) return null;
  try {
    const c = await getClient();
    const res = await c.beta.messages.create({
      model: model(),
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    });
    if (res.stop_reason === 'refusal') return null;
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  } catch (e) {
    const status = e?.status;
    if (status === 401 || status === 403) disabledReason = `LLM disabled after auth error (${status})`;
    console.warn('[llm] call failed, using fallback:', e?.message || e);
    return null;
  }
}
