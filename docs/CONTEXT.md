# Context for a new agent (written 30 Nov 2026, for UI, UX and front-end work)

> **On branch `claude/overnight-c2-brief` (Version C2, "The Brief")** the front end described under "The front end as it stands" has been replaced. `public/app.js` and `public/styles.css` are gone; the interface is now ES modules in `public/js/` (`app` router, `interview`, `brief`, `profile`, `map`, `allocation`, `gaps`, `shelf`, `data`, `evaluation`, `state`, `util`) and stylesheets in `public/css/`, with vendored fonts in `public/vendor/`. Views are paths (`/interview/:id`, `/brief/:id`, `/shelf`, `/data`, `/evaluation`) rather than toggled sections. The nine things under "What the interface must keep" all still hold. See `docs/overnight/REVIEW.md` and `docs/overnight/DESIGN.md`; check changes with `node scripts/ui-check.js` (its own server on a fresh state directory; it fails on console errors, sideways scrolling, axe violations, hostile data rendered as markup and the regressions listed in `docs/overnight/REVIEW.md`). Two rendering rules added on that branch: every interpolation into HTML goes through `esc()`, numbers included; and a button answer or a skip is read from the session (a statement with `ref.choice`, or the engine's fixed skip lines), never guessed from the text, so typed words are always quoted verbatim.

Read `AGENTS.md` first: it is the brief and the rules. This file is the hand-over for someone changing the interface. `docs/STATUS.md` has the current facts, spend and the decisions waiting on Alex; update and commit it at the end of every session.

## What the product is, in one paragraph

ThesisMap is a decision tool for AI safety grantmakers. A short conversation draws out what the funder wants to change, how they think AI goes wrong and what they give per grant. The tool matches that to a library of threat models, pushes back where the funder departs from the standard argument, asks what they would fund today (locked before any recommendation), and then shows a map from their own words to open funding options, ranked by a quality gate first and fit second. The demo audience works on automated grantmaking, so the end-to-end flow matters more than polish on any one stage.

## Where things are

- Branch: `main` is the trunk (created 30 Nov 2026 from the earlier working branches, which are fully merged into it).
- Hosted demo: https://alexcsaky--thesismap-web.modal.run, password-protected (HTTP Basic, any user name). **Every push to `main` redeploys it** through `.github/workflows/deploy.yml`, restarting the one container. Do not push half-finished UI to `main` close to a demo; work on a branch.
- Run locally: `npm install`, `npm start`, open http://localhost:3000. No key is needed; without `THESISMAP_ANTHROPIC_API_KEY` every step uses the deterministic paths. `npm test` runs 29 tests in a few seconds (none of them touch `public/`).

## The front end as it stands

Three files, no framework, no build step, no dependencies. The server (`src/server.js`) serves `public/` as static files and sends `cache-control: no-store`, so a browser refresh always shows the latest edit.

| File | Size | What it holds |
|---|---|---|
| `public/index.html` | 92 lines | The shell: header with five buttons, status bar, and five `<section class="view">` containers. Only the chat and results views have markup; the other three are filled by JS. |
| `public/app.js` | 575 lines | Everything else. One ES module, a single `state` object, HTML built as template strings and assigned with `innerHTML`, events wired after each render. |
| `public/styles.css` | 181 lines | One stylesheet. Colour and type tokens on `:root`, with a dark theme under `prefers-color-scheme`. Breakpoints at 1000px and 600px. |

`public/sample-applications.csv` and `sample-talent.csv` are made-up example uploads linked from the data view.

### Views (`show(view)` toggles `.hidden` on `#view-*`)

| View | Opened by | Rendered by | API |
|---|---|---|---|
| `chat` | page load, "New session" | `renderChat`, `renderTurn`, `renderWords`, `summaryHtml` | `POST /api/sessions`, `POST /api/sessions/:id/reply` |
| `results` | "See results" at the end of the chat | `renderResults` → `renderCompare`, `renderMap`, `renderList`/`optHtml`, `researchHtml`, `renderGaps`, `renderPortfolio` | `GET /api/sessions/:id/results`, `POST …/decision`, `POST /api/research/:id`, `POST …/rfp`, `GET /api/reliability/:id` |
| `data` | "Your data & connections" | `openData` | `POST`/`DELETE /api/private/applications`, `/api/private/talent` |
| `log` | "Decision log" | `openLog`, `resume` | `GET /api/sessions`, `GET /api/log/export` |
| `eval` | "Evaluation" | `openEval` | `GET /api/eval`, `GET /api/eval/blind-set`, `POST /api/eval/ratings` |

The status bar (`renderStatus`, `GET /api/status`) shows data freshness, whether Claude is on, whether the Reliability API is connected, and the size of the private stack.

### How the conversation is driven

The server owns the conversation. `src/elicitation.js` is a state machine; the client posts `{ text }`, `{ choice }` or `{ statuses }` to `/reply` and re-renders the whole session it gets back. Each turn in `session.turns` has `role` (`tool` or `funder`), `text`, and optionally `card` (`crux`, `template_confirm`, `summary`), `chips` (quick-reply buttons), `hint`, `followup` and `departure`. To change what is asked or in what order, change `src/elicitation.js` (rules A1 to A15 in `docs/elicitation-research.md`), not the client. To change how a turn looks, change `renderTurn`.

"Demo persona" (`playDemo`) types a fictional funder's scripted answers through the same `/reply` endpoint, using `GET /api/sessions/:id/persona-next`; the pacing constants are in `playDemo`.

### Results payload (what `GET …/results` returns, built in `src/results.js`)

`comparison` (first read against the tool), `map` (nodes and edges in four columns: beliefs, threat models, steps, options), `shortlist` and `gate_failed_close` (each item has `opportunity`, `gate.checks[]`, `fit.score`, `fit.paths[]`, `reliability[]`, research results), `fallback_used`, `gaps`, `portfolio`. The map is hand-drawn SVG (`renderMap`: stacked nodes, cubic edges); selecting a node filters the shortlist (`selectNode`, `connected`, `clearFilter`).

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

- `app.js` is one long file with inline `style=""` attributes in places and whole-view re-renders, so the chat loses scroll position and focus on each reply unless handled.
- The results view is long: comparison, map, shortlist, failed list, portfolio and gaps on one scrolling page. The shortlist column scrolls independently on wide screens.
- Option cards are dense (gate checks, fit paths, claims, research, decision controls); research detail sits inside `<details>`.
- The map can get tall with many options; it has keyboard support (Enter or Space on a node) but no zoom or pan.
- The data, log and evaluation views are plain tables and forms.
- "Run research" on an option takes about two minutes with Claude on and costs about $1.80; there is only a simple waiting state.
- There are no front-end tests. The flow was checked by hand in a browser at desktop and phone widths, in light and dark themes.

## Constraints on how to change it

- The stack is deliberately plain (no framework, no build step) so a fresh clone runs with `npm start` and the Modal image needs nothing extra. Adding a build step or a framework is Alex's call: if it seems worth it, pick the default of staying plain, carry on, and list the question under "Waiting on Alex" in `docs/STATUS.md`.
- The JSON API is also used by `test/flow.test.js`, the persona and the documented `/api/v1/*` endpoints (`docs/integration.md`). Prefer changing the client to changing response shapes; if a shape must change, run `npm test` and update `docs/integration.md`.
- Check any change at desktop and phone widths and in both themes, with the demo persona run from start to finish and no console errors.
- The hosted app sits behind HTTP Basic auth, so all asset and API URLs must stay same-origin and relative.

## Other docs

`README.md` (overview and environment variables), `docs/ranking.md` (gate and fit, every config value), `docs/research-agents.md` (statuses and what each agent does), `docs/evaluation.md`, `docs/integration.md`, `docs/deploy.md`, `docs/data-access.md`, `docs/elicitation-research.md`.
