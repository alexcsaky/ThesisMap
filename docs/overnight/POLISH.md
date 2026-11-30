# C1 Atlas: polish ("show, not tell")

Branch `claude/polish-c1-atlas`, from `claude/overnight-c1-atlas` at `f161b8f`. 30 November 2026.

Alex's brief: the version is wordy; show, not tell; less text; where text stays, it should say what to do or what you are looking at. Deslop with the taste skill. It must work end to end for a person testing by hand.

## Interface words per screen

Measured by `scripts/word-count.js` (new): every rendered word on the screen at 1440×900, light, for the demo funder, leaving out the funder's own words and applicant text (titles, descriptions, claims). Hidden, collapsed and screen-reader-only text is not counted. Raw numbers and the words themselves: `data/eval/word-count.json`, `data/eval/word-sample-before.json`, `data/eval/word-sample-after.json`.

| Screen | Before | After | Share |
|---|---:|---:|---:|
| 01 start | 260 | 52 | 20% |
| 02 first answer | 193 | 62 | 32% |
| 03 threat models | 323 | 83 | 26% |
| 04 crux | 342 | 223 | 65% |
| 05 pushback | 300 | 197 | 66% |
| 06 summary | 300 | 162 | 54% |
| 07 first read | 293 | 145 | 49% |
| 08 results map | 505 | 239 | 47% |
| 09 option sheet | 991 | 335 | 34% |
| 11 shortlist | 689 | 294 | 43% |
| 12 money | 1003 | 354 | 35% |
| 12b evidence | 730 | 265 | 36% |
| 13 gaps | 656 | 293 | 45% |
| 13b decisions | 566 | 256 | 45% |
| 14 step (crux) | 739 | 343 | 46% |
| 15 log | 735 | 581 | 79% |
| 16 data | 798 | 332 | 42% |
| 17 evaluate | 815 | 306 | 38% |

