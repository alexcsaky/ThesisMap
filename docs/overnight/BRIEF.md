# Overnight build brief (shared by every version)

Written 29 Nov 2026, 23:55 PST. Several sessions are each building a different upgraded version of ThesisMap overnight. Alex reviews them all at **07:00 PST on Monday 30 November 2026** and demos one that same day, to someone who works on automated grantmaking. You own one version. Your direction is in `docs/overnight/briefs/<your-version>.md`.

Read first, in this order: `AGENTS.md`, `docs/CONTEXT.md`, `docs/STATUS.md`, this file, your version brief.

## What Alex wants

The current interface works end to end but is not beautiful. He wants a **new, fully functional, upgraded version** in your direction: the interface, the flows and the features all reworked so the product looks and feels like the best version of that direction, not the old page with new colours. Beautiful front-end design is the priority. You work continuously and keep improving until 07:00 PST; there is no "done" before then.

## Step 0: preflight (do this before anything else, and print the result)

Alex is awake for a short while after launch, so failures must surface in the first few minutes. Check each item and print one table with pass or fail and the error:

1. `node -v` is 20 or later; `npm install` succeeds; `npm test` passes (29 tests).
2. The app starts without a key: `env -u THESISMAP_ANTHROPIC_API_KEY -u ANTHROPIC_API_KEY PORT=3000 node src/server.js`, and `GET /api/status` answers.
3. Playwright works: `require('playwright')`, `chromium.launch()` with no options, screenshot of `http://localhost:3000`. Do not run `playwright install`.
4. You can push: make an empty-diff-safe first commit (add your `docs/overnight/LOG.md` with the preflight table) and `git push -u origin <your branch>`.
5. Subagents: spawn one trivial subagent with model `opus` and effort `high` and confirm it answers.
6. `TZ=America/Los_Angeles date` prints the time.

If something fails, say so plainly at the top of your reply, work round it if you can, and carry on with everything that does not depend on it.

## Hard rules

- **Never push to `main`.** Every push to `main` redeploys the live hosted demo, which is Alex's fallback for today. Push only to your own branch.
- **The engine stays shared.** Changes to `src/`, `config/`, `data/` and the JSON API are additive only: new endpoints and new fields are fine, existing response shapes and behaviour stay as they are, and `npm test` stays green. Alex must be able to pick any version's front end without inheriting a different engine. Add tests for anything you add server-side.
- **Everything on screen is real.** No mocked stages, no placeholder numbers, no invented charts, no lorem ipsum, no sample rows presented as data. Every figure comes from the API or the committed data, and if a number does not exist yet, add an endpoint that computes it or leave it out. A dashboard of made-up KPIs would destroy the product's credibility with this audience.
- **Keep the nine things in `docs/CONTEXT.md` under "What the interface must keep".** Restyle them freely; do not remove, merge or blur them. In particular: a status and a source on every claim, gate shown separately from fit and first, the fallback flagged, the funder's words verbatim, first read locked before results.
- **Rendering safety**: all applicant and funder text is untrusted. Keep `esc()` and `safeUrl()` or their equivalents on every interpolation and link.
- **Same-origin and offline-safe.** The hosted app sits behind HTTP Basic auth and the demo may run on poor wifi: no CDN scripts, no remote fonts. Vendor what you use into `public/` (fonts as woff2 with their licence file; `npm pack @fontsource-variable/<name>` is an easy way to get them), and note each in `public/vendor/README.md`.
- **No build step, no framework** (default, per `docs/CONTEXT.md`). Plain ES modules, modern CSS and small vendored libraries are fine. Split `public/app.js` into modules. If you become convinced a build step is worth it, do not add one; list it under "Waiting on Alex".
- **The app works at every commit.** Before each commit: `npm test` passes, and your UI check (below) runs the demo persona from first question to exported decision log with no console errors.
- **Spend**: develop with the Claude key unset (command above). You may run the Claude-on path once near the end to check it renders, with `THESISMAP_SPEND_CAP_USD=3`. Never click through "Run research" in a loop.
- British English in all user-facing text and docs. No credentials in the repo. Follow `docs/data-access.md` for anything fetched from outside.
- Do not ask Alex questions; he is asleep. Pick a sensible default, carry on, and list it under "Waiting on Alex" in `docs/STATUS.md`.
- Do not open a pull request.

