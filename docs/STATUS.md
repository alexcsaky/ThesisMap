# Status

Last updated: 30 Nov 2026 (07:15 PST), session 5 (Claude Code cloud session, coordinating): four overnight sessions each built a different upgraded front end until 07:00 PST on 30 Nov; all four finished and pass their checks; see "Overnight build" below. Session 4 created `main` as the trunk and added `docs/CONTEXT.md`. Session 3 was the first test of every Claude path with a real key; session 2 added the research agents, portfolio and evaluation.

- **Branches (30 Nov)**: `main` now holds everything; `ccr-e2e99024-aueulw` and `ccr-claude-key-test` are fully contained in it and can be deleted. The deploy workflow runs on pushes to `main` (and still to `ccr-e2e99024-aueulw`).

## Overnight build (launched 29 Nov 2026, 23:57 to 23:59 PST; review at 07:00 PST on 30 Nov)

Four Claude Code cloud sessions (Opus 5.5, high effort), each reworking the interface, flows and features in one direction. The engine is shared: server and API changes are additive only, so any version's front end can be chosen. Shared brief: `docs/overnight/BRIEF.md`; one brief per version in `docs/overnight/briefs/`.

| Version | Direction | Branch | Preview URL (same password as the live demo) |
|---|---|---|---|
| A, Console | SaaS product dashboard (Stripe, Shopify, Rogo) | `claude/overnight-a-console` | https://alexcsaky--thesismap-a-web.modal.run |
| B, Committee | Institutional investor: mandate, diligence, committee papers, allocation | `claude/overnight-b-committee` | https://alexcsaky--thesismap-b-web.modal.run |
| C1, Atlas | The map is the whole product: a canvas that grows from the funder's words | `claude/overnight-c1-atlas` | https://alexcsaky--thesismap-c1-web.modal.run |
| C2, The Brief | A typeset report written for one funder, prints to PDF | `claude/overnight-c2-brief` | https://alexcsaky--thesismap-c2-web.modal.run |

