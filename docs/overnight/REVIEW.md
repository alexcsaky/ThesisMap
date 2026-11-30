# Version B: Committee — review

**Live preview:** https://alexcsaky--thesismap-b-web.modal.run (password-protected, the same password as the live demo). It is deployed by the coordinating session from this branch's latest push and refreshed hourly; this branch itself does not change `deploy/` or `.github/`. Checked at 01:43, 05:16 and every ten minutes from 05:30 to 06:30 PST: answers HTTP 401 without the password, so it is up.

## What this version is

ThesisMap presented as the paperwork of a serious investment committee: the interview draws up a **mandate** in the funder's own words while the document assembles beside it; a **challenge** records where they depart from the consensus view, with sources, as concurrence, noted dissent or an accepted amendment; their first read is **sealed** before anything is shown. Then a **pipeline** under diligence, a **committee paper** for any open opportunity (A4, footnoted, with a one-page summary for the board), an **allocation** stress-tested against every belief, **unfilled mandates**, **minutes** with the evidence at the time of each decision, the **track record**, data **custody**, and a printable **board pack** of the whole record. Authority comes from restraint: Source Serif and Inter (vendored), tabular figures, hairline rules, numbered sections and footnotes, a print stylesheet made for A4, light and a "reading room" dark theme.

## How to run it

```
git checkout claude/overnight-b-committee
npm install
npm start            # http://localhost:3000
npm test             # 42 tests
npm run ui-check     # demo funder end to end, every screen; desktop, laptop (1024) and phone, light and dark (about 25 s)
node scripts/walkthrough.js   # records docs/overnight/walkthrough.webm at real pace
```

No key is needed. Press **Play demo** in the left rail to watch the fictional funder go through the real API (about a minute).

## Two-minute demo script

1. **Mandate (0:00–1:05).** Press *Play demo* (measured: first challenge at 0:22, first read sealed at 1:03). Left: the interview. Right: the mandate writing itself, every entry quoted verbatim with its time. At the first challenge, point to section 4 of the mandate: the consensus view with its source (Carlsmith), the funder's position, the counter-position put to them with its source, and their reasoning, entered as a **noted dissent**. **Moment 1.**
2. **Pre-commitment (1:05–1:10).** The last answer is sealed and time-stamped before anything is shown. *02 Pre-commitment*: the sealed record and the attribution table against the pipeline.
3. **Pipeline (1:10–1:20).** Funnel: 311 screened → 148 close to the mandate → 117 pass diligence → 15 in the pipeline. The table keeps diligence and mandate fit in separate columns; amber "passed with waiver" marks small asks that passed with nothing verified, and "passed on research" marks a track record that rests only on tool research findings, never called verified. *Full diligence only* hides the 8 waived passes. Section 3 is the diligence policy, read live from the config. Tick two or three rows and press *Compare* for a side-by-side tear sheet.
4. **Committee paper (1:20–1:40).** Press *Read the best-evidenced paper* (it opens paper **14**, *Formally verified autoresearch…*: three verified records, a prior grant and two endorsements; no waiver) or paper **3**. Diligence checklist, fit to the mandate with the funder's words, representations footnoted with status (verified / claimed by applicant / tool-research verdicts), risks, a table of what would change the view, decision block. Type *18k* and a reason in the decision block, then press *Fund*; then *One-page summary (A4)*: the paper a board member would read, on one page with the sign-off (*Print or save as PDF (A4)* gives the full footnoted paper, about six pages). **Moment 2.** If asked about the gate: on paper 1 (AgentDojo, a small-ask waiver), minuting $40k asks for confirmation, because nothing about that team has been verified. For the strongest representations table, open *03 Pipeline → 4 Beyond the pipeline → Researched with Claude → Simulating the Impact of Transformative AI on Farmed Animals*: the applicant's "nearly $600k" is set against $232k in SFF's records, marked *partly supported*, with sources.
5. **Allocation (1:40–2:00).** The proposal is $202k in 12 grants; the *No verified record* tile says $101k of it (8 grants) rests on the small-ask waiver or on research alone. The seven that passed only by the small-ask waiver sized within its $10k ceiling (the banner says what the uncapped allocator would do: three of them above the ceiling, $75k more). Choose **S1 If Scheming / deceptive alignment is not a real risk**: 4 of 12 grants hold, $101k (50%) of the proposal weakens; the stress-test grid shows the fit change for every grant under every scenario, and the note says the other five beliefs barely move anything. (The $101k that weakens in S1 happens to equal the $101k with no verified record; they are different sets of grants.) **Moment 3.** Close on *10 Board pack*: a cover with budget, proposed, committed, what weakens in the worst scenario and what has no verified record, then the whole record as one printable document (about 25 A4 pages with one-page committee papers; the full papers are one switch away).

