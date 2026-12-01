# Version A: Console. Hand-over

**Live preview:** https://alexcsaky--thesismap-a-web.modal.run (password-protected; it answered HTTP 401 to an unauthenticated request at 07:01 PST, so it is up). It was deployed by the coordinating session from the coordination branch, not from a push here, so it may not include this branch's last commits; run it locally (below) for the exact hand-over state.

## What this version is

ThesisMap rebuilt as a SaaS console in the tradition of the Stripe Dashboard, the Shopify admin and Rogo: a persistent left navigation, an Overview that answers "what needs my attention", a Pipeline with saved views, filters and a detail page per opportunity, and a developer area for the API. The funder's own words are always set in serif italic and every tool inference is labelled, so the funder's reasoning stays visible and theirs. Colour is spent only on what a status means: gate passes and verified records in green, failures and contradictions in red, claims and exceptions in amber, tool research in teal, private data in violet; everything interactive uses one cobalt accent.

## How to run it

```
git checkout claude/overnight-a-console
npm install
npm start            # http://localhost:3000, no key needed
npm run ui-check     # plays the demo persona end to end, then three typed-in funders; screenshots to docs/overnight/shots/
npm run word-count   # interface words per screen (show, don't tell)
npm run hosted-check # as on the preview host: password, empty state, data files at mtime 0, the guided demo and a typed-in funder
npm run demo-frames  # one frame per guided-demo beat (1440x900 and 1280x720, light and dark), with geometry checks
```

`npm run ui-check` (about 50 seconds; `--quick` for the desktop pass only) starts its own server on a temporary state, plays the demo persona, records a decision, exports the log, and then visits every screen at desktop and phone width in light and dark. It fails on any console error, failed request, server error, request to another origin, or sideways scroll on a 390 px phone; it checks the pushback cites a source, the first read locks, the funder's words appear verbatim, the skip link keeps the route, and that markup in a private application renders as plain text. With `AXE=/path/to/axe.min.js` it also runs axe-core (WCAG 2.1 AA) on every screen. `npm run walkthrough` records the demo as `docs/overnight/walkthrough.webm`. Both are committed as of the hand-over (51 screenshots named in demo order; an 11.6 MB recording). To re-check without changing the committed screenshots, run `SHOTS_DIR=/tmp/shots npm run ui-check`.

No build step and no framework: plain ES modules in `public/js/`, CSS in `public/css/`, fonts vendored in `public/vendor/` (Inter, Source Serif 4 italic, JetBrains Mono; all SIL OFL). Works offline and same-origin, so it runs behind the hosted app's Basic auth unchanged.

## Two-minute demo script

> Updated 30 Nov 2026 for the polish (`claude/polish-a-console`): labels below are the new ones. See `docs/overnight/POLISH.md`.

### Guided demo (start here)

Press **Play demo persona** on the welcome screen (or ▷ in the top bar). The fictional funder answers through the real conversation, and the story is told in eleven beats. On each beat the page dims except one region, with a short caption beside it:

1. their words;
2. kept verbatim;
3. threat models as tool inference;
4. a crux with its source;
5. pushback with a published view;
6. the first read, locked;
7. the funnel;
8. the first read against the tool;
9. one shortlisted option's gate, check by check;
10. fit, scored separately;
11. every claim with a status and a source.

It ends on **Your turn** (Start a thesis · Explore this one). The run takes about 75 seconds on Auto.

Talking over it live, switch the bar at the foot to **Step**: the demo then waits on each beat.

| Key | Auto | Step |
|---|---|---|
| Space | pause and resume | next beat |
| → / ← | next / previous beat | next / previous beat |
| Esc | leave the demo, keep the thesis | same |

Back re-shows earlier beats, even on another screen, without undoing anything. The mode is remembered between visits. With Claude on, replies take longer, and each beat waits for its region (the spinner in the bar shows a reply is coming).

After **Explore this one**, the steps below show the rest by hand.

The persona takes about 65 seconds on its own (75 with Claude on), so the two minutes cover the three strongest moments; the rest follows if there is time. Checked tonight by following this script literally on a fresh server.

