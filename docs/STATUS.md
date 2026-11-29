# Status

Last updated: 29 Nov 2026, end of session 2 (Claude Code cloud session, branch `ccr-e2e99024-aueulw`). Session 2 added the research agents, portfolio and evaluation (all of the AI upgrades except evidence-grounded pushback, which Alex left out).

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
- **Research agents (session 2)**, see `docs/research-agents.md`. All 337 opportunities researched without Claude (public-API evidence and rules), 43 minutes, no errors:
  - Claims: 1,113 checkable claims extracted from 283 applications. Verdicts: 32 supported by tool research (22 applications), 116 partly supported, 538 not found, 427 could not check (roles, degrees, awards need web research), 0 contradicted. Two false-contradiction bugs were found and fixed: Zenodo DOIs are not in Crossref (now checked through the doi.org handle API with DataCite as fallback), and escaped or versioned DOIs.
  - Delivery: 7 applicants linked to earlier funded Manifund projects with a decided outcome (4 good records, 3 poor); 260 had no earlier funded project; 66 could not be linked to a Manifund account.
  - Structured reading: 240 applications mapped to template steps (rule-based).
  - Review evidence: budget percentile against comparable public grants for 264 applications; prior-art search; plan specificity.
  - Gap evidence: 96 template-step and work-type pairs checked against OpenAlex (last two years) and recent public grants, with hand-written queries (`data/library/gap-queries.json`).
