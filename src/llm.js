// Optional Claude layer. Every caller has a deterministic fallback, so the whole flow runs without a key.
// The LLM never writes the funder's words or an applicant's claims: it classifies, judges evidence that the
// code has gathered, and must quote verbatim spans, which callers check before using.
//
// Key: THESISMAP_ANTHROPIC_API_KEY (preferred) or ANTHROPIC_API_KEY.
// Base URL: THESISMAP_ANTHROPIC_BASE_URL, else https://api.anthropic.com (deliberately ignores any
// ANTHROPIC_BASE_URL set for other tools in the shell).
let client = null;
let disabledReason = null;
export const usage = { calls: 0, input_tokens: 0, output_tokens: 0, web_searches: 0 };

const apiKey = () => process.env.THESISMAP_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '';
const model = () => process.env.THESISMAP_MODEL || 'claude-opus-5-5';
export const workerModel = () => process.env.THESISMAP_WORKER_MODEL || model();

export function llmStatus() {
  if (!apiKey()) return { enabled: false, reason: 'No THESISMAP_ANTHROPIC_API_KEY: research agents use evidence tools and deterministic rules only' };
  if (disabledReason) return { enabled: false, reason: disabledReason };
  return { enabled: true, model: model(), worker_model: workerModel() };
}

async function getClient() {
  if (client) return client;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  client = new Anthropic({ apiKey: apiKey(), baseURL: process.env.THESISMAP_ANTHROPIC_BASE_URL || 'https://api.anthropic.com' });
  return client;
}
function track(res) {
  usage.calls++;
  usage.input_tokens += res.usage?.input_tokens || 0;
  usage.output_tokens += res.usage?.output_tokens || 0;
  usage.web_searches += res.usage?.server_tool_use?.web_search_requests || 0;
}
function fail(e) {
  const status = e?.status;
  if (status === 401 || status === 403) disabledReason = `LLM disabled after auth error (${status})`;
  console.warn('[llm] call failed, using fallback:', e?.message || e);
  return null;
}

/** Ask for JSON matching `schema`. Returns parsed object or null on any failure. */
export async function jsonCall(system, user, schema, { maxTokens = 4000, effort = 'low', worker = false } = {}) {
  if (!llmStatus().enabled) return null;
  try {
    const c = await getClient();
    const res = await c.beta.messages.create({
      model: worker ? workerModel() : model(),
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort, format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    });
    track(res);
    if (res.stop_reason === 'refusal') return null;
    return JSON.parse(res.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  } catch (e) { return fail(e); }
}

/**
 * Web research with Claude's server-side web search, for claims no public API covers (for example
 * "worked at X"). Returns { text, sources:[{url,title}] } where sources are the pages the search returned.
 */
export async function webResearch(system, user, { maxUses = 4, maxTokens = 6000 } = {}) {
  if (!llmStatus().enabled) return null;
  try {
    const c = await getClient();
    const messages = [{ role: 'user', content: user }];
    let res;
    for (let turn = 0; turn < 3; turn++) {
      res = await c.beta.messages.create({
        model: workerModel(),
        max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium' },
        system,
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: maxUses }],
        messages,
      });
      track(res);
      if (res.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: res.content });
    }
    if (res.stop_reason === 'refusal') return null;
    const sources = [];
    for (const b of res.content) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r.url) sources.push({ url: r.url, title: r.title || r.url });
    }
    return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join(''), sources };
  } catch (e) { return fail(e); }
}

/** Pull the first JSON object out of free text. */
export function extractJson(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