- Each branch leaves `docs/overnight/REVIEW.md` (how to run, demo script, known issues), screenshots in `docs/overnight/shots/`, a recorded walkthrough and its own `docs/STATUS.md`.
- **Kept running by** a Stop hook (confirmed working: version A tried to stop at 00:24 PST and was sent back to work) (`.claude/settings.json`, `.claude/hooks/overnight-stop.sh`) that acts only on `claude/overnight-*` branches before 07:00 PST on 30 Nov and does nothing afterwards. `/goal` could not be set from the coordinating session (the session tool refuses a first message that starts with `/`); Alex can type it into a session himself.
- **Preview deploys**: the four preview apps are deployed by the `previews` job in `.github/workflows/deploy-modal.yml` on the coordination branch `claude/relaxed-noether-44kkke`. To refresh them to each branch's latest commit: GitHub → Actions → "Deploy to Modal" → Run workflow → branch `claude/relaxed-noether-44kkke`. The job checks out each overnight branch, writes `deploy/variant.txt` and deploys to `thesismap-<variant>` with its own volume; the overnight branches, `main` and the live demo are not touched. Preview apps scale to zero when idle (first request takes a few seconds). First deployed 00:41 PST on 30 Nov; all four answered. The coordinating session re-runs it at each hourly check. A `thesismap-preview` test app also exists and can be deleted in Modal.
- **Outcome (checked 07:02 to 07:14 PST on 30 Nov by the coordinating session, on each branch's final commit: A `bf4dc24`, B `64bb765`, C1 `f161b8f`, C2 `f91a9ee`)**: all four versions pass `npm test` (A 41, B 42, C1 33, C2 34) and their own end-to-end UI check; A, B and C1 were also played at 1366×768 (A at 1280×720 too) with no sideways scrolling or console errors (C2 tested laptop sizes itself). Commits: A 278, B 221, C1 116, C2 146. All four sessions ran to 07:00 PST; C2 stopped improving at 05:23 and was put back to work at 05:35. Previews redeployed from the final commits at 07:11 PST; `main` is still at `b334ec8`. Engine changes are additive in all four. Comparison page with screenshots, strengths, weaknesses and a recommendation: https://claude.ai/artifact/ABkkPQizVwRZ7ToZZAmSNL (private to Alex).
- **Recommendation for the demo**: version A (Console), with C2's PDF brief as the leave-behind. Default until Alex decides: nothing merged.
- **Engine findings all four sessions reported independently** (unchanged overnight; details in each branch's `docs/overnight/REVIEW.md`): keyword-based fit lets off-topic listings on to the demo funder's shortlist and clusters scores at 81 to 89; 8 of 15 shortlisted options pass the gate only by the small-ask rule, including option 1; the pushback is chosen by keyword and can argue the opposite direction from the funder's departure; a track-record pass can rest on tool research alone; free-typed money phrases and negations can be misread.
- The overnight sessions develop with the Claude key unset; each may spend up to $3 on one Claude-on check.

## Current facts

### Claude paths tested (session 3, 29–30 Nov 2026)

`THESISMAP_ANTHROPIC_API_KEY` is set in the cloud environment and reaches the session. Model: `claude-opus-5-5` for everything (worker model not set). Measured API spend this session: **about $9.10 at list prices** ($4 / $20 per million input / output tokens, $10 per 1,000 web searches), under the $10 cap.

- **Works first time**: the client in `src/llm.js` (beta messages endpoint, server-side fallbacks, structured outputs, effort, web search). Template matching shows method `llm+keywords` with quotes that are exact substrings of the funder's words; free-text crux replies are read by Claude (`method: llm`; agree, depart, emphasised and reject-framing all classified correctly in a spot check). The demo persona answers every crux by button, and an explicit choice deliberately overrides the text reading, so its crux stances show `method: choice`.
- **Research agents on 5 applications** (ActionLens, BASE Research, Doom Debates, Lydia Nottingham's reading-group org, Modeling Cooperation). Checked offline afterwards: every stored claim span, theory-of-change step and reviewer quote is an exact substring of the application; every web verdict other than "not found" cites a URL the search actually returned.
  - **Cost per application: $1.55 to $2.03, mean $1.80** for the four that ran in full (12 to 18 calls, 270k to 345k input tokens, 11k to 17k output tokens, 23 to 38 searches). About 70% of the cost is input tokens, mostly search results fed back into web research; searches are about 13%. **Projected for all 337: about $600** at Opus list prices; roughly half with `THESISMAP_WORKER_MODEL=claude-sonnet-5-5`. Time: 85 to 134 s per application after the fix below (was 623 s), so about 10 hours for all 337.
  - **Better than the rule-based results** (same files, `git diff data/research/`): claims checked went from "could not check" to real verdicts, e.g. ActionLens 0 → 4 supported (Apart Research's own project and sprint pages); Modeling Cooperation 7 "could not check" → 2 supported (PhD confirmed via MIT Press proceedings, advisory board via CaML's page), and the SFF grants database shows $232k against a claimed "nearly $600k" (flagged as partly supported); Doom Debates caught a guest wrongly labelled "(Turing Award)". The rule that an applicant's own pages only show a claim was made, not that it is true, kept self-reported audience numbers at "partly supported". The three structure readings agreed closely (spread ≤ 0.2) and, unlike the keyword rules, mapped the AI × animal-welfare simulation to essentially no loss-of-control step. The reviewer panel ran on 3 applications (overall medians 3, 2, 3; reviewers within one point of each other). The delivery comparison ran on Modeling Cooperation's earlier project (6 promises, 4 quoted from the reports, "mostly delivered").
  - **Weaknesses still seen**: claim extraction on a short, plan-only application still returns goals as "claims" (5 → 2 after the fix); "not found" remains common for claims about small groups and events; one application (BASE Research) hit the spend cap partway, so its delivery comparison, structure and panel are rule-based in the committed file.
- **Ablation** (`data/eval/ablation.json`, $0.07 per run): asked for 10 grant ideas from the persona's own words, Claude named 10 real, well-known organisations (Apollo, Redwood, METR, Transluce, FAR.AI, MATS, Apart, LASR, Timaeus, Cadenza); all 10 links resolve, but **0 of 10 are open funding asks** on Manifund or grantmaking.ai, none is sized to the funder's grant and none carries a quality check. ThesisMap's shortlist for the same funder: 15 open asks, all 15 pass the gate. (The first run reported 2 matches; both were false positives from generic words, fixed.)
- **Fixed in this session**:
  - Reviewer panel never ran: the API rejects `minimum`/`maximum` on integers in structured-output schemas (now clamped in code).
  - Quotes with Markdown escapes (`CaML\.`, `invite\-only`) were rejected as not verbatim; new `matchQuote` in `src/llm.js` tolerates escapes, whitespace and curly quotes and always returns the original substring. Used by claims, structure, panel and delivery.
  - Web research kept only the last turn's search results after a `pause_turn`, so verdicts citing earlier results were wrongly downgraded; sources and search errors are now collected from every turn. Failed searches now give "could not check", not "not found".
  - Fragile JSON parsing of web-research replies (one award claim lost its verdict); now fenced-block then balanced-brace parsing, with a cheap structured-output repair call.
  - Claim extraction now skips plans, budget lines and logistics, takes lists as one claim, and records who each claim is about (so "he"/"she" sentences can be checked). Code claims go to web research when GitHub is unreachable.
  - Claims, the three structure readings and the three reviewers now run concurrently (4.6 × faster).
  - Running cost estimate per process (`costUsd`), `cost_usd_list` in each result's `llm_usage`, and `THESISMAP_SPEND_CAP_USD` to switch Claude off once reached. The cap is checked before each call, so concurrent calls can overshoot it by a few calls.
  - `npm test`: 29 tests pass without a key (3 new, for the Claude-layer helpers).

- **Whole flow works end to end on real public data**, with no mocked stages: conversation → template matching → crux pushback → money and constraints → summary in the funder's words → locked first read → map + shortlist (gate and fit shown separately) → first-read comparison → gaps → decisions → exportable decision log. Checked in a browser at desktop and phone widths with no console errors; `npm test` passes (9 tests, including a full persona run on the real data).
- **Data** (`data/opportunities.json`, fetched 29 Nov 2026 01:37 UTC): 337 open opportunities, 226 Manifund proposals (AI safety causes, last 120 days), 120 grantmaking.ai funding asks, 9 merged duplicates. Both via official, documented, keyless APIs; see `docs/data-access.md`. Raw responses are cached locally in `data/cache/` (git-ignored); the committed file keeps structured fields, short excerpts and links.
- **Verified vs claimed**: verified = platform records (Manifund money movements; grantmaking.ai third-party grant records with source links; public named endorsements); everything the applicant writes is "claimed by applicant".
- **Gate result on the persona run**: 45 of 151 close matches pass the default gate. The fallback (show best fits, flagged) is implemented and tested, but did not trigger on real data with default settings.
- **Threat-model library**: 6 loss-of-control templates (scheming, power-seeking, gradual disempowerment, automated AI R&D, goal misgeneralisation, race to deploy), each with 5 or 6 steps, 4 cruxes, interventions per step and 6 sources including critiques. 52 source URLs verified on 29 Nov 2026 (`data/library/SOURCES.md`); metadata indexed via the LessWrong GraphQL API (`data/library/source-metadata.json`). BlueDot material not used: no terms of use found, and its public pages are course landing pages.
- **Elicitation**: rules A1 to A15 from `docs/elicitation-research.md` are implemented in `src/elicitation.js`. Funder statements are stored verbatim and shown verbatim on the map; inferences are labelled "Tool inference".
- **LLM assist**: on when `THESISMAP_ANTHROPIC_API_KEY` is set (tested in session 3, above); everything still runs on the deterministic matcher without it.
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
- **Claude paths**: all tested in session 3 except RFP drafting and the gap-research Claude steps, which were not run (spend cap). The other 332 research files are still rule-based.
- **Blocked from this container**: GitHub API (HTTP 401 through the proxy), so repository claims say "could not check"; anonymous Semantic Scholar (HTTP 429), so OpenAlex is used.
- **Data update (30 Nov)**: 36 grantmaking.ai asks imported from Manifund carried the generic title "Manifund funding goal"; they now take the project's name. With real titles, 24 more duplicates of Manifund projects were merged, so there are 311 open opportunities (226 Manifund, 118 grantmaking.ai, 33 merged; 2 asks have closed since 29 Nov). Research results keep their ids.
- **Spend guard on the hosted app**: `THESISMAP_SPEND_CAP_USD` defaults to $25 per container process (about 13 "Run research" clicks); after that, Claude switches off and the rule-based paths take over until the container restarts.
- **Hosting (live since 29 Nov, 23:46 UTC)**: https://alexcsaky--thesismap-web.modal.run, on Modal, deployed by GitHub Actions on every push to this branch (`docs/deploy.md`). One always-on container, persistent volume `thesismap-state` for decision logs, uploads and research, and a password on every request (`THESISMAP_PASSWORD`). Claude is on through the Modal secret `thesismap`. Deploying from a Claude Code cloud session is not possible: its proxy cannot carry Modal's gRPC, and it cannot set GitHub Actions secrets.
- **Claude key test (session 3, merged)**: every Claude path tested on 5 applications, the persona and the chat-model comparison; 8 bugs fixed (listed above under "Fixed in this session").

### Spend (running estimate)

| Item | Estimate |
|---|---|
| Claude Code session 1 (first build, including two research subagents of about 150k and 280k tokens) | roughly $15 to $30, estimated from token volume at Opus 5.5 list prices; not measured |
| Claude Code session 2 (research agents, portfolio, evaluation; one back-test subagent of about 170k tokens) | roughly $20 to $40, same basis; not measured |
| Claude Code session 3 (Claude key test and fixes) | roughly $10 to $20, same basis; not measured |
| Anthropic API calls made by the app (session 3: 5 research runs, persona, ablation, checks) | **$9.10, measured** from token usage at list prices |
| Reliability API | $0 (not called) |
| External data | $0 (free public APIs) |
| Measured: this Claude Code session's usage report at 23:36 UTC on 29 Nov (sessions 1 and 2 ran in the same session) | **$40.25** |
| Modal hosting | small continuous charge while `min_containers=1`; see `docs/deploy.md` |
| Claude Code session 4 (branch tidy-up and context doc) | roughly $2 to $4, estimated; not measured |
| Claude Code session 5 (coordination) and four overnight sessions (Opus 5.5, high effort, about 7 hours each) | not measured; expect this to be the largest item so far. Check the usage report on 30 Nov |
| **Running total** | **about $62 to $74** (measured $40.25 + $9.10, plus the session 3 and 4 estimates), plus hosting |

## In progress

Nothing half-done. Next steps, in priority order:

1. Decide on the Claude research run (Waiting on Alex 9). Before a large run, re-check the session-3 fixes on 3 to 5 applications (about $8): extraction quality on short applications, and that failed searches now say "could not check". For the demo, the 5 researched applications show the Claude results; the rest are rule-based.
2. 36 grantmaking.ai listings have the generic title "Manifund funding goal" (asks mirrored from Manifund); take the title from the linked project record in `src/ingest/`, and check whether the generic title stopped them merging with their Manifund duplicates.
3. Have one experienced grantmaker rate a blind set (Evaluation view) to get the first agreement numbers.
4. Use Claude to tag opportunities with intervention types; keyword tagging is still the weakest link in fit.
5. Breadth in the library beyond loss of control: misuse (bio, cyber), concentration of power.
6. Some gap-evidence queries still return loosely related papers; tighten them as they are spotted (the UI says "check relevance").

## Waiting on Alex

**To go live on Modal (about 5 minutes, steps in `docs/deploy.md`):** add GitHub repository secrets `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`; create the Modal secret `thesismap` with `THESISMAP_PASSWORD` and `THESISMAP_ANTHROPIC_API_KEY`; then run the "Deploy to Modal" workflow.

Defaults were chosen for each of these so work could carry on.

1. **Reliability API endpoint and key.** Default: stub. To connect, set `RELIABILITY_API_URL=https://etaklabs.com` and `RELIABILITY_API_KEY`. Please confirm the contract in `src/reliability.js` matches the API (score 0 to 100; fewer than 5 resolved claims or low confidence shown as "little public record").
2. **Claude in the demo.** Now tested and working. Default: on wherever `THESISMAP_ANTHROPIC_API_KEY` is set (the hosted demo needs it as a secret there). A demo conversation costs a few cents (persona run: 3 calls, about $0.03); clicking "Run research" on an option costs about $1.80 and takes about 2 minutes. Decide whether to leave that button live for visitors, or set `THESISMAP_SPEND_CAP_USD` on the server.
3. **robots.txt vs documented APIs.** Both Manifund and grantmaking.ai disallow `/api/` in robots.txt while publicly documenting those endpoints for programmatic use. Default: use the documented APIs at low rates with caching (ThesisMap is not a crawler). Consider telling both teams before wider use.
4. **Endorsements read from a public page.** grantmaking.ai's API does not expose endorsements, so they come from the public `/actively-fundraising` listing (robots-allowed, CC BY-SA). Default: on. Set `endorsements_from_public_pages: false` in `config/sources.json` to stop.
5. **Gate defaults.** Unproven teams may ask up to $60k; asks up to 4× the largest verified funding; at least 1 verified signal; endorsements count as track record. All in `config/ranking.json`. Please sanity-check against how you would judge.
6. **People in gap-finding.** Default: authors of the template sources, plus organisations and named leads who publicly listed related work on Manifund or grantmaking.ai, each with a source and labelled as a suggestion; no contact details. Confirm you are comfortable with naming applicants in this way.
7. **Committed data snapshot.** `data/opportunities.json` (public listings, short excerpts, links, attribution) is committed so a fresh clone works without an 11-minute ingest. Confirm, or switch to ingest-on-deploy.
8. **Deployment target.** Default: none. One `Dockerfile`; Railway (as used for the Reliability API) would work with a volume on `data/local/`.
9. **Claude research over all open applications (311).** Measured: about $1.80 per application with Opus 5.5, so about $600 for all 337 (about 10 hours); roughly half with `THESISMAP_WORKER_MODEL=claude-sonnet-5-5` (untested). Default: not run; only the 5 test applications have Claude results. Options: run it all, run it on the shortlist only (15 to 50 applications, $30 to $90), or switch the worker model and re-measure on 5 first. Set `THESISMAP_SPEND_CAP_USD` for any batch run.
10. **Claude key**: done. `THESISMAP_ANTHROPIC_API_KEY` is set as an environment variable in the cloud environment and reaches sessions. Anyone or anything using that environment can read it; consider a separate key with its own spend limit in the Anthropic Console for the hosted demo.
11. **Small-ask rule.** Decided 29 Nov: keep (asks of $10k or less pass the track-record check without a record, still labelled "little public record").
12. **Optional keys**: `S2_API_KEY` (Semantic Scholar instead of OpenAlex) and `GITHUB_TOKEN`.
13. **Applicants as delivery subjects.** The delivery agent links applicants to Manifund accounts by exact full-name match when the listing gives none (recorded on the card). Confirm this is acceptable.
14. **Which overnight version to demo (30 Nov).** Default: none merged; `main` and the live demo stay as they were. To adopt one, merge its branch into `main` and delete `deploy/variant.txt` in the merge so it deploys to the main app.
15. **Clean-up after the choice.** Delete the unused `claude/overnight-*` branches, the Modal apps `thesismap-a`, `-b`, `-c1`, `-c2` and `-preview` with their volumes, and `.claude/hooks/overnight-stop.sh` with its entry in `.claude/settings.json` (inert after 07:00 PST on 30 Nov).
