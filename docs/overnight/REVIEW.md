# Version A: Console. Hand-over

## What this version is

ThesisMap rebuilt as a SaaS console in the tradition of the Stripe Dashboard, the Shopify admin and Rogo: a persistent left navigation, an Overview that answers "what needs my attention", a Pipeline with saved views, filters and a detail page per opportunity, and a developer area for the API. The funder's own words are always set in serif italic and every tool inference is labelled, so the funder's reasoning stays visible and theirs. Colour is spent only on what a status means: gate passes and verified records in green, failures and contradictions in red, claims and exceptions in amber, tool research in teal, private data in violet; everything interactive uses one cobalt accent.

## How to run it

```
git checkout claude/overnight-a-console
npm install
npm start            # http://localhost:3000, no key needed
npm run ui-check     # plays the demo persona end to end; screenshots to docs/overnight/shots/
```

`npm run ui-check` (about 50 seconds; `--quick` for the desktop pass only) starts its own server on a temporary state, plays the demo persona, records a decision, exports the log, and then visits every screen at desktop and phone width in light and dark. It fails on any console error, failed request, server error, request to another origin, or sideways scroll on a 390 px phone; it checks the pushback cites a source, the first read locks, the funder's words appear verbatim, the skip link keeps the route, and that markup in a private application renders as plain text. With `AXE=/path/to/axe.min.js` it also runs axe-core (WCAG 2.1 AA) on every screen. `npm run walkthrough` records the demo as `docs/overnight/walkthrough.webm`.

No build step and no framework: plain ES modules in `public/js/`, CSS in `public/css/`, fonts vendored in `public/vendor/` (Inter, Source Serif 4 italic, JetBrains Mono; all SIL OFL). Works offline and same-origin, so it runs behind the hosted app's Basic auth unchanged.

## Two-minute demo script

The persona takes about 65 seconds on its own (75 with Claude on), so the two minutes cover the three strongest moments; the rest follows if there is time. Checked tonight by following this script literally on a fresh server.

1. **Overview, before a thesis** (0:00). The welcome states the product in one line and shows what is behind it: 311 open asks, 6 threat-model templates, 19 intervention types. Click **Demo persona** in the top bar.
2. **Thesis** (0:10 to 1:15). The fictional funder answers in their own words. **Moment one:** each answer lands in the thesis panel on the right, word for word in serif italic; the matched threat models appear labelled "Tool inference"; at each crux a card shows the standard argument and who argues it, with the source link, and when the funder departs, a **Pushback** card shows a published view that departs from the standard argument, with its source and author. The first read is its own step: "Record and lock", then a lock card. The panel follows the newest answer; scroll it back up to show the threat models again.
3. **Overview after the lock** (1:15). **Moment three:** the funnel counts up, 311 open → 148 close → 117 pass the gate → 15 shortlisted, with asks against the $400k budget (over-budget in amber). Scroll down for where the close matches sit in the funder's threat models, with one line on how the funder's own positions reshape the ranking ("you differ on … counts 0.4×"), and the first read against the tool.
4. **An opportunity** (1:35). Press **Open shortlist** (top right), then option 3 (a surrogate base model for interpretability: a verified platform record and tool research on ten claims). **Moment two:** the summary strip reads gate, fit and claims at a glance ("1 verified · 2 claimed by applicant · tool research: 1 supported · 7 partly (5 about cited work)"); below it the gate first, every check with its reason, then fit separately with its arithmetic, then every claim with "claimed by applicant" and a source link. "About cited work" marks verdicts that rest on a public record of a paper the applicant cites rather than on the applicant.

**If there is more time** (about two minutes more):

