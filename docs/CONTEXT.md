# Context for a new agent (written 30 Nov 2026, for UI, UX and front-end work)

Read `AGENTS.md` first: it is the brief and the rules. This file is the hand-over for someone changing the interface. `docs/STATUS.md` has the current facts, spend and the decisions waiting on Alex; update and commit it at the end of every session.

## What the product is, in one paragraph

ThesisMap is a decision tool for AI safety grantmakers. A short conversation draws out what the funder wants to change, how they think AI goes wrong and what they give per grant. The tool matches that to a library of threat models, pushes back where the funder departs from the standard argument, asks what they would fund today (locked before any recommendation), and then shows a map from their own words to open funding options, ranked by a quality gate first and fit second. The demo audience works on automated grantmaking, so the end-to-end flow matters more than polish on any one stage.

## Where things are

- Branch: `main` is the trunk (created 30 Nov 2026 from the earlier working branches, which are fully merged into it).
- Hosted demo: https://alexcsaky--thesismap-web.modal.run, password-protected (HTTP Basic, any user name). **Every push to `main` redeploys it** through `.github/workflows/deploy.yml`, restarting the one container. Do not push half-finished UI to `main` close to a demo; work on a branch.
- Run locally: `npm install`, `npm start`, open http://localhost:3000. No key is needed; without `THESISMAP_ANTHROPIC_API_KEY` every step uses the deterministic paths. `npm test` runs 29 tests in a few seconds (none of them touch `public/`).

## The front end as it stands (C1 Atlas, branch `claude/overnight-c1-atlas`)