### Notes for the presenter

- **Before the demo**, clear the test sessions: move everything in `data/local/sessions/` to an archive folder (a fresh clone starts empty). Then press *Play demo* once; each press adds a replay session.
- **Say early that Claude is off for this demo**: the pipeline's research ran on rules and public APIs. A few applications were researched with Claude earlier (the farmed-animals example among them); their verdicts say "Checked by Claude". Tool research is never called verified.
- **Words to use**: AgentDojo passed *with waiver* (small ask, nothing verified); Benchmark Reporting Census passed *on research*. Paper 14's verified grant ($22k) is funding to the same project, so it is not an independent track record (the paper says so under Risks).
- **The back-test**: the difference between gate passes and fails is not significant (p = 0.11), and the screen says so; present it as indicative, not as validation. The chat-model comparison is illustrative: the chat model never saw the listings.
- **Paper 14 ranks 14 of 15 on fit**: the button opens the best-evidenced paper, not the best fit. Fit and diligence are separate on purpose.
- **Use the demo funder.** Off the scripted path the engine is weakest on the own-chain route and on ticket answers given in words (Waiting on Alex 9).
- **Avoid** the *Uncapped* allocation switch, *Show unfinished drafts* and opening other sessions in Minutes during the demo.

## Screenshots and walkthrough

- `docs/overnight/shots/`: every screen in demo order (`01-mandate` to `10-pack`, with `03b` the mandate map, `04b` a minuted decision, `04c` the comparison, `05b` a scenario), each at desktop 1440×900 light and dark, laptop 1024×768 and phone 390×844 light and dark; `-full` files are whole pages. `04d-paper-one-page.pdf` is the one-page A4 summary as printed. All are written by `npm run ui-check` from the demo funder.
- Laptop sizes: ui-check covers 1024×768; a separate check at 07:02 PST of every screen at 1280×720 and 1366×768 found no page overflow and every primary action above the fold (the stress-test grid and the chat-model table scroll sideways inside their frames, by design).
- `docs/overnight/walkthrough.webm`: the demo funder at real pace through the whole flow (2 minutes 24 seconds, 1440×900, 14.9 MB; recorded at 06:33 PST from the final code), recorded by `node scripts/walkthrough.js`.

## What changed in the engine (additive only)