## How to work

**First hour: commit to a design, then build the shell.**

1. Load the `frontend-design` skill (and `dataviz` before any chart) if they are available, and follow them.
2. Run the current app with the demo persona and screenshot every view, so you know the whole flow and the real data before redesigning it.
3. Write `docs/overnight/DESIGN.md` (one page): the point of view in two sentences, the information architecture (every screen and what it is for), the type scale and typefaces, the colour tokens for light and dark, spacing, the component list, and the three moments in the demo that should make the viewer sit up. Decide; do not list alternatives.
4. Write `scripts/ui-check.js` early: a Playwright script that plays the demo persona end to end, visits every view, fails on any console error or failed request, and saves screenshots at 1440×900 and 390×844 in light and dark to `docs/overnight/shots/`. Every later cycle depends on it being fast and reliable.
5. Build the new shell and navigation, move the whole flow into it working, commit and push. From then on there is always a working version on your branch.

**Then improvement cycles until 06:30 PST.** Each cycle:

1. Run `ui-check`, then **look at the screenshots** (open the image files) as a demanding design director would. What is the weakest screen? What looks default, cramped, misaligned, unfinished or confusing?
2. Pick the single highest-value improvement, whether that is design, flow or a feature, and do it properly.
3. Run `npm test` and `ui-check`, look at the result, fix what is off, commit and push.
4. Add a line to `docs/overnight/LOG.md`: time (from `TZ=America/Los_Angeles date`), what changed, what is next.
5. End the turn by printing the output of `TZ=America/Los_Angeles date` and one line saying what the next cycle will improve.

Roughly every 90 minutes, get an independent view: give a fresh subagent only the screenshots and the two-sentence point of view (not your code or your own opinion of it) and ask for the five most damaging problems, ranked. Fix the ones you agree with. Use subagents with **model `opus` and effort `high`** for this and for independent pieces of implementation that can run in parallel (separate views, the UI check, an accessibility pass); set both explicitly on every subagent call.

Spread the effort across the whole flow in the order a demo would show it: first screen and conversation, crux pushback, summary and first read, the results (map, shortlist, option detail with gate, fit and claims), portfolio, gaps, decisions and the decision log, your data and connections, evaluation. A flawless first screen with a neglected results page is a failure. Empty, loading and error states count: "Run research" takes two minutes with Claude on, and that wait should look intentional.

Quality bar: it should stand next to the products named in your brief without embarrassment. Real typographic hierarchy, consistent spacing, aligned edges, considered empty states, keyboard access, visible focus, contrast that passes WCAG AA in both themes, no layout jumps, nothing that scrolls sideways on a phone, restrained and purposeful motion that respects `prefers-reduced-motion`.

**Do not start a risky refactor after 05:30 PST.**

## Hand-over (06:30 to 07:00 PST)

Stop feature work at 06:30 and produce:

1. `docs/overnight/REVIEW.md`: what this version is in three sentences; how to run it (`git checkout <branch>`, `npm install`, `npm start`); a two-minute demo script naming the three strongest moments; what changed in the engine, if anything (additive only); known issues, honestly; decisions waiting on Alex.
2. `docs/overnight/shots/`: the final screenshots of every screen, desktop and phone, light and dark, named in demo order.
3. `docs/overnight/walkthrough.webm`: a Playwright recording of the demo persona run at 1440×900, if you can keep it under 20 MB.
4. `docs/STATUS.md` updated (current facts for this version, "Waiting on Alex", and an estimate of this session's spend), committed.
5. A final check, printed as a checklist with the evidence: `npm test` exit code, `ui-check` result, `git status` clean, `git log origin/<branch> -1` matching `HEAD`.

The work is finished only after 07:00 PST and only once that checklist has been printed with every item passing.

## How the session is kept running

`.claude/settings.json` registers a Stop hook (`.claude/hooks/overnight-stop.sh`) that acts only on branches named `claude/overnight-*`: if you try to end a turn before 07:00 PST it sends you back to work, and after 07:00 it does nothing. Leave both files as they are. Alex may also set a `/goal` in the session with the same deadline. Neither is a reason to make busywork: every cycle should leave the product visibly better.
