# Status

Last updated: 29 Nov 2026, end of session 1 (Claude Code cloud session, branch `ccr-e2e99024-aueulw`).

## Current facts

- **Whole flow works end to end on real public data**, with no mocked stages: conversation → template matching → crux pushback → money and constraints → summary in the funder's words → locked first read → map + shortlist (gate and fit shown separately) → first-read comparison → gaps → decisions → exportable decision log. Checked in a browser at desktop and phone widths with no console errors; `npm test` passes (9 tests, including a full persona run on the real data).
- **Data** (`data/opportunities.json`, fetched 29 Nov 2026 01:37 UTC): 337 open opportunities, 226 Manifund proposals (AI safety causes, last 120 days), 120 grantmaking.ai funding asks, 9 merged duplicates. Both via official, documented, keyless APIs; see `docs/data-access.md`. Raw responses are cached locally in `data/cache/` (git-ignored); the committed file keeps structured fields, short excerpts and links.
- **Verified vs claimed**: verified = platform records (Manifund money movements; grantmaking.ai third-party grant records with source links; public named endorsements); everything the applicant writes is "claimed by applicant".
- **Gate result on the persona run**: 45 of 151 close matches pass the default gate. The fallback (show best fits, flagged) is implemented and tested, but did not trigger on real data with default settings.
- **Threat-model library**: 6 loss-of-control templates (scheming, power-seeking, gradual disempowerment, automated AI R&D, goal misgeneralisation, race to deploy), each with 5 or 6 steps, 4 cruxes, interventions per step and 6 sources including critiques. 52 source URLs verified on 29 Nov 2026 (`data/library/SOURCES.md`); metadata indexed via the LessWrong GraphQL API (`data/library/source-metadata.json`). BlueDot material not used: no terms of use found, and its public pages are course landing pages.
- **Elicitation**: rules A1 to A15 from `docs/elicitation-research.md` are implemented in `src/elicitation.js`. Funder statements are stored verbatim and shown verbatim on the map; inferences are labelled "Tool inference".
- **LLM assist is off** (no `ANTHROPIC_API_KEY` in this environment). Everything runs on the deterministic matcher. The Claude code path (`src/llm.js`, used for template matching and reading crux answers) is written but **has never been run**.
- **Reliability API**: client written to the public contract at etaklabs.com/developers (`POST /v1/reports`, poll `GET /v1/reports/{id}`), runs in the background, caches 14 days, shows "little public record" when evidence is thin, and checks organisations and cited bodies rather than lone individuals. Stubbed: never called, because no endpoint or key is set.
- **Private stack**: application and talent uploads (CSV/JSON) are stored only in `data/local/private/` and evaluated the same way as public options. Nothing private is preloaded. Sample CSVs in `public/` contain made-up rows marked EXAMPLE.
- **Demo persona**: a fictional funder plays through the real API in about 70 seconds (the target was about two minutes; the pacing can be slowed in `public/app.js`, `playDemo`).
- **Not deployed.** Runs locally with `npm start`; a `Dockerfile` is included.

### Spend (running estimate)

| Item | Estimate |
|---|---|
| Claude Code session 1 (this build, including two research subagents of about 150k and 280k tokens) | roughly $15 to $30, estimated from token volume at Opus 5.5 list prices; not measured |
| Anthropic API calls made by the app | $0 (no key set) |
| Reliability API | $0 (not called) |
| External data | $0 (free public APIs) |
| **Running total** | **about $15 to $30** |

## In progress

Nothing half-done. Next steps, in priority order:

1. Run the app once with `ANTHROPIC_API_KEY` set, before the demo, to exercise the LLM path; or leave it off (the deterministic path is the one that was tested).
2. Use Claude to tag opportunities with intervention types (batched and cached); keyword tagging is the weakest link in fit (e.g. off-topic words like "evals" in an incubator listing).
3. Breadth in the library beyond loss of control: misuse (bio, cyber), concentration of power.
4. Show in the UI which config version produced a ranking, and a simple admin view to edit `config/ranking.json`.

## Waiting on Alex

Defaults were chosen for each of these so work could carry on.

1. **Reliability API endpoint and key.** Default: stub. To connect, set `RELIABILITY_API_URL=https://etaklabs.com` and `RELIABILITY_API_KEY`. Please confirm the contract in `src/reliability.js` matches the API (score 0 to 100; fewer than 5 resolved claims or low confidence shown as "little public record").
2. **Anthropic key for the demo.** Default: off. Decide whether to show the LLM-assisted matcher on Monday; it is untested.
3. **robots.txt vs documented APIs.** Both Manifund and grantmaking.ai disallow `/api/` in robots.txt while publicly documenting those endpoints for programmatic use. Default: use the documented APIs at low rates with caching (ThesisMap is not a crawler). Consider telling both teams before wider use.
4. **Endorsements read from a public page.** grantmaking.ai's API does not expose endorsements, so they come from the public `/actively-fundraising` listing (robots-allowed, CC BY-SA). Default: on. Set `endorsements_from_public_pages: false` in `config/sources.json` to stop.
5. **Gate defaults.** Unproven teams may ask up to $60k; asks up to 4× the largest verified funding; at least 1 verified signal; endorsements count as track record. All in `config/ranking.json`. Please sanity-check against how you would judge.
6. **People in gap-finding.** Default: authors of the template sources, plus organisations and named leads who publicly listed related work on Manifund or grantmaking.ai, each with a source and labelled as a suggestion; no contact details. Confirm you are comfortable with naming applicants in this way.
7. **Committed data snapshot.** `data/opportunities.json` (public listings, short excerpts, links, attribution) is committed so a fresh clone works without an 11-minute ingest. Confirm, or switch to ingest-on-deploy.
8. **Deployment target.** Default: none. One `Dockerfile`; Railway (as used for the Reliability API) would work with a volume on `data/local/`.
9. **Spend cap.** None set yet.