**Where it is not halved, and why.** The log's count grows with the number of stored sessions, one row each (the after figure was taken with 352 sessions left by test runs in `data/local/sessions/`; with the overnight build's handful it was 332, 45%): its own words are a handful of labels. The crux, pushback and summary screens are now mostly the product's content rather than interface: the names of the steps on the map, the standard view and its source, the crux question, the known departure and who argues it, and the summary's question from the engine. The brief keeps all of these (the pushback's source, the standard view). What was interface on those screens is gone: the question counter, "any question can be skipped", the "Enter to send" line, the fork card's headers and hint, the "One known position…" lead-in, the server's "On the step … this step is usually argued as follows" sentence (the map shows which step; the sentence stays for screen readers).

Before and after screenshots of the most changed screens: `docs/overnight/polish-shots/` (`before-*.png` from the overnight build, `after-*.png` from this one): start, threat models, pushback, first read, results map, option sheet, money.

## What changed

**The map explains itself by its shape.**
- The title block on the first screen is gone. Empty bands show the shape of what will land there (a dashed quote card, two dashed threat-model cards, a dotted line of stations); the options band is a hatched, locked block with the count of open asks.
- Band subtitles are gone; each band head is a number, a name and a count chip (13 statements; ≠ 2 departures in red; 15 shortlisted), with the long form on hover.
- Labels are sentence case, one or two words: "Aim", "Story", "On the steps"; "✓ Fits", "Partly", "✕ No fit", "Tool inference · 80%"; "≠ You differ", "≠ Partly", "Now"; "▨ GAP".
- Route headers: the step's name, then "9 options ✓ 9 ▨ 1" (count, how many pass, gaps), the sentence on hover.
- Option cards: the gate mark, title, fit bar and number, evidence meter, then one line with the ask and any flags. "Passes gate" words are gone: the gate is the first mark on the card. A pass that rests on an exception is a hollow, dashed ochre tick with "record waived"; one that rests on tool research alone is a hollow blue tick with "tool research"; a pass on a verified record is a filled green disc. The full reason is on hover (and in the sheet).
- "+ 6 more", "Gap · ✓ 0 … Plan →", "First read" with the lock, "⚠ Fallback" with one sentence that keeps its meaning ("Nothing that fits passed the quality gate. Below: possibly low quality, but the only close matches.").
- The key is closed by default and is one mark and one or two words per row.

**The question dock.**
- No progress caption, no "any question can be skipped", no "Enter to send" line (it is the Send button's tooltip). The question is now the answer box's visible label. A question's example becomes the box's placeholder instead of a line above it.
- Crux: "Standard view" (text, "More", "— source") beside "You" (the crux question). Pushback: "Pushback", the question, then "Another view" quoting the known departure, "If so:" and "— source".
- Threat models: "Do these fit your view?" (the engine's full sentence is the tooltip), each model with its match, the funder's phrases it rests on, "Why" folded, and ✓ Fits / Partly / ✕ No; "Continue" and "None fit".
- First read: the lock, "Your first read", the question, and a "Seal" button whose tooltip says it cannot be edited afterwards.

**Sheets and rail panels** (option, shortlist, money, evidence, gaps, decisions, step, gap, word, first read, log, data, evaluate): intro paragraphs and notes gone; the shortlist's sentence is a funnel (311 open › 148 fit › 117 pass › 15 shown); gate checks are marked chips (✓, ~ waived, R tool research, –) with the reasons under "Reasons" and on hover; fit is one row per path with its number; claims keep their status badge and source with "Why" folded; buttons say the action (Fund, Maybe, Pass; Flip and preview); research waits as one line with a four-part progress bar and a seconds counter; money, gaps and the portfolio carry a "Starting point" badge; suggested people keep "suggestion"; uploads keep "your data · local"; the data view lists the `/api/v1/*` endpoints under "API for other grantmaking software".

**Pan and zoom.**
- Drag pans from anywhere, nodes included (a click without a drag still opens the node).
- A mouse wheel zooms about the pointer; a trackpad's two-finger scroll pans and its pinch zooms; Shift + wheel pans sideways; + − 0 and arrow keys as before; double-click the background to fit.
- The map cannot be pushed off the screen: at least a strip of it always stays in view. "Fit" was checked after dragging and wheeling far away at 1280×720 and 1366×768, light and dark.

**Removed narration.** The reveal toast, the "Demo stopped" toast, the long decision toast (now "Fund $40k · saved to the log"), lens tooltips shortened, the keyboard card is six rows.

## Kept, because it is the product

Every item in "What the interface must keep" is still on screen, shortened to a mark and a word or two: the funder's words verbatim (never clamped); a status badge and a source on every claim, with the exact verdict words; gate before fit on the card and in the sheet (ui-check asserts the order); passes on an exception or on tool research visibly different, reason one hover away; the fallback warning; "Tool inference"; the pushback's source; the first read's lock; "suggestion"; "your data · local"; "Starting point" on portfolio and gap plans.

## Taste skill

Loaded by hand (the Skill tool did not list it): `github.com/Leonxlnx/taste-skill`, commit `952435f`, cloned outside the repository; `install.sh` not run. Read: SKILL.md, gate, copy, copy-tells, copy-voice, system, cards, icons, motion, perf.

**Applied**
- Copy: sentence case everywhere on the map and in the dock instead of tracked capitals (copy rule against all-caps labels); buttons are a verb or the thing they open (Fund, Maybe, Pass, Seal, Continue, Plan →, Flip and preview); no process talk ("this section", "below you'll find"); no slop or virtue words (checked against its list); no mood paragraphs; facts where adjectives were.
- One system: the existing type scale, 4-point spacing, two radii and one hairline kept; new marks reuse the status colours (pass, fail, unknown, research) rather than adding any.
- Fields have visible labels: the question now labels the answer box (`field-label`).
- Focus: visible ring kept everywhere; the sealed ground and first read get the ring too (`focus-visible`).
- Tap size: the dock's Transcript link is 44 px tall on a phone (`tap-size`).
- Contrast: the phone's "open asks" line moved from ink-3 to ink-2 (`contrast`); the grey hint paragraph that failed `text-contrast` is gone.
- Icons: one inline line set, `aria-hidden` on decoration, names on icon-only buttons.
- Motion: no new motion; existing motion is transform and opacity with reduced-motion handling.
- No placeholder or sample labels; no captions under visuals.

**Judged not to apply**
- Hero sections, one section per screen, section height and air, hero fill, "one heading" per section, CTA per section, empty area: this is a single-screen app with a pannable map, not a stack of page sections; the map is meant to have open ground.
- Photographs, shader scenes, WebGL grounds, dealt palettes and fonts, hero entrance moments, nav and footer rules, share meta: website furniture.
- Typeface ban (Inter) and weights 400/500 only: the fonts are vendored and offline-safe for the demo, and swapping the type system on demo day risks every layout measurement on the canvas (text is measured for SVG layout). Listed under "Waiting on Alex".
- Website word budget: the app is task-dense; the word count above is the measure used instead.
- Equal content edges across the page: the canvas is full bleed by design; panels and dock have equal inner edges.

**Its checker** (`scripts/consistency.mjs --quick --widths 1440,390 --page software`, against the first screen):

| | 1440×900 | 390×844 |
|---|---|---|
| Before (overnight build) | 40 FAIL, 14 WARN | 10 FAIL, 5 WARN (+2 FAIL at 320) |
| After | 32 FAIL, 8 WARN | 6 FAIL, 3 WARN |

What is left is the website-only set above (hero-screen, section-height, one-section, one-heading, container-edges on a full-bleed canvas, cta, empty-area, no-visual on the closed rail panel), plus `hidden-content` for the progress stations' names, which show only for the current station (every station now has its name on hover) and `focus-visible` on the sealed ground, which it still reports after the focus style was added (not chased further). Fixed between runs: field-label, text-contrast, tap-size, the intro's copy-headline and copy-buttons, flush, body-size.

## Hand tests

Played through the real UI by `scripts/hand-test.js` (new; about 45 s, and now the last step of `npm run ui-check`), as three funders typing their own words: one squarely inside loss of control, one who skips most questions, one who departs at every crux and rejects a threat model. Each: finish the conversation, seal the first read, open the results, open three options, record a fund (with an amount), a maybe and a pass, export the log (checked for decisions and the locked first read), start a new session, then resume the old one from the log and by address. Funder 1 also: keyboard only for a step (Tab order, Enter sends, Escape closes, focus never lost to the page after a re-render), reload mid-conversation and on results, every control in the top bar, rail, dock, zoom and sheets, and Fit after panning far away.

| Step | Loss of control | Skipper | Dissenter |
|---|---|---|---|
| Conversation, threat models, cruxes, pushback with a source | pass | pass | pass (one model rejected, four pushbacks) |
| Seal the first read, results | pass | pass | pass |
| Three options: fund, maybe, pass | pass | pass | pass |
| Export the log, new session, resume (log and address) | pass | pass | pass |
| Keyboard, reloads, every control, Fit | pass | | |

Found and fixed on the way:
- **A skipper reached an empty results page.** "Continue" with no threat model marked quietly fell back to an empty chain of their own, and ranking had nothing to match. Continue now asks for a mark (the cards are outlined, a one-line toast says "Mark at least one, or press None fit"); and a results page with nothing at all says "No open ask matches these answers" with "Start again".
- **New was undone by a reload**: the address kept `?session=<old>`, which wins over local storage. The address now always names the session on screen.
- **Typed text vanished when pressing Skip / Nothing to add.** Skip chips now hide while there is an answer in the box, so Send is the one action; an unsent answer survives a reload; the open option sheet reopens after a reload.
- **Fit** fits a tall map to its width (readable); pressing it again now shows the whole map. Dragging from a node pans (a click still opens it); the map always keeps a place on screen.
- A bad `?session=` id starts a new session with a one-line notice instead of silently.

Still open (engine or library, not changed here): the story question and the grant-size question have no Skip chip (`src/elicitation.js`); 16 of 48 known departures in `data/library/templates/*.json` have no source, so a pushback quoting one shows "— threat-model library" without a link (none of the three funders hit one; listed for Alex).

**Hosted conditions** (`scripts/hosted-check.js`, new): a server with `THESISMAP_PASSWORD` (Basic auth), an empty `THESISMAP_STATE_DIR`, every file under `data/` at mtime 0 (restored afterwards); a first visit with no sessions; the persona to results; one typed funder; then each API call made to fail in turn. Passes with Claude off and on (persona results in 73 s with Claude on). It found that the page died when `/api/library` failed and showed an empty canvas when `/results` failed; both now degrade with a one-line message and the map of the argument still drawn. The engine bug the coordinating session reported (mtime 0 meant opportunities were never loaded, so `/api/status` answered 500) is fixed in `src/server.js`, with `test/hosted.test.js`.

**Sizes and themes**: 1280×720, 1366×768, 1440×900 and 390×844, light and dark: no sideways scroll, the dock never covers the zoom controls, Fit recovers after panning away (`docs/overnight/shots/` for 1440 and 390; the other two were checked by script).

## Claude on

Run once with `THESISMAP_ANTHROPIC_API_KEY` set and `THESISMAP_SPEND_CAP_USD=5`, separate state directory, a typed funder (not the persona), through the UI at 1440×900:
- The conversation reached results in 40 s of Claude time; the slowest step was matching threat models (6 s). The threat-model card showed Claude's matches with the funder's exact phrases and a folded "Why". No console errors.
- One "Run research" on the top option: the waiting state showed "Researching · a few minutes · keep working", a four-part progress bar and a seconds counter; it finished after about 4½ minutes (the overnight copy said "up to 2 min"; changed). The claims came back with verdict badges ("partly supported", "not found", "could not check") beside "claimed by applicant", each with its source and a folded "Why". The toast says "Research done".
- Estimated spend: about $1.2 for research (228,521 input and 11,055 output tokens at the app's list prices) plus well under $0.5 for the conversation; the hosted-conditions run with Claude on was capped at $1.50. Session total: at most about $3.

## What is left

- The engine's question texts are long in places (the summary's question, the first-read question); they come from `src/elicitation.js` and were left as they are (engine changes additive only).
- Option titles on the map are clamped to two lines (the sheet shows them whole).
- The canvas still uses Inter at 600/650/700 weights (see the taste skill notes).