- **Gate back-test** (`docs/evaluation.md`, `data/eval/backtest.json`): 74 historical Manifund AI safety grants with known outcomes. Delivered a report: 72% (13/18) of those the gate would have passed vs 50% (28/56) of those it would have failed; base rate 55%; not statistically significant (Fisher p = 0.11). The strict gate would have rejected 28 of the 41 that delivered.
- **Small-ask rule (new default)**: minimum asks of $10k or less now pass the track-record check without a verified record, still labelled "little public record". On the persona run this raises gate-passing close matches from 45 to 123 of 154. Set `gate.small_ask_without_record_usd` to 0 to revert.
- **Portfolio**: allocates the budget with diversity across steps, discounts options others are likely to fund, and stress-tests each crux position. **Evaluation view**: back-test, overrides from the decision log, blind set for grantmakers (download, rate, upload), chat-model comparison (needs a key).
- **No Claude calls have been made by the app.** There is no usable key in this environment (Alex's Default environment lists `ANTHROPIC_API_KEY`, but it does not reach the session; network secrets cannot be stored for api.anthropic.com). Every Claude path (claim extraction and judging, web research, delivery comparison, three-run structured reading, reviewer panel, RFP drafts, ablation) is written but untested.
- **Blocked from this container**: GitHub API (HTTP 401 through the proxy), so repository claims say "could not check"; anonymous Semantic Scholar (HTTP 429), so OpenAlex is used.
- **Hosting (prepared, not yet live)**: Modal, via GitHub Actions (`docs/deploy.md`). One always-on container, persistent volume `thesismap-state` for decision logs, uploads and research, and a password on every request (`THESISMAP_PASSWORD`, HTTP Basic auth). Deploying from a Claude Code cloud session is not possible: its proxy cannot carry Modal's gRPC, and it cannot set GitHub Actions secrets.
- **Claude key test**: a separate session (branch `ccr-claude-key-test`) is testing the Claude paths with the new `THESISMAP_ANTHROPIC_API_KEY`, measuring cost on 5 applications and running the chat-model comparison; its branch is to be merged here. Runs locally with `npm start`; a `Dockerfile` is included.

### Spend (running estimate)

| Item | Estimate |
|---|---|
| Claude Code session 1 (first build, including two research subagents of about 150k and 280k tokens) | roughly $15 to $30, estimated from token volume at Opus 5.5 list prices; not measured |
| Claude Code session 2 (research agents, portfolio, evaluation; one back-test subagent of about 170k tokens) | roughly $20 to $40, same basis; not measured |
| Anthropic API calls made by the app | $0 (no key set) |
| Reliability API | $0 (not called) |
| External data | $0 (free public APIs) |
| Measured: this Claude Code session's usage report at 23:36 UTC on 29 Nov (sessions 1 and 2 ran in the same session) | **$40.25** |
| Claude key test session | not yet known |
| Modal hosting | small continuous charge while `min_containers=1`; see `docs/deploy.md` |
| **Running total** | **about $40, plus the test session and hosting** |

## In progress

Nothing half-done. Next steps, in priority order:

1. With a Claude key: run `node scripts/research.js --limit 5` and read `llm_usage` in each result to measure cost per application, then decide whether to run all 337 with Claude. Then run `node scripts/ablation.js`.
2. Have one experienced grantmaker rate a blind set (Evaluation view) to get the first agreement numbers.
3. Use Claude to tag opportunities with intervention types; keyword tagging is still the weakest link in fit.
4. Breadth in the library beyond loss of control: misuse (bio, cyber), concentration of power.
5. Some gap-evidence queries still return loosely related papers; tighten them as they are spotted (the UI says "check relevance").

## Waiting on Alex

**To go live on Modal (about 5 minutes, steps in `docs/deploy.md`):** add GitHub repository secrets `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`; create the Modal secret `thesismap` with `THESISMAP_PASSWORD` and `THESISMAP_ANTHROPIC_API_KEY`; then run the "Deploy to Modal" workflow.

Defaults were chosen for each of these so work could carry on.

1. **Reliability API endpoint and key.** Default: stub. To connect, set `RELIABILITY_API_URL=https://etaklabs.com` and `RELIABILITY_API_KEY`. Please confirm the contract in `src/reliability.js` matches the API (score 0 to 100; fewer than 5 resolved claims or low confidence shown as "little public record").
2. **Anthropic key for the demo.** Default: off. Decide whether to show the LLM-assisted matcher on Monday; it is untested.
3. **robots.txt vs documented APIs.** Both Manifund and grantmaking.ai disallow `/api/` in robots.txt while publicly documenting those endpoints for programmatic use. Default: use the documented APIs at low rates with caching (ThesisMap is not a crawler). Consider telling both teams before wider use.
4. **Endorsements read from a public page.** grantmaking.ai's API does not expose endorsements, so they come from the public `/actively-fundraising` listing (robots-allowed, CC BY-SA). Default: on. Set `endorsements_from_public_pages: false` in `config/sources.json` to stop.
5. **Gate defaults.** Unproven teams may ask up to $60k; asks up to 4× the largest verified funding; at least 1 verified signal; endorsements count as track record. All in `config/ranking.json`. Please sanity-check against how you would judge.
6. **People in gap-finding.** Default: authors of the template sources, plus organisations and named leads who publicly listed related work on Manifund or grantmaking.ai, each with a source and labelled as a suggestion; no contact details. Confirm you are comfortable with naming applicants in this way.
7. **Committed data snapshot.** `data/opportunities.json` (public listings, short excerpts, links, attribution) is committed so a fresh clone works without an 11-minute ingest. Confirm, or switch to ingest-on-deploy.
8. **Deployment target.** Default: none. One `Dockerfile`; Railway (as used for the Reliability API) would work with a volume on `data/local/`.
9. **Spend cap.** None set yet. Running Claude research over all 337 applications is the first step that would cost real money; measure on 5 first.
10. **Claude key for the research agents.** Add `THESISMAP_ANTHROPIC_API_KEY` as an environment variable in the cloud environment settings (network secrets cannot hold keys for api.anthropic.com); a new session picks it up. Anyone or anything using that environment can read it.
11. **Small-ask rule.** Decided 29 Nov: keep (asks of $10k or less pass the track-record check without a record, still labelled "little public record").
12. **Optional keys**: `S2_API_KEY` (Semantic Scholar instead of OpenAlex) and `GITHUB_TOKEN`.
13. **Applicants as delivery subjects.** The delivery agent links applicants to Manifund accounts by exact full-name match when the listing gives none (recorded on the card). Confirm this is acceptable.