- `POST /api/sessions/:id/decision`: each decision also stores `evidence`, the state of the evidence when it was taken (gate result and check counts, failed and waived checks, the minimum ask diligence tested, fit, verified records against applicant claims, research tally, data date, the statements research checked, how many "partly supported" verdicts are a cited reference only, whether the track record rests only on research). New `src/minutes.js`; test `test/minutes.test.js`.
- Interview (`src/elicitation.js`): a challenge turn also offers *I accept the consensus view after all* (`choice: 'accept'`). It records the funder's words as a `crux_amendment` statement and weights the step as agreed: the brief's "accepted amendment". Every existing choice behaves as before. Test: `test/amendment.test.js`.
- Results: `portfolio_waiver_capped`, the allocation with waived passes sized within the small-ask ceiling (the default `portfolio` is unchanged; tested).
- Results: each portfolio scenario also carries `changes` (re-scored fit of every grant); results also carry `sensitivity` (the same belief reversals applied to every pipeline item and every close fit that failed). In `src/portfolio.js`; tests in `test/research.test.js`.
- New read-only endpoints: `GET /api/opportunities` (search every open opportunity) and `GET /api/sessions/:id/opportunities/:oppId` (one opportunity ranked against that mandate, with its sensitivity). In `src/lookup.js`; test `test/lookup.test.js`.
- `src/server.js`: MIME types for `.woff2`, `.png`, `.webm`, `.txt`, `.md`; text responses gzipped when the client accepts it (results 467 KB → 76 KB, for poor wifi; transparent to browsers and to `curl --compressed`, unchanged for clients that do not ask).
- `src/csv.js`: CSV cells that would run as spreadsheet formulas are neutralised (see Waiting on Alex 2).
- Documented in `docs/integration.md`. `npm test`: 42 tests (29 before), all passing, including the display helpers that name diligence results (`test/ui-util.test.js`). Existing response shapes are unchanged.

## Known issues

- **Repository claims say "could not check"** while `GITHUB_TOKEN` is unset (GitHub refuses unauthenticated requests from the server). Papers say which lookups failed rather than citing them; set the token to check them (Waiting on Alex 4).
- **The shared engine's default allocation sizes waived passes like any other grant** (engine unchanged). This version shows the capped allocation by default and the uncapped one behind a switch; minuting above the ceiling asks for confirmation (Waiting on Alex 1).
- **Claude-on paths were checked once, not developed against.** Development ran with the key unset. One Claude-on run at 03:20 PST (`THESISMAP_SPEND_CAP_USD=3`, separate port): the demo funder through the whole interview with Claude matching threat models ("llm+keywords", quotes shown), the results, and a request for proposals drafted by Claude, in 28 s with no page errors; the mandate, pipeline, a paper and the unfilled mandates rendered correctly. With Claude on, the third threat model offered differs ("Competitive race to deploy unverified systems" instead of "Automated AI R&D"), so the demo numbers in this script assume the key is unset. Research was not run (it rewrites committed files).
- **One-page papers leave sources out.** The one-page summary (and the board pack, which uses it by default) shows a sample of the representations with the full count, the main risks and one line on what would change the view, but not the numbered sources, the full scenario table or the research record; a note on each page says so, and *Full papers* prints them all (about 68 A4 pages for the demo pack).
- **The live preview is password-protected** and redeployed by the coordinating session, so it can lag this branch by up to an hour.

## Waiting on Alex

Defaults were chosen so the work could carry on; each is reversible.

