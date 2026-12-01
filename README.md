# ThesisMap

A working prototype of a decision tool for AI safety grantmakers. A short conversation draws out what a funder wants to change, how they think AI goes wrong, and their budget. ThesisMap matches their account to a library of threat models, pushes back where they depart from the standard argument, asks what they would fund today, and then shows a map from their own words to open funding options, ranked by a quality gate first and fit second, with a source and a status on every claim.

## Run it

```
npm install
npm start            # http://localhost:3000
```

Node 20 or later. No build step. The repo ships with a snapshot of open opportunities (`data/opportunities.json`, fetched 29 November 2026); refresh it with `npm run ingest` (about 11 minutes, because grantmaking.ai allows about 30 anonymous requests a minute).

Optional environment variables:

| Variable | Effect |
|---|---|
| `THESISMAP_ANTHROPIC_API_KEY` (or `ANTHROPIC_API_KEY`) | Claude assists template matching and crux answers, and powers the research agents' extraction, judging, structured reading, reviewer panel, delivery comparison and RFP drafts. Without it every step runs on public-API evidence and rules. |
| `THESISMAP_MODEL`, `THESISMAP_WORKER_MODEL` | Main model (default `claude-opus-5-5`) and the model for bulk per-application research (default: the main model). |
| `S2_API_KEY`, `GITHUB_TOKEN` | Optional: Semantic Scholar instead of OpenAlex for title search; higher GitHub rate limit. |
| `RELIABILITY_API_URL`, `RELIABILITY_API_KEY` | Turns on background reliability checks. Without them the client is a stub. |
| `PORT` | Default 3000. |

Deploy as one service with the `Dockerfile`, or `npm start` on any Node host. Mount `data/local/` on a persistent volume if decision logs should survive restarts.

## The flow

1. **Conversation**: what you want to change, how it goes wrong (your story first), which standard threat models fit, one crux at a time with the usual argument and its source, money, constraints, a summary in your words.
2. **First read**: what you would fund today, recorded and locked before any recommendation.
3. **Results**: where the tool agrees and differs with your first read; a map from your words through threat models and steps to options (select a node to filter); a shortlist with the gate result and the fit reasons shown separately; records labelled "verified" or "claimed by applicant".
4. **Gaps**: things that should exist but do not, as short plans, with a profile of who could do it and public people to check.
5. **Research and portfolio**: research agents check applicants' claims against public records, read their past delivery from Manifund reports, read each application's theory of change into steps, and gather review evidence (budget against comparable grants, similar work). A portfolio view spreads the budget and stress-tests it against the funder's own cruxes.
6. **Evaluation**: a back-test of the gate on historical grants, where funders override the tool, a blind set for experienced grantmakers, and a comparison with a plain chat model.
7. **Decisions**: fund, maybe or pass on each option; everything is kept in a local, exportable decision log.

Use **Demo persona** for a fictional funder that plays through the real flow in about two minutes.

## Docs

- `AGENTS.md`: project brief and rules
- `docs/CONTEXT.md`: hand-over for a new agent, written for UI, UX and front-end work
- `docs/STATUS.md`: current state, work in progress, decisions waiting on Alex
- `docs/overnight/REVIEW.md`: on the `claude/overnight-a-console` branch, the hand-over for Version A (the Console front end): how to run it, the demo script, engine changes and known issues
- `docs/data-access.md`: what Manifund and grantmaking.ai expose, and how we use it
- `docs/elicitation-research.md`: methods reviewed and the conversation rules adopted
- `docs/ranking.md`: gate and fit, and every config value
- `docs/research-agents.md`: what each research agent does, its statuses and keys
- `docs/evaluation.md`: the back-test of the gate
- `docs/integration.md`: endpoints for other grantmaking software
- `data/library/SOURCES.md`: threat-model sources and site terms
