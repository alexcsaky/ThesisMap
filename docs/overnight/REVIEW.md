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

No build step and no framework: plain ES modules in `public/js/`, CSS in `public/css/`, fonts vendored in `public/vendor/` (Inter, Source Serif 4 italic, JetBrains Mono; all SIL OFL). Works offline and same-origin, so it runs behind the hosted app's Basic auth unchanged.

## Two-minute demo script

1. **Overview, before a thesis** (0:00). The welcome states the product in one line and shows what is behind it: 311 open asks, 6 threat-model templates, 19 intervention types. Click **Demo persona** in the top bar.
2. **Thesis** (0:10 to 1:10). The fictional funder answers in their own words. **Moment one:** each answer lands in the thesis panel on the right, word for word in serif italic; the matched threat models appear labelled "Tool inference"; at each crux a card shows the standard argument and who argues it, with the source link, and when the funder departs, a **Pushback** card names a known version of their position with its source. The first read is its own step: "Record and lock", then a lock card.
3. **Overview after the lock** (1:10). **Moment three:** the funnel counts up, 311 open → 148 close → 117 pass the gate → 15 shortlisted, with asks against the $400k budget (over-budget in amber), where the close matches sit in the funder's threat models, the first read against the tool, and "Next to decide". **Thesis report** downloads the whole thesis as Markdown for a funding committee.
4. **Pipeline → an opportunity** (1:25). Open the shortlist, then option 3 (a surrogate base model for interpretability: a verified platform record and tool research on ten claims). **Moment two:** the gate first, every check with its reason (where the small-ask rule applies, as on option 1, it shows in amber as "Passes by exception", never a silent pass), fit separately with its paths and the funder's stance, then every claim in a table with "claimed by applicant" and a source link, verified records, and tool research. Choose **Fund**, type 40k, **Record**. **Memo** downloads the whole record (gate, fit, every claim with status and source, the funder's words and the decision) as Markdown to pass to a colleague. For a richer research example, press Ctrl K and type "ActionLens" (researched with Claude: four claims supported by tool research). Back in the Pipeline, tick three rows and press **Compare** for the gate checks, fit and evidence side by side.
5. **Map, Portfolio, Gaps** (1:40). "Show on the map" traces the option back to the funder's words. Portfolio is worded as a starting point, with the crux-flip stress test. Gaps shows where little gate-passing work exists, with suggested people labelled as suggestions, each with a source.
6. **Decisions and Data** (1:50). The decision just made is in the timeline; export as JSON or CSV. Data and connections shows the `/api/v1/*` endpoints as integration points, each with a copyable request and a live response.

## What changed in the engine (additive only)

- `src/console.js` and three read-only endpoints: `GET /api/sessions/:id/pipeline` (every close match as a compact row), `/overview` (the Overview's figures), `/opportunities/:oid` (one option in full, including `others_likely` from the public-signal rule the portfolio already uses). Tests in `test/console.test.js`.
- `GET /api/research/:id` gains a `progress` field (current stage and stages done) so the two-minute research wait shows real progress. `src/research/runner.js` reports stages; nothing else in the research path changed.
- `src/server.js` serves `.woff2`, `.txt`, `.md`, `.webm` and `.png` with the right types, and gzips text responses over 2 KB when the browser accepts it (the results payload drops from about 450 KB to 75 KB).
- One wording fix in `src/ranking.js`: the track-record reason said "N verified signals" even when one was a claim supported by tool research, which broke the rule that tool research is never called verified. It now says "track-record signals" and notes when tool research counts.
- `GET /api/sessions/:id/pipeline?scope=all` lists every open listing, not just close matches (the "All open listings" view).
- `POST /api/sessions/:id/name` gives a thesis a label (trimmed, at most 80 characters, logged as a `renamed` event); `GET /api/sessions` includes it. The funder's statements are not touched.
- `npm test`: 35 tests, all pass.

## Known issues

- Fit scores on the shortlist sit between 81 and 89, so the fit bars look alike. They are absolute (0 to 100), not rescaled, on purpose.
- Some listings rank on keyword matches that a human would call off-topic (an animal-welfare purchase study scores on a scheming step). This is the keyword tagger in `src/classify.js`, unchanged here; Claude tagging is already on the roadmap.
- GitHub is unreachable from the cloud container (HTTP 401), so code claims show "could not check" with that error as the evidence.
- The threat-model library covers loss of control only, so a misuse-focused funder gets weak matches.
- Custom saved views in the Pipeline are kept in the browser (localStorage), not on the server.

## Decisions waiting on Alex

See "Waiting on Alex" in `docs/STATUS.md`; the items specific to this version are listed there under "Version A".