1. **Allocator sizing for small-ask waivers (engine, not changed).** The shared allocator (`src/portfolio.js`) sizes a grant at about the typical ticket even when the opportunity passed diligence only by the small-ask waiver: in the demo, 7 of 12 positions ($136k of $277k) passed only by the waiver, and 3 of them ($105k) are sized above the $10k ceiling, AgentDojo at $40k on a $5k minimum. Default: engine unchanged, because the engine is shared across versions. This version flags it in the allocation, adds a risk line to the paper, records the tested ask in the minutes, and asks for confirmation before a fund decision above the ceiling is minuted. An additive option now builds the capped allocation as well (`buildPortfolio(..., { waiverCap: true })`, returned as `portfolio_waiver_capped`). **Default chosen: this version shows the capped allocation everywhere** (allocation, papers, comparison, board pack; $202k instead of $277k for the demo funder), with the uncapped one a switch away on the allocation screen. The engine's own `portfolio` is unchanged for other versions and API callers. Decide whether the engine default should change too.
2. **CSV exports neutralise formulas (small behaviour change).** The decision-log and blind-set CSVs now prefix text cells that start with = + - @ with an apostrophe (`src/csv.js`), so a funder's note or an applicant's title cannot run as a spreadsheet formula. Shapes are unchanged; only such cells differ.
3. **Clear the session store before demoing on a machine used for testing.** `data/local/sessions/` is git-ignored, so a fresh clone starts empty; the Minutes list hides unfinished drafts by default either way.
4. **GitHub token for research.** Repository claims show "could not check" because GitHub answers HTTP 401 to unauthenticated requests from the server; set `GITHUB_TOKEN` to check them. Papers now say which lookups failed instead of footnoting them as sources.
5. **Engine wording: "verified signals".** The gate's track-record reason (`src/ranking.js`, line 65) says "2 verified signals: … claim supported by tool research", which conflicts with the rule that tool research is never called verified. This version rewords it on screen to "track-record signals (verified records or research findings)", or "research findings, no verified record" when there is no record. The small-ask waiver's reason ("first-time teams are given a chance (see the back-test)") is also reworded on screen, because the back-test finds such asks deliver at about the base rate (22 of 38). The engine text is unchanged. Consider changing both at the source.
6. **Merge by squash.** Screenshots were committed after every check during the night, so this branch's history holds about 1.9 GB of superseded PNGs under `docs/overnight/shots/`. A squash merge brings only the final files into `main`; a normal merge would bring the whole history. Default: history left as it is (no force-push).
7. **Research verdict for a cited reference alone.** The rule-based claim checker (`src/research/claims.js`, `ruleVerdict`) gives "partly supported" when the paper or page a claim cites exists but nothing ties it to the applicant (78 + 35 claims in the stored research). That is a reference found, not support. Default: verdicts unchanged; this version marks such rows "reference only: not tied to the applicant" and counts them apart in the tallies. Consider a separate status in the engine.
8. **Weak fit matches.** Fit can rest on one generic word: several evaluations listings score 86 on "Model becomes situationally aware" because their text says "benchmark" (an ICU dosing benchmark among them). Default: ranking unchanged (shared engine); this version flags such paths "weak match" and the pre-commitment record lists the listings behind each kind of work. Consider discounting generic-keyword-only paths in `src/ranking.js`.
9. **Found by a first-time-funder test (engine, not changed).** A fresh agent played a funder who is not the demo persona. In the shared engine:
   - **Ticket parsing** (`src/elicitation.js`): "between 20 and 60 thousand dollars, usually around 40k. About 250k a year in total" was read as a range of $40k to $250k, and a correction made it worse. "$20k to $60k, typically $40k" works.
   - **No threat model covers misuse** (bio or cyber) or concentration of power. The library's six are all misalignment or disempowerment, so such a funder gets "could not match confidently" and a pipeline that does not reflect them.
   - **A free-text answer to a challenge** ("Partly. The labs race, yes, but…") is weighted as agreement. This version now says "you answered in your own words; the tool read it as agreement" wherever that weight is used.
   - **A counter-position with no citation**: power-seeking's "Strong incentives to deploy autonomous agents" departure ("Autonomous agents are already being deployed…") has no source in `data/library/`; the mandate now says so instead of leaving the line blank.
   - **A second test, a small-ticket field-building donor who chose "own chain"**:
     - The own chain is built from every sentence of the beliefs answer, so "Honestly I'm not sure." becomes a step. Fit, the pipeline and the allocation then rest on it ("Largest step exposure 100% · Honestly I'm not sure.").
     - The funder's objective (grow the field) is not used for fit, so 18 field-building options that pass diligence never reach the pipeline.
     - The own-chain path asks no challenge.
     - The allocator sized one grant at $16k against a stated $15k maximum ("co-funding needed").
     - The same ticket parsing fault (a yearly total read as the top of the range) appears again.
   Default: engine unchanged before the demo. Fix the parser and add a misuse template to `data/library/` after.
10. **Build step.** None added (plain ES modules, no framework); none needed for this version.
