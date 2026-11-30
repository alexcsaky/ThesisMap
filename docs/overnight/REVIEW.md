# C1 Atlas: review notes for Alex

Branch `claude/overnight-c1-atlas`. Final, 30 Nov 2026, 07:00 PST.

**Polished on 30 Nov (later the same morning) on `claude/polish-c1-atlas`:** far fewer words on every screen (marks instead of sentences), checked end to end by three typed funders, under hosted conditions and with Claude on. What changed and the before and after word counts: `docs/overnight/POLISH.md`. The demo script below uses the polished labels; the rest of this file describes the overnight build.

**Live preview:** https://alexcsaky--thesismap-c1-web.modal.run (password-protected; it answered HTTP 401 without the password at 07:00 PST, so it is up). It was deployed by the coordinating session from its own branch, not by pushes to this one, so it may not include this branch's last commits; `npm start` on this branch is the reference.

Screen sizes checked: 1440×900 and 390×844 on every run of `npm run ui-check`; laptop 1366×768 and tablet 1024 px by hand earlier in the night. 1280×720 was not checked separately (the coordinating session's request for it reached this session only after 07:00).

## What this version is

The map is the whole product. The funder's own sentences sit on the left of one calm canvas. As they answer, threat models (resting on their exact phrases), the steps of each argument (forking wherever they depart from the standard view) and finally real, open funding options grow out of those sentences. The conversation, the pushback, the evidence and the decisions all happen docked to that map or in sheets beside it, so anyone watching can trace how this person's beliefs lead to these grants, and see where the argument is thin.

## How to run it

```
git checkout claude/polish-c1-atlas      # the overnight build: claude/overnight-c1-atlas
npm install
npm start            # http://localhost:3000, no key needed
```

Optional check, in a second terminal while `npm start` runs with the Claude key unset: `npm run ui-check` plays the demo persona through the UI and saves the screenshots (about 4 minutes). It needs Playwright with Chromium installed (`npm install --no-save playwright && npx playwright install chromium`); Playwright is not a dependency of the app.

Checked at 06:27 PST on a fresh clone of the pushed branch: `npm test` 33 pass, `npm run ui-check -- --quick` passed (stage screenshots only).

## What to look at first

- `docs/overnight/walkthrough.webm`: the demo persona at 1440×900, 104 s, recorded by `npm run walkthrough`.
- `docs/overnight/shots/`: every stage and view, desktop and phone, light and dark, in demo order (index in `shots/README.md`).
- `docs/overnight/DESIGN.md` (point of view, layout, type, colour, the three moments) and `docs/overnight/LOG.md` (every cycle, with the independent reviews and what was done about them).

## Two-minute demo script (polished labels)

1. **Open the page** (desktop, 1440 px or wider is best). Four numbered bands head the map: *Your words*, *Threat models*, *Steps*, *Funding options*. The empty bands show the shape of what will land there; the options band is a hatched, locked block reading "Sealed · 311 open asks". Press **Demo** in the rail (left edge) to watch a fictional funder, or type into the question box on the right. Press the rail's **Stop** at any point to take over.
2. **Moment one: the first answer lands.** The typed answer flies from the box into a card on the left, in serif, word for word. After the second answer, threat models appear as dashed cards marked "Tool inference · 80%"; the phrases each rests on are underlined in the funder's cards in that model's colour. The dock asks "Do these fit your view?" with **✓ Fits / Partly / ✕ No** for each, then **Continue** (or **None fit**).
3. **The steps unfold** as transit lines, one per threat model kept. The band head counts departures in red ("≠ 2").
4. **Moment two: the crux fork.** The step under discussion forks on the map: "Standard · Carlsmith" against "Yours". The dock shows **Standard view** (text, **More**, "— source") beside **You** (the crux question), with chips (It doesn't differ, Partly, It differs, I reject this framing). When the funder differs, **Pushback** quotes **Another view** with "If so:" and "— source". From then on the step reads "≠ You differ" in red.
5. **Moment three: the reveal.** The first read is written under a lock and **Seal**ed. Only then do routes draw to groups of real, open options. Each route head reads like "9 options ✓ 9 ▨ 1" (how many, how many pass the gate, gaps). Each card leads with its gate mark: a filled green tick passes on a verified record; a **hollow dashed ochre tick with "record waived"** passes only because the ask is small; a **hollow blue tick with "tool research"** passes on tool research alone; a dashed red cross fails. Hover any mark for the reason. The sealed first read heads the options with "Both / Tool adds / Only you". Hatched "▨ Gap · ✓ 0 … Plan →" cards and "▨ GAP" on steps mark where nothing fundable exists.
6. **Read a pass honestly.** Open **Benchmark Reporting Census** (second). The sheet: title, ask, "in your first read"; then **1 Quality gate** (each check a chip: ✓ Ask, ✓ Ask size, R Track record "tool research"; **Reasons** opens the full text), then **2 Fit** (one row per path, with its number; lit on the map), then **3 Claims**, each with "verified", "claimed by applicant" or a tool-research verdict and its source. Type 40k, press **Fund**. The strip along the foot of the map shows the chain: the funder's phrases → threat model → step → kind of work → Gate → Fit.
7. **Flip the crux.** Click a red "≠ You differ" step; the sheet shows "12/12 grants hold" with **Flip and preview**. Cards wear "↑ 4", "↓ 2" or "New"; the bar at the foot reads "What if … +3 −3 ↕5" with **Back to your view**. Nothing is saved.
8. **Lenses** (above the map): **Money** (a "Starting point" portfolio, "$277k across 12 grants · $123k left", each ask on one scale), **Evidence** (verified · researched · claimed), **Gaps** (each with a plan and suggested people, labelled "suggestion"), **Decisions**.
9. **Rail:** **Log** (export the session's decision log; reopen any session), **Data** (sources, your uploads marked "your data · local", the API for other grantmaking software), **Evaluate** (the back-test: "8/15 pass on a small ask alone").

Map controls: drag or two-finger scroll pans; mouse wheel, pinch or + − zoom; **Fit** (bottom-left, or 0) fits the width, press again for the whole map; double-click the background fits too. The map cannot be lost off screen.

## What changed in the engine (additive only)

- `src/atlas.js` (new) with two read-only endpoints in `src/server.js`:
  - `GET /api/sessions/:id/live-map` returns the map during the conversation. Before the funder marks threat models, it includes the candidate matches, flagged `inference: true`.
  - `GET /api/sessions/:id/what-if?flip=templateId:stepId[,…]` re-ranks a copy of the session with those crux positions flipped. It returns the usual results payload plus `what_if`, and saves nothing. Internally, `results()` gained an option to skip recording what was shown; the existing route behaves as before.
  - The what-if endpoint ignores steps that do not exist and repeated flips; with nothing valid to flip it answers 400.
- `POST /api/sessions/:id/decision` accepts an optional `what_if` array (the flips shown when the decision was made) and stores it on the decision. Decisions without it are recorded exactly as before.
- `POST /api/sessions/:id/rfp` also accepts `{ template, step }` to name the gap. `{ index }` still works as before.
- `src/portfolio.js`: `flipState` is now exported (no behaviour change).
- `src/server.js`: MIME types for `.woff2`, `.txt`, `.png`, `.md`; files under `/vendor/` get a one-day cache header.
- `test/atlas.test.js`: 4 new tests. `npm test`: 33 pass.
- No changes to `config/`, `data/` or any existing response shape.
- Outside the engine: `.dockerignore` and `deploy/modal_app.py` skip `docs/overnight/` (screenshots and video), so they never go into a deployed image.

## Known issues (honest list)

- **The engine's ranking shows through.** Fit is keyword-based, so the persona's shortlist clusters at fit 84 to 89. It also includes off-topic listings, such as an animal-welfare paper and a clinical-LLM benchmark, because their text mentions evaluations. About half of the shortlisted options (8 or 9 of 15 in the persona runs) pass the gate only through the small-ask rule. Ties are not broken on evidence, so the persona's top option (fit 89, nothing verified, track record waived for a small first ask) ranks above an equally fitting option with supported claims, and the portfolio proposes $40k for it, above the $10k that earned the waiver. The Atlas shows all of this plainly ("track record waived: small first ask"; Evaluate, "On your map"); it does not hide it. Fixing it is engine work (STATUS: "In progress" 4 for fit; "Waiting on Alex" F for ties and caps).
- **Engine wording.** `src/ranking.js` calls claims supported by tool research "verified signals" in the track-record check's reason. The Atlas relabels them ("supported by tool research, not verified") and lists what was counted. Other front ends would show the engine's wording (STATUS, Waiting on Alex E). The research budget note in `src/research/review.js` writes ordinals with "th" whatever the number ("23th percentile"), and the committed research files carry that text; the Atlas shows it as written. A one-line engine fix, then a research re-run, would correct it.
- **Disputed steps often have no options of their own.** Options are grouped by the step that contributes most to their fit, which is usually one the funder agrees with. A dispute shows as a red label and a forked station, and its effect appears through the what-if preview, not as its own group of options.
- **Pushback can quote a position that points the other way.** The engine picks a "known departure" by keyword. For the persona, who differs by being *more* worried (scheming emerges gradually), it quotes a sceptical position (the counting argument). The dock now says the quoted position may not be the funder's. A better match is engine work in `src/elicitation.js` (`pickDeparture`).
- **Two numbers that look contradictory but are not** (found in the last read of the screenshots; wording only, left for after the demo):
  - In an option sheet, "this route alone gives fit 90" can sit under a total fit of 89. The route figure is the threat-model fit before the engine's size factor (`src/ranking.js`: fit = threat fit × size factor); the sheet does not say so. Suggested wording: "this route alone gives threat fit 90, before the size adjustment".
  - In a what-if, "12 of 12 proposed grants still hold" can appear while the banner says "2 enter the shortlist, 2 leave". The stress test covers the proposed portfolio only, not the whole shortlist. Suggested wording: "12 of 12 proposed grants (the portfolio, not the shortlist) still hold".
  - Toasts ("15 open options shortlisted from 311…") sit over the band headers for 3.4 seconds and show in some screenshots; on a live screen they clear by themselves.
- **Option titles are clamped to two lines on the map**; the sheet and shortlist show them whole. The crux fork's lane label is cut to one line ("Yours · differs (see…"); the funder's own words for that step are in full in their card and in the step sheet. The funder's words are never clamped.
- **Pan and zoom:** a plain mouse wheel pans the map; zooming needs Ctrl or ⌘, a pinch, the + and − buttons or the keys. This suits trackpads; some mouse users expect the wheel to zoom.
- **Phones get a guided vertical view, not the canvas.** At 760 px wide or narrower the same structure is shown as stacked sections. Tablets from 768 px get the canvas. On a phone, the back-test table in Evaluate is wider than the screen: its third column (the interval bars) scrolls within the table.
- **The research waiting state was checked visually without starting a run.** "Run research" was never clicked with Claude on (spend). The Claude-on path was checked once, for the conversation only.
- **Local residue:** `npm run ui-check` creates demo sessions in `data/local/sessions/` (git-ignored). The log shows them; empty ones are collapsed into a count.
- **Screenshots** are at 1× on desktop and 2× on phone, to keep the folder under 30 MB.

## Waiting on Alex

Full list in `docs/STATUS.md` (items A to F for this branch). In short:

- **A.** Which front end to ship. `main` is untouched; merging this branch would change the hosted demo on its next deploy.
- **B.** Clear `data/local/sessions/` before a live demo on a machine that has run the UI check, if you want an empty log.
- **D.** Whether decisions made during a what-if preview (now tagged `what_if`) count in the override analysis.
- **E and F.** Engine follow-ups: reword "verified signals" when they are tool research; break fit ties on evidence; cap allocations to options whose track record was waived.