1. **Overview, before a thesis** (0:00). One line, two buttons and three figures: 311 open asks, 6 threat models, 19 intervention types. Click **Play demo persona** (or the ▷ icon in the top bar, tooltip "Play demo") for the guided run above; the rest of this script is for walking through by hand.
2. **Thesis** (0:10 to 1:15). The fictional funder answers in their own words. **Moment one:** each answer lands in the **Your thesis** panel on the right, word for word in serif italic, under one-word headings (Goal, Worry, Cruxes, Money, First read); matched threat models carry a dashed **Tool inference** tag and a "% match". At each crux a card shows **Standard view**, the source (book icon, link, author) and the **Crux** question; when the funder departs, a **Pushback** card shows a published view that departs from the standard argument, "If you're right:" and its source (the persona meets two: the first cites Belrose and Pope; the second, on "Strong incentives to deploy autonomous agents", has no source in the library yet, and the card says so). The first read is its own step: a lock note "Locked once sent", the primary button **Lock first read**, pressed twice ("Confirm lock"), then the composer turns into "First read locked" with **See results**.
3. **Overview after the lock** (1:15). **Moment three:** a small **Locked** mark beside the title, and the funnel counts up: 311 **Open asks** → 148 **Close matches** → 117 **Pass gate** ("✓ 53 on record · – 64 by exception", with "× 31 fail" apart) → 15 **Shortlisted**. **Asks against budget** draws each total against a labelled $400k budget line, over-budget hatched amber with ⚠ +$20k. **Close matches by step** shows where the funder's positions reshape the ranking as Tool inference chips ("Differs · Model games training… · Weight ×0.4"; the sentence is on hover). **First read and tool** keeps the funder's words verbatim, then Both / Tool adds / Only you.
4. **An opportunity** (1:35). Press **Open shortlist** (top right), then option 3 (a surrogate base model for interpretability: a verified platform record and tool research on ten claims). **Moment two:** the page is one screen. Under the title, three blocks read in five seconds: **Gate** ("Passes gate" in green with a shield; each check a mark: Ask, Size, Track record, Reliability, reason on hover), **Fit** (88/100, the path it rests on, "In your first read"), **Claims** in two rows named after their sections: Claims and records (verified · claimed by applicant) and Tool research (supported by tool research 1, partly supported 7, not found 1, could not check 1; a badge opens Tool research filtered to it). Everything else is in sections that open on demand, each with its count: **Gate checks** (every check and its reason), **Fit** (the arithmetic and paths), **Claims and records** (every claim with its status and source link), **Tool research**, **Delivery record**, **Theory of change**, **Review evidence**, **Others likely to fund**, **Reliability**, **History**, **Listing details**. Open **Gate checks** to show the proportion check: its $50k of verified funding is money already given to this same project, not an earlier grant; say so before anyone asks.

**If there is more time** (about two minutes more):

5. **Decide** (2:00). In the **Decision** card on the right, choose **Fund**, type 40000 in **Amount**, then **Record: Fund**. On option 1 the gate badge is amber and dashed, "Passes by exception" (reason on hover), never a silent pass, and the form warns when the amount is above the $10k the exception covers. **Memo** (top right) downloads the whole record as Markdown; **Listing details → API** opens the exact JSON record the page is drawn from.
6. **Data and connections** (2:30). Click **Endpoints** (top right of that page). Each `/api/v1/*` endpoint shows method, path and a short name, with **Copy request** and **Send request** for a live response; `/api/v1/match` sends the funder's own goal and worry statements, so its scores match the Thesis screen. Connection cards show name and a status pill (Connected / Not connected); setup commands are behind **Setup**. For this audience this is the moment to linger on.
7. **Map, Portfolio, Gaps, Decisions** (3:00). **Show on the map** on option 3 traces it back to the funder's words. Portfolio carries a **Starting point** badge, ranks as "Shortlist #", and the stress test "If a crux flips: 4 of 12 still hold". Gaps shows each step with little gate-passing work ("Pass gate 0 of 0"), a **Starting point** plan, and people each badged **Suggestion** with a source. Decisions has the decision in its timeline, with **Export JSON** and **Export CSV**, and **New thesis**.
8. **Extras.** In the Pipeline, tick three rows and press **Compare** for the gate checks, fit and evidence side by side. For a richer research example, press Ctrl K and type "ActionLens" (researched with Claude: four claims supported by tool research; a close match, not on the shortlist). **Thesis report** on the Overview downloads the whole thesis as Markdown. The sidebar foot ("311 open · fetched 41h ago") opens the system status: Claude, Reliability API, private stack.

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

## What changed in the engine (additive, plus a few small wording and validation fixes)

