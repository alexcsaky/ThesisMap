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
| `ANTHROPIC_API_KEY` | Claude assists template matching and reading crux answers. Without it a deterministic matcher is used. |
| `THESISMAP_MODEL` | Model for the assist (default `claude-opus-5-5`). |
| `RELIABILITY_API_URL`, `RELIABILITY_API_KEY` | Turns on background reliability checks. Without them the client is a stub. |
| `PORT` | Default 3000. |

Deploy as one service with the `Dockerfile`, or `npm start` on any Node host. Mount `data/local/` on a persistent volume if decision logs should survive restarts.

## The flow

1. **Conversation**: what you want to change, how it goes wrong (your story first), which standard threat models fit, one crux at a time with the usual argument and its source, money, constraints, a summary in your words.
2. **First read**: what you would fund today, recorded and locked before any recommendation.
3. **Results**: where the tool agrees and differs with your first read; a map from your words through threat models and steps to options (select a node to filter); a shortlist with the gate result and the fit reasons shown separately; records labelled "verified" or "claimed by applicant".
4. **Gaps**: things that should exist but do not, as short plans, with a profile of who could do it and public people to check.
5. **Decisions**: fund, maybe or pass on each option; everything is kept in a local, exportable decision log.

Use **Demo persona** for a fictional funder that plays through the real flow in about two minutes.

## Docs

- `AGENTS.md`: project brief and rules
- `docs/STATUS.md`: current state, work in progress, decisions waiting on Alex
- `docs/data-access.md`: what Manifund and grantmaking.ai expose, and how we use it
- `docs/elicitation-research.md`: methods reviewed and the conversation rules adopted
- `docs/ranking.md`: gate and fit, and every config value
- `docs/integration.md`: endpoints for other grantmaking software
- `data/library/SOURCES.md`: threat-model sources and site terms
