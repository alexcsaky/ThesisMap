# ThesisMap: project brief

A decision tool for AI safety grantmakers. It draws out a funder's values and beliefs about the future, maps them onto threat models, and returns the funding options most likely to produce the change they want, sized to what they give per grant. Owner: Alex. Demo: Monday 30 November 2026, to someone who works on automated grantmaking, so the end-to-end flow matters more than polish on any one stage.

## Why it exists (use this to make judgement calls)

- It is an option mapper applied to money: beliefs and a budget go in, concrete options come out. It strengthens the funder's own judgement rather than replacing it, so the funder's reasoning stays visible and theirs.
- It must be clearly better than asking a chat model for grant ideas. The four things that make it better, to protect above everything else:
  1. a structured threat-model library behind the conversation (`data/library/`);
  2. pushback where the funder departs from the standard argument (`src/elicitation.js`, crux stage);
  3. a source and a status on every claim ("verified" or "claimed by applicant");
  4. a quality gate before fit (`src/ranking.js`).
- Listings on funding platforms are self-reported. Credibility depends on separating what is verified from what an applicant claims. Never present an applicant's claims as facts.
- A good idea from a team that cannot use the money well is not fundable, so quality is a gate, not a weight. If nothing that fits passes the gate, show the best fits anyway, flagged as possibly low quality but the only close match.
- The gate/fit balance will be tuned over time: every weight and threshold lives in `config/ranking.json`, re-read on each request.
- Long-term pitch is network scale: funders connect their own application stacks and talent pools. Show where those connections go (`/api/v1/*`, the "Your data & connections" view), keep private data local (`data/local/`, git-ignored), and present them as integration points other grantmaking software can call, not a replacement for it.

## Rules

- No credentials in the repo. Keys come from environment variables (`THESISMAP_ANTHROPIC_API_KEY` or `ANTHROPIC_API_KEY`, `RELIABILITY_API_URL`, `RELIABILITY_API_KEY`, optional `S2_API_KEY`, `GITHUB_TOKEN`).
- Research agents (`src/research/`) gather evidence with public APIs first and only then let Claude judge it. Tool research has its own status ("supported by tool research", "partly supported", "contradicted", "not found", "could not check") and is never called "verified". Any quote from Claude must be checked as an exact substring; any web verdict must cite a URL the search actually returned. See `docs/research-agents.md`.
- Check terms and robots rules before fetching from a site; prefer official APIs; store summaries and links, not full copies of posts. See `docs/data-access.md`.
- Cache everything fetched from outside with URL and fetch date (`src/cache.js` writes `data/cache/`, git-ignored).
- The funder's statements are stored verbatim and shown back in their own words; tool inferences are labelled and kept separate.
- Ask for the funder's first read before showing recommendations; it is locked once recorded.
- Named people (gap-finding): professional public information only, each with a source, labelled as a suggestion for the funder to check, never contact details.
- British English in all user-facing text and docs.
- Where a decision from Alex is needed, pick a sensible default, carry on, and list it under "Waiting on Alex" in `docs/STATUS.md`.
- Keep a running estimate of spend in `docs/STATUS.md`. Update and commit `docs/STATUS.md` at the end of every session.

## Layout

```
src/server.js         HTTP server and JSON API (no framework, no build step)
src/elicitation.js    conversation state machine (rules A1..A15 from docs/elicitation-research.md)
src/library.js        loads threat-model templates and intervention taxonomy
src/classify.js       keyword tagging of text with intervention types
src/ranking.js        quality gate, then fit; reads config/ranking.json
src/results.js        map, first-read comparison, gap-finding
src/reliability.js    background client for the external reliability API (stub until configured)
src/private.js        private application and talent uploads (local only)
src/persona.js        optional fictional demo funder
src/llm.js            optional Claude layer (JSON calls, web research); everything has a deterministic fallback
src/research/         research agents: tools.js (APIs), claims.js, delivery.js, structure.js, review.js, gaps.js, runner.js
src/portfolio.js      budget allocation with diversity, others-likely-to-fund, crux-flip robustness
src/evaluation.js     override analysis, blind set for grantmakers, ratings import
src/ingest/*.js       Manifund and grantmaking.ai ingestion (official APIs)
scripts/ingest.js     refresh data/opportunities.json
scripts/ingest-sources.js  refresh template source metadata
scripts/research.js   run research agents over opportunities (data/research/), --gaps for literature evidence
scripts/backtest.js   back-test the gate on historical Manifund grants (data/eval/backtest.json)
scripts/ablation.js   compare with a plain chat model (needs a Claude key)
data/library/         templates/*.json, interventions.json, gap-plans.json, gap-queries.json, SOURCES.md
data/research/        per-application research results and _gap-evidence.json (public data, committed)
data/eval/            back-test and ablation results
config/ranking.json   all gate and fit weights and thresholds
public/               the UI (plain HTML, CSS, JS)
docs/                 CONTEXT.md (hand-over for UI work), STATUS.md, data-access.md, elicitation-research.md, ranking.md, integration.md
test/                 node --test
```

## Commands

```
npm install          # one dependency: @anthropic-ai/sdk (optional at runtime)
npm start            # http://localhost:3000
npm run ingest       # refresh opportunities (about 11 minutes cold; grantmaking.ai rate limit)
npm run ingest:sources
node scripts/research.js --skip-done   # about 2 hours for all applications without a key
node scripts/backtest.js
npm test
```