- `src/console.js` and three read-only endpoints: `GET /api/sessions/:id/pipeline` (every close match as a compact row), `/overview` (the Overview's figures), `/opportunities/:oid` (one option in full, including `others_likely` from the public-signal rule the portfolio already uses). Tests in `test/console.test.js`.
- `GET /api/research/:id` gains a `progress` field (current stage and stages done) so the two-minute research wait shows real progress. `src/research/runner.js` reports stages; nothing else in the research path changed.
- `src/server.js` serves `.woff2`, `.txt`, `.md`, `.webm` and `.png` with the right types, and gzips text responses over 2 KB when the browser accepts it (the results payload drops from about 450 KB to 75 KB).
- One wording fix in `src/ranking.js`: the track-record reason said "N verified signals" even when one was a claim supported by tool research, which broke the rule that tool research is never called verified. It now says "track-record signals" and notes when tool research counts.
- `GET /api/sessions/:id/pipeline?scope=all` lists every open listing, not just close matches (the "All open listings" view).
- Callers' mistakes are answered as such: a body that is not valid JSON gets 400 "The request body is not valid JSON." (was 500), `/api/v1/match` without a non-empty `statements` array gets 400 with the expected shape (it used to return all-zero matches), and so does `/api/v1/rank` without `funder.templates` naming a library template (it used to return an empty shortlist with 200). Private uploads with an unknown format, no content, invalid JSON or no rows are refused with 400 and leave what is loaded alone (an empty upload used to replace it, and an empty body was a 500); a ratings import with nothing usable is a 400 (was 200); a reply whose `text` is not a string is a 400 (was 500). A body over 5 MB is a 413 (was 500). A decision other than fund, maybe or pass, for an unknown option, or with an amount that is not a number gets 400 and is not logged (it used to be stored as given). Error responses no longer echo the internal `_code` field. Tested.
- A pushback's departure carries `source_author` next to the existing `source_title` (from the template's source list), so the card names who argues the position. Tested.
- `GET /api/status` adds `data.listings_fetched_at`, the latest time a listing was actually fetched from the platforms. `generated_at` is when `data/opportunities.json` was built, which can be later when the build reused cached responses (tonight: built 30 Nov 00:04 UTC from listings fetched 29 Nov 01:24 UTC). Every "fetched" on screen, and the `/pipeline` and `/overview` endpoints added tonight, now use the fetch time. Tested.
- A Pipeline row's `best` is the path its fit rests on (the best path of the threat model with the highest weighted score, as in the fit arithmetic), not the highest unweighted path. Pipeline rows carry the words their best path rests on (`best.evidence`, at most four), so the list can say a match is a keyword match, and `research.cited_only`, the number of "partly supported" verdicts that rest only on work the applicant cites (28 of 51 across the demo persona's close matches), so "Needs a look" no longer flags those.
- A decision now also records `gate_at_decision` (passed, little public record, by exception) for any option, including ones opened from "All open listings"; `gate_passed` keeps its meaning (what the shortlist showed, null when the option was not on it), so the evaluation's override counts are unchanged. Tested.
- `POST /api/sessions/:id/filters/remove` (`{ kind: intervention | keyword | organisations_only | max_ask, value }`) lets the funder remove a filter the tool inferred from their words, for example from a summary correction; it is logged as a `filter_removed` event and shown in the decision timeline, and the funder's statements are untouched. Tested.
- `POST /api/sessions/:id/name` gives a thesis a label (trimmed, at most 80 characters, logged as a `renamed` event); `GET /api/sessions` includes it. The funder's statements are not touched.
- From the final credibility audit: the track-record check is labelled "Track record" (was "Verified track record", though its signals can include tool research) and a pass by exception carries `by_exception: true`, so an integrator reading `/api/v1/rank` or an option's JSON can tell it from a pass on a record; the shortlist logged when results are shown carries `gate_by_exception` per option, and the decisions CSV a `gate_by_exception` column. Tested.
- `npm test`: 41 tests, all pass. Test servers take a free port from the operating system, so the suite does not collide with a server already running.

## Known issues

- Fit scores on the shortlist sit between 81 and 89, so the fit bars look alike. They are absolute (0 to 100), not rescaled, on purpose.
- Some listings rank on keyword matches that a human would call off-topic (an animal-welfare purchase study scores on a scheming step). This is the keyword tagger in `src/classify.js`, unchanged here; Claude tagging is already on the roadmap.
- GitHub is unreachable from the cloud container (HTTP 401), so code claims show "could not check" with that error as the evidence.
- The threat-model library covers loss of control only, so a misuse-focused funder gets weak matches. The Console now says so plainly ("Outside the library": no pushback, keyword matching only).
- A thesis typed live, even within loss of control, can be misread by the keyword rules (three hands-on tests tonight; STATUS.md, Version A, A8 and A9): money phrases such as "usually 25-50k, total around 300k" (the summary card now shows the figures read, with the words they came from, before "Looks right"); a threat model the tool does not offer (it can now be added from the library at that step); a constraint in plain words that is not turned into a filter (the panel says so). With Claude on, matching and crux reading are done by Claude and checked against the rules.
- A threat model the funder leaves unmarked at the confirm step is left out of the ranking, and the confirm card says so. Through the API, a status the engine does not recognise is stored as "unmarked" and counts at weight 0.5; the Overview badges such a model "Not marked by you" (STATUS.md, Version A, A9).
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
- **Unrecognised threat-model statuses over the API** (A9). The app drops a model the funder leaves unmarked; an API caller's unknown status is kept and counts at 0.5. Consider refusing it.
- **Step weights and direction** (A10). A departure counts 0.4× whichever way the funder's reason points.
- **Money parsing** (A8, A9). Ranges with a typical figure, and corrections, are often misread; the summary card shows what was read so the funder can correct it.
- **Claude in the hosted demo** (Waiting on Alex 2). A conversation costs a few cents; "Run research" about $1.80 per option. Set `THESISMAP_SPEND_CAP_USD` before visitors use it.