The map is the whole interface: one SVG canvas with four bands (the funder's words, threat models, steps, funding options). The conversation is docked to it, and everything else opens in panels beside it. There is no framework, no build step and no runtime dependency. The fonts are vendored in `public/vendor/` (see its README). The server sends `cache-control: no-store` for everything except `/vendor/`.

| File | What it holds |
|---|---|
| `public/index.html` | The shell: the quiet rail, the top bar (lenses, budget meter, Transcript, Shortlist), the stage (`#canvas`, `#mobile`, `#dock`, `#panel`, `#railpanel`, `#whatif`, `#routestrip`, `#intro`). |
| `public/styles.css` | Tokens for the day and night charts on `:root` (also `[data-theme]`), then every component. Serif (Newsreader) is used only for the funder's own words and the wordmark. |
| `public/js/main.js` | State, data loading, orchestration, panels, lenses, what-if, research polling, the demo persona. |
| `public/js/layout.js` | A deterministic layout of the four bands: positions depend only on the data, so nothing jumps. It groups options by the station they mainly serve, with three per route and a "+N more" place. |
| `public/js/canvas.js` | The SVG renderer. Nodes are keyed by id and tween to new positions. Also pan and zoom (pointer, wheel, pinch, keyboard), the minimap, band headers, and keyboard movement between nodes. |
| `public/js/dock.js` | The question dock, rendered from the last tool turn: crux fork card, pushback, template marks, summary, sealed first read. |
| `public/js/panel.js` | The right panel: shortlist, and sheets for an option (gate before fit), step (crux and what-if), threat model, word, gap, first read, and the portfolio, evidence, gaps and decisions lenses. |
| `public/js/views.js` | Rail panels: decision log, data and connections, evaluation. |
| `public/js/mobile.js` | 760 px wide or narrower: a guided vertical version of the same layout, where each station names its destination. |
| `public/js/util.js` | `esc`, `safeUrl`, `link`, `api`, text measuring and wrapping, labels. |
| `scripts/ui-check.js` | Plays the persona through the UI to an exported log, then shoots every stage and view at 1440×900 and 390×844 in light and dark (`npm run ui-check`). It fails on any console error, failed request or sideways scroll. |
| `scripts/walkthrough.js` | Records `docs/overnight/walkthrough.webm`. |

Two read-only endpoints were added for this front end (`src/atlas.js`): `GET /api/sessions/:id/live-map` (the map during the conversation, with candidate threat models flagged as inferences) and `GET /api/sessions/:id/what-if?flip=templateId:stepId` (the results re-ranked with a crux flipped; nothing saved).

### How the conversation is driven

The server owns the conversation. `src/elicitation.js` is a state machine. The client posts `{ text }`, `{ choice }` or `{ statuses }` to `/reply` and re-renders the session it gets back. To change what is asked, change `src/elicitation.js`. To change how a turn looks, change `questionHtml` in `public/js/dock.js`. After each reply the client fetches `/live-map`, so the map grows as the funder answers. The demo persona (`playDemo` in `main.js`) types the scripted answers through the same endpoint.

### Results payload (what `GET …/results` returns, built in `src/results.js`)

- `comparison`, `map` (beliefs, threat models and steps; the client builds the option places itself from `shortlist` and `gate_failed_close`), `shortlist` and `gate_failed_close`.
- Each item in those two lists has `opportunity`, `gate.checks[]`, `fit.score`, `fit.paths[]`, `reliability[]` and its research results.
- Also `fallback_used`, `gaps`, `portfolio` and `templates`.

## What the interface must keep (these are the product, not decoration)

Change how these look freely; do not remove, merge or blur them.

1. **A status on every claim.** Badges: "verified" (platform records only), "claimed by applicant" (anything the applicant wrote), and the tool-research verdicts ("supported by tool research", "partly supported", "contradicted", "not found", "could not check"). Tool research is never labelled "verified". Every claim keeps its source link.
2. **Gate and fit are shown separately.** The quality gate is a pass or fail with its individual checks and reasons; fit is a score with its paths. Never combine them into one number or one bar. The gate comes first.
3. **The fallback is flagged.** When nothing that fits passes the gate, the closest fits are shown with the warning "possibly low quality, but the only close match". Keep that wording's meaning and keep it prominent.
4. **The funder's words are verbatim.** The "Your words" panel, the summary and the belief nodes on the map quote the funder exactly. Do not truncate with different words, paraphrase or tidy them. Anything the tool inferred is labelled "Tool inference" and kept visually separate.
5. **First read before results.** The results view is unreachable until the first read is recorded (the server returns 409), and it is locked once given. Do not add a way round it or a way to edit it.
6. **Pushback shows its source.** A crux card shows the standard view, who argues it (with a link) and the crux question.
7. **Suggested people are suggestions.** In gaps: professional public information only, each with a source, labelled as a suggestion to check, never contact details.
8. **Private data stays visibly local.** Private uploads carry the "your data · local" badge, and the data view presents `/api/v1/*` as integration points other grantmaking software can call.
9. **Portfolio and gap plans are starting points**, worded as such, not recommendations to fund.

Also: British English in all user-facing text; no credentials in the repo; nothing fetched from outside without the rules in `docs/data-access.md`.

## Safety of rendering

All applicant and funder text is untrusted. Everything interpolated into HTML goes through `esc()`, and every link through `link()`/`safeUrl()` (http and https only, `rel="noopener noreferrer"`). Keep that if the rendering approach changes; if a framework is introduced, do not use raw-HTML escape hatches for this text.

## Known rough edges in the UI (fair game)

- The map is SVG with manual text wrapping (`wrapText` measures with the loaded fonts). Option titles are clamped to two lines on the map; the funder's words never are.
- Long sessions make a tall words band; the camera follows the newest answer, and the minimap appears once you zoom in.
- "Run research" takes about two minutes with Claude on and about $1.80; the sheet shows a deliberate waiting state and the option pulses on the map.
- `scripts/ui-check.js` is the front-end test; there are no unit tests for `public/`.

## Constraints on how to change it

- The stack is deliberately plain (no framework, no build step) so a fresh clone runs with `npm start` and the Modal image needs nothing extra. Adding a build step or a framework is Alex's call: if it seems worth it, pick the default of staying plain, carry on, and list the question under "Waiting on Alex" in `docs/STATUS.md`.
- The JSON API is also used by `test/flow.test.js`, the persona and the documented `/api/v1/*` endpoints (`docs/integration.md`). Prefer changing the client to changing response shapes; if a shape must change, run `npm test` and update `docs/integration.md`.
- Check any change at desktop and phone widths and in both themes, with the demo persona run from start to finish and no console errors.
- The hosted app sits behind HTTP Basic auth, so all asset and API URLs must stay same-origin and relative.

## Other docs

`README.md` (overview and environment variables), `docs/ranking.md` (gate and fit, every config value), `docs/research-agents.md` (statuses and what each agent does), `docs/evaluation.md`, `docs/integration.md`, `docs/deploy.md`, `docs/data-access.md`, `docs/elicitation-research.md`.