5. **Decide** (2:00). In "Your decision" on the right, choose **Fund**, type 40000 in Amount (the grey "e.g. 40k" is only a suggestion), then **Record: Fund**. Where the small-ask rule applies, as on option 1, the gate shows it in amber as "Passes by exception", never a silent pass, and the form warns when the amount is above the $10k the exception covers. **Memo** downloads the whole record (gate, fit, every claim with status and source, the funder's words and the decision) as Markdown for a colleague; "Open this record as JSON" under Details shows the exact API record the page is drawn from.
6. **Data and connections** (2:30). Click **Endpoints** (top right of that page; it opens on the connections). Each `/api/v1/*` endpoint has a copyable request and **Send request** for a live response; `/api/v1/match` sends the funder's own goal and worry statements, so its scores match the Thesis screen. For this audience this is the moment to linger on.
7. **Map, Portfolio, Gaps, Decisions** (3:00). "Show on the map" on option 3 traces it back to the funder's words. Portfolio is worded as a starting point, with the crux-flip stress test ("If you are wrong… 4 of 12 still hold"). Gaps shows where little gate-passing work exists, with suggested people labelled as suggestions, each with a source. Decisions has the decision just made in its timeline, with JSON and CSV export.
8. **Extras.** In the Pipeline, tick three rows and press **Compare** for the gate checks, fit and evidence side by side. For a richer research example, press Ctrl K and type "ActionLens" (researched with Claude: four claims supported by tool research; it is a close match, not on the shortlist). **Thesis report** on the Overview downloads the whole thesis as Markdown for a funding committee.

**Notes from a rehearsal with this audience in mind** (a reviewer playing someone who builds automated grantmaking software; persona to Overview in 65 to 66 s, every screen under a second):

- The strongest moments for that audience were the gate checks on option 3 (each with its reason, platform money as a verified record, tool research labelled as not a verification, the fit arithmetic written out), the live **Send request** on `/api/v1/match` and `/api/v1/rank` under Data and connections, and the pushback card.
- In the persona run, the persona departs on "Model games training to protect its goals" saying it "can emerge gradually", and the pushback card shows the counting-argument critique (Belrose and Pope), which argues against scheming rather than for gradual emergence. Present it as "a published view that departs here", which is what the card now says; the pushback is chosen for the step, not matched to the funder's reason (STATUS.md, Version A, A9). Changing the persona's scripted answer in `src/persona.js` would make the match tighter.
- Demo option 3, not option 1: option 1 passes by exception and its claims are mostly unchecked. If asked why so many of the shortlist pass by exception (8 of 15 for the demo persona), sort the Pipeline by "Quality gate" (passes on a record first, then by exception, each by fit) or filter the gate to "Passes on a record" (the Shortlist's own description line says "7 pass on a record, 8 by exception" with both links); the ranking itself is unchanged, and the cause is in STATUS.md (Version A, A6).
- On Evaluation, say first that a chat model is good at naming established groups; ThesisMap's edge is live asks, the gate and sources. Expect "why not give Claude the 311 listings?": the answer is the gate (a record, not a judgement of the pitch), statuses that separate verified from claimed, and the funder's first read on the record before any ranking.
- With Claude on (the hosted app has the key), the persona takes about 75 seconds to reach the Overview instead of 65, and the threat-model card shows quotes from the funder's words with "Claude's reason". Checked tonight for $0.06. "Run research" costs about $1.80 and two minutes per option with Claude on, so avoid it live unless you mean to.
- If the audience wants to type their own thesis, steer them to loss of control: outside the library the Console now says so plainly ("Outside the library"), but there is no pushback and matching is keyword-only. See STATUS.md, Version A, A8.
- The step under "Addresses" in the Pipeline rests on keyword matches, now shown as "Keywords …" under each row. Some will look off-topic; that is `src/classify.js`, and Claude tagging is on the roadmap.

## What a grants team gets, at a glance

- **Overview**: the funnel (open, close, passing on a record or by exception, shortlisted), asks against the budget, decisions and the next to decide, the split by threat model and step with how the funder's positions reshape the ranking, the first read against the tool, data freshness. Every figure links to the list behind it.
- **Pipeline**: saved views (Shortlist, Passes gate, Failed gate but close, Needs a look, Decided, All close, All open listings) plus your own; filters for gate (including on a record or by exception), threat model, step, kind of work, source, ask size and claims; sortable columns; bulk Fund, Maybe or Pass; Compare up to four side by side; CSV export.
- **An option**: gate first with every check's reason, fit with its arithmetic and paths, claims and records with status and source, tool research with filterable verdicts, others likely to fund it, the decision with history, a Markdown memo, j and k to move between options, f, m and p to decide.
- **Thesis**: a conversation with the funder's words kept verbatim in a live panel, pushback with its source and author, a deliberate first-read lock; theses can be named; a Markdown report for a committee.
- **Everywhere**: Ctrl K command palette, g then a letter to jump between screens, ? for shortcuts, light and dark, desktop and phone (with a sticky decision bar on an option), the whole thesis usable by keyboard alone.
- **Data and connections**: each `/api/v1/*` endpoint with a copyable request and a live response, your private application stack and talent pool kept on this machine, and honest connection states.

## What changed in the engine (additive only)

- `src/console.js` and three read-only endpoints: `GET /api/sessions/:id/pipeline` (every close match as a compact row), `/overview` (the Overview's figures), `/opportunities/:oid` (one option in full, including `others_likely` from the public-signal rule the portfolio already uses). Tests in `test/console.test.js`.
- `GET /api/research/:id` gains a `progress` field (current stage and stages done) so the two-minute research wait shows real progress. `src/research/runner.js` reports stages; nothing else in the research path changed.
- `src/server.js` serves `.woff2`, `.txt`, `.md`, `.webm` and `.png` with the right types, and gzips text responses over 2 KB when the browser accepts it (the results payload drops from about 450 KB to 75 KB).
- One wording fix in `src/ranking.js`: the track-record reason said "N verified signals" even when one was a claim supported by tool research, which broke the rule that tool research is never called verified. It now says "track-record signals" and notes when tool research counts.
- `GET /api/sessions/:id/pipeline?scope=all` lists every open listing, not just close matches (the "All open listings" view).
- Callers' mistakes are answered as such: a body that is not valid JSON gets 400 "The request body is not valid JSON." (was 500), and `/api/v1/match` without a non-empty `statements` array gets 400 with the expected shape (it used to return all-zero matches). Error responses no longer echo the internal `_code` field. Tested.
- A pushback's departure carries `source_author` next to the existing `source_title` (from the template's source list), so the card names who argues the position. Tested.
- `GET /api/status` adds `data.listings_fetched_at`, the latest time a listing was actually fetched from the platforms. `generated_at` is when `data/opportunities.json` was built, which can be later when the build reused cached responses (tonight: built 30 Nov 00:04 UTC from listings fetched 29 Nov 01:24 UTC). Every "fetched" on screen, and the `/pipeline` and `/overview` endpoints added tonight, now use the fetch time. Tested.
- A Pipeline row's `best` is the path its fit rests on (the best path of the threat model with the highest weighted score, as in the fit arithmetic), not the highest unweighted path. Pipeline rows carry the words their best path rests on (`best.evidence`, at most four), so the list can say a match is a keyword match, and `research.cited_only`, the number of "partly supported" verdicts that rest only on work the applicant cites (28 of 51 across the demo persona's close matches), so "Needs a look" no longer flags those.
- A decision now also records `gate_at_decision` (passed, little public record, by exception) for any option, including ones opened from "All open listings"; `gate_passed` keeps its meaning (what the shortlist showed, null when the option was not on it), so the evaluation's override counts are unchanged. Tested.
- `POST /api/sessions/:id/filters/remove` (`{ kind: intervention | keyword | organisations_only | max_ask, value }`) lets the funder remove a filter the tool inferred from their words, for example from a summary correction; it is logged as a `filter_removed` event and shown in the decision timeline, and the funder's statements are untouched. Tested.
- `POST /api/sessions/:id/name` gives a thesis a label (trimmed, at most 80 characters, logged as a `renamed` event); `GET /api/sessions` includes it. The funder's statements are not touched.
- From the final credibility audit: the track-record check is labelled "Track record" (was "Verified track record", though its signals can include tool research) and a pass by exception carries `by_exception: true`, so an integrator reading `/api/v1/rank` or an option's JSON can tell it from a pass on a record; the shortlist logged when results are shown carries `gate_by_exception` per option, and the decisions CSV a `gate_by_exception` column. Tested.
- `npm test`: 38 tests, all pass.

## Known issues

- Fit scores on the shortlist sit between 81 and 89, so the fit bars look alike. They are absolute (0 to 100), not rescaled, on purpose.
- Some listings rank on keyword matches that a human would call off-topic (an animal-welfare purchase study scores on a scheming step). This is the keyword tagger in `src/classify.js`, unchanged here; Claude tagging is already on the roadmap.
- GitHub is unreachable from the cloud container (HTTP 401), so code claims show "could not check" with that error as the evidence.
- The threat-model library covers loss of control only, so a misuse-focused funder gets weak matches. The Console now says so plainly ("Outside the library": no pushback, keyword matching only).
- A thesis typed live, even within loss of control, can be misread by the keyword rules (three hands-on tests tonight; STATUS.md, Version A, A8 and A9): money phrases such as "usually 25-50k, total around 300k" (the summary card now shows the figures read, with the words they came from, before "Looks right"); a threat model the tool does not offer (it can now be added from the library at that step); a constraint in plain words that is not turned into a filter (the panel says so). With Claude on, matching and crux reading are done by Claude and checked against the rules.
- A threat model the funder leaves unmarked at the confirm step still counts in fit (at the unmarked weight in `config/ranking.json`, 0.5). In one typed test it produced 14 of the 15 shortlisted options; the Overview now badges it "Not marked by you" (STATUS.md, Version A, A9).
- The keyword rules match the funder's words loosely ("internal deployment" for "deployed internally"). A phrase is shown in the serif of the funder's words only when they wrote it; the others appear as dashed library keywords that say they are not the funder's exact words.
- A gate pass can rest on tool research alone: the persona's option 2 passes the track-record check on two rule-based matches of the same cited paper, with no verified record, and counts as "on a record". Its page says so, in the summary strip ("track record from tool research only, no verified record") and in the gate check; the engine question is in STATUS.md (Version A, A10), with the others from the final audit.
- Custom saved views in the Pipeline are kept in the browser (localStorage), not on the server.
- 8 of the demo persona's 15 shortlisted options pass the gate by exception (small first asks with little public record), including #1. Every one is labelled in amber, the Portfolio and the decision form say when an amount goes above what the exception covers, and the Pipeline can sort or filter them apart; the cause (the small-ask rule together with size fit rewarding small asks) is an engine question, in STATUS.md (Version A, A6).
- From the rehearsal, engine-side and not changed here: "partly supported" is often earned by a public record of a cited paper that does not name the applicant (the Console now marks these "about cited work" and counts them); a claim that is only a GitHub link is marked "No checkable reference in the claim"; `/api/v1/match` misses close paraphrases ("deceive their developers to avoid being shut down" scores 0) and gives no "no match" signal for out-of-library worries; a private upload's gate reason says "(platform field)". Listing and research text with Markdown (`**…**`, links) is now shown as plain text on the page and in the memo.

## Decisions waiting on Alex

The full list, with the default chosen for each, is under "Waiting on Alex" in `docs/STATUS.md` ("Version A"). The ones that matter most for this version:

- **Pick a version** (A1). Nothing here is on `main`; merging `claude/overnight-a-console` brings the front end in `public/` and the additive engine changes above.
- **Exception passes on the shortlist** (A6). 8 of the persona's 15 shortlisted options pass by exception. Keep, cap or interleave them, or stop size fit rewarding asks far below the typical grant.
- **What counts as a record** (A10). A gate pass can rest on tool research alone (two rule-based matches of one cited paper); consider de-duplicating by reference and a separate "passes on tool research" state.
- **Unmarked threat models** (A9). One the funder does not mark still counts at weight 0.5; require a mark, or lower the weight.
- **Step weights and direction** (A10). A departure counts 0.4× whichever way the funder's reason points.
- **Money parsing** (A8, A9). Ranges with a typical figure, and corrections, are often misread; the summary card shows what was read so the funder can correct it.
- **Claude in the hosted demo** (Waiting on Alex 2). A conversation costs a few cents; "Run research" about $1.80 per option. Set `THESISMAP_SPEND_CAP_USD` before visitors use it.
