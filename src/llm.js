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

// List prices (USD) used for the running cost estimate; override with THESISMAP_PRICE_IN / _OUT per million tokens.
const PRICE = { in: Number(process.env.THESISMAP_PRICE_IN) || 4, out: Number(process.env.THESISMAP_PRICE_OUT) || 20, search: 0.01 };
/** Estimated cost in USD of a usage record (defaults to this process's running total). */
export function costUsd(u = usage) {
  return +((u.input_tokens * PRICE.in + u.output_tokens * PRICE.out) / 1e6 + u.web_searches * PRICE.search).toFixed(4);
}
const spendCap = () => Number(process.env.THESISMAP_SPEND_CAP_USD) || Infinity;

export function llmStatus() {
  if (!apiKey()) return { enabled: false, reason: 'No THESISMAP_ANTHROPIC_API_KEY: research agents use evidence tools and deterministic rules only' };
  if (disabledReason) return { enabled: false, reason: disabledReason };
  if (costUsd() >= spendCap()) return { enabled: false, reason: `Spend cap reached ($${spendCap()} per process, THESISMAP_SPEND_CAP_USD): using deterministic fallbacks` };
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
  // Cache writes and reads are billed as input too (at other rates); counted at the input price as an upper bound.
  usage.input_tokens += (res.usage?.input_tokens || 0) + (res.usage?.cache_creation_input_tokens || 0) + (res.usage?.cache_read_input_tokens || 0);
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
    // Sources and search errors from every turn (a pause_turn continuation keeps earlier results in `messages`).
    const blocks = [...messages.filter((m) => m.role === 'assistant').flatMap((m) => m.content), ...res.content];
    const sources = [], search_errors = [];
    for (const b of blocks) {
      if (b.type !== 'web_search_tool_result') continue;
      if (Array.isArray(b.content)) { for (const r of b.content) if (r.url && !sources.some((s) => s.url === r.url)) sources.push({ url: r.url, title: r.title || r.url }); }
      else if (b.content?.error_code) search_errors.push(b.content.error_code);
    }
    return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join(''), sources, search_errors };
  } catch (e) { return fail(e); }
}

/**
 * Find `quote` in `text` and return the exact original substring, or null. Tolerates only formatting noise the
 * model drops when quoting: Markdown backslash escapes (`invite\-only`), runs of whitespace, curly vs straight
 * quotes and dashes. The returned span is always copied from `text`, so what is shown stays verbatim.
 */
export function matchQuote(text, quote) {
  const t = String(text || ''), q = String(quote || '').trim();
  if (!q) return null;
  if (t.includes(q)) return q;
  const fold = (c) => ({ '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-' }[c] || c);
  // Normalised text with a map from each normalised character back to its index in the original.
  let norm = '', map = [];
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\' && /[\\`*_{}\[\]()#+\-.!|>~]/.test(t[i + 1] || '')) continue;
    if (/\s/.test(c)) { if (norm.endsWith(' ')) continue; norm += ' '; map.push(i); continue; }
    norm += fold(c); map.push(i);
  }
  const nq = [...q.replace(/\\(?=[\\`*_{}\[\]()#+\-.!|>~])/g, '').replace(/\s+/g, ' ')].map(fold).join('');
  const at = norm.indexOf(nq);
  if (at < 0) return null;
  return t.slice(map[at], map[at + nq.length - 1] + 1);
}

/** Pull a JSON object out of free text: a fenced ```json block first, then each balanced {...} in turn. */
export function extractJson(text) {
  const t = String(text || '');
  const fenced = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  for (const f of fenced) { try { const j = JSON.parse(f.trim()); if (j && typeof j === 'object') return j; } catch { /* next */ } }
  for (let i = t.indexOf('{'); i >= 0; i = t.indexOf('{', i + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let k = i; k < t.length; k++) {
      const ch = t[k];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try { const j = JSON.parse(t.slice(i, k + 1)); if (j && typeof j === 'object') return j; } catch { /* next start */ }
        break;
      }
    }
  }
  return null;
}
