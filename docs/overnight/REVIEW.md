# Version C2: The Brief

## What it is

ThesisMap hands the funder a document instead of a dashboard: a typeset, dated briefing called *Your giving thesis*, assembled from their own words and the real public data. It reads top to bottom: a title page with the funder's opening words as its epigraph, a two-minute summary, then nine numbered sections and a decision log. A living margin carries what paper cannot (evidence for each numbered note, tool research and decisions), and the same document saves as a PDF fit to forward to a board.

## How to run it

```
git checkout claude/overnight-c2-brief
npm install
npm start            # http://localhost:3000 (no key needed)
```

Click **Demo persona** in the masthead. A fictional funder answers the interview through the real API (about a minute), and the brief opens when the note is sealed. To check everything at once: `node scripts/ui-check.js` (about 100 seconds; screenshots in `docs/overnight/shots/`, a PDF in `docs/overnight/brief.pdf`).

Before the demo, consider clearing earlier runs from the shelf: they live in `data/local/sessions/` (git-ignored). The shelf already folds earlier demo-persona runs away under the latest one.

## Two-minute demo script

Timings were checked by a rehearsal at 1440×900 with no Claude key. The rehearsal found the persona took about 75 seconds; it was then quickened to about 56 seconds (first crux at about 15 s). For a strict two minutes, play it once before the meeting and open that interview from the **Shelf**; otherwise press **Demo persona** live and talk over it.

1. **The interview (20 s, or about a minute live).** Each answer becomes a pull-quote in the opening pages, not a chat bubble, and the tool's inferences are kept apart in the right-hand column. At the crux (about 15 s into a live run), the standard argument is set as an aside: who argues it, with the link, and the question. When the persona departs from it, the tool sets out a known challenge to the standard view, with its source, and asks for the funder's reasoning and what would change their mind.
2. **The sealed note (10 s).** Before anything is ranked, the funder writes what they would fund today. The brief opens as soon as it is sealed, so show the sealed, timestamped, locked note in section 5 of the brief.
3. **Moment one: the title page (15 s).** *Your giving thesis*, the funder's own words as the epigraph, the date, and what it is drawn from (311 open asks, with fetch date). Under the metadata, **The finding** gives the strongest fit that passes the gate and one allocation in a line. Scroll to **In two minutes**: a funnel from 311 asks to 148 close matches to 117 that pass the gate to the 15 profiled, then five short points, including where the sealed note and the tool agree.
4. **The map (15 s).** Section 4. Each step lists the numbers of the options that address it. Select the dashed step the funder disputes (*Model games training to protect its goals*): one path lights up from their words to option 12; scroll down to see option 12 and the profile listed beneath the map. (Option 12 is the only option the rules put on that step; its title is in Spanish.)
5. **Moment two: a profile (45 s).** In **In two minutes**, click *Surrogate base model for Mechanistic Interpretability* (6.3). It has a verified platform record ("Manifund records $50k transferred to this project") beside the applicant's own claims and tool-research verdicts, so all three kinds of status are on one screen. The at-a-glance line gives the gate first, then fit. Below it, the gate check by check (a signal that rests on tool research says "not verified"), then fit with the applicant's own sentence the match rests on and a cross-reference to the step in section 2. Then the claims, each with a status mark and a numbered note. Click the note on a **partly supported** claim: the evidence opens in the margin, leading with the verdict and what was checked ("a public record matches the work cited, but it does not clearly name the applicant"), with its sources. Then click the note on the verified Manifund record, and on a "claimed by applicant" excerpt: the three kinds, one after another. In the margin, type **40k** and a reason, then click **Fund**: the decision appears in the margin, in the rail's "decisions so far", on the allocation figure in section 7, on the title page ("Revised …") and in the appendix. Show one or two of these; visiting all five takes about a minute.
6. **Moment three: Save as PDF (20 s).** Click **Save as PDF**, and in Chrome's print dialog turn off **Headers and footers** (the brief has its own). The PDF has a title page with the finding, contents, running heads, page numbers and every profile in full, each with its notes (49 A4 pages for the persona). The file name defaults to *Your giving thesis – [date]*, with the funder's name added for the demo persona.
7. **If there is time.** Section 7: the stress test, with one computed sentence on which grants hold if a view is wrong. Section 8: kinds of work the funder's threat models call for with little open supply, with people offered only as suggestions to check. **Data & connections**: the `/api/v1/*` integration points (with a live call to the match endpoint) and the "your data · local" uploads.

## Hand-over files

- `docs/overnight/shots/`: 102 screenshots of every screen in demo order (01 interview to 21 Evaluation), each at desktop 1440×900 and phone 390×844, light and dark; `shots/pdf/` holds all 49 pages of the PDF as images.
- `docs/overnight/brief.pdf`: the demo persona's brief saved as PDF (49 A4 pages).
- `docs/overnight/walkthrough.webm`: the demo persona run at 1440×900, 92 seconds, 12 MB.
- `docs/overnight/LOG.md`: every improvement cycle, with what was checked.

## What changed in the engine (additive only)

- `GET /api/sessions`: each row keeps its fields and gains `opening` (the funder's goal statement, verbatim), `first_read_at`, `templates` and `updated_at` (`src/shelf.js`, tested in `test/shelf.test.js`).
- The static server serves `.woff2`, `.png`, `.txt` and `.md` with the right types.
- Responses are gzipped when the client asks for it (`src/compress.js`, tested in `test/compress.test.js`): the results payload drops from about 450 KB to 75 KB, which matters on poor wifi. Bodies and shapes are unchanged; clients that do not send `Accept-Encoding: gzip` get exactly what they got before.
- A malformed request path (for example `//` with a Host that has a port) used to throw outside the request handler and stop the server; the URL is now parsed with a fixed base inside a guard (`src/server.js`, tested in `test/server-robust.test.js`, which fails on the old code); an undecodable file path now gets 400 rather than 500, and an undecodable page address gets the app, whose router says it is not found.
- Vendored fonts are sent with `cache-control: private, max-age=604800` (everything else stays `no-store`), so a second visit does not download about 400 KB of fonts again (tested in `test/server-robust.test.js`).
- Nothing else in `src/`, `config/` or `data/` changed. `npm test`: 34 tests pass.

## Front end

No build step and no framework. ES modules in `public/js/`: `app` (router), `state`, `util`, `interview`, `brief`, `profile`, `map`, `allocation`, `gaps`, `shelf`, `data`, `evaluation`. Stylesheets in `public/css/` (base, interview, brief, companion, print, fonts). Fonts are vendored in `public/vendor/` (Source Serif 4, IBM Plex Sans, IBM Plex Mono; all OFL). Every interpolation into HTML, numbers included, goes through `esc()`, and every link through `safeUrl()`.

## How it was checked

`node scripts/ui-check.js` (about 100 seconds, no key, its own server on a fresh state directory, so screenshots show only what that run made; `UI_CHECK_KEEP_STATE=1` uses `data/local/` instead) runs on every commit and fails on any of these:
- a console error, a failed request or an HTTP error;
- sideways scrolling at 390 px, or at 1024×768, 1280×720 and 1366×768 (laptop, projector, tablet);
- text squeezed into a narrow column in print;
- focus not landing where it should (after a decision, and when Escape closes the evidence);
- the demo persona posting into the reader's own interview after Back; a failed request during the demo locking the reader's interview; a quick-answer click dropping text in the box; a skip shown as a quotation, or typed words that look like one not quoted; a finished interview not saying so; an unreadable amount being recorded; an unknown path not saying so;
- a contents link or Back rebuilding the brief;
- an axe-core accessibility violation (WCAG 2.1 A and AA) on the interview, threat-model step, brief, shelf, Data or Evaluation, in every size and theme;
- **hostile data**: every untrusted string in the results, session and persona replaced by an injection payload and every URL by `javascript:`; numbers too (in the results, status, config, library, shelf list and evaluation data). The brief, shelf, Data and Evaluation are opened, and the check fails if anything is rendered as markup.

It plays the persona from the first question to the exported decision log; covers every interview stage, the brief, the shelf, the Data page (including a live call to `POST /api/v1/match`) and Evaluation; and takes screenshots at 1440×900 and 390×844 in light and dark. It also saves a PDF of the brief and renders every page to an image.

Independent subagents reviewed the screenshots five times, ran an accessibility audit (axe-core with no violations on any view, keyboard and focus), audited the code for injection, did two rounds of exploratory testing (the second found a request that crashed the server, now fixed), rehearsed the demo script against the screen (its timings and corrections are in the script above), and reviewed the night's code changes for correctness (five defects found, all fixed). Their findings are acted on in `docs/overnight/LOG.md`.

## Known issues

- **The ranking is the engine's.** On the current data the persona's shortlist includes some options that are only loosely related (for example, safety benchmarks for particular languages or for clinical use), matched by keyword rules. The brief now says how each match was made ("keyword rules over the listing, not a reading of it") and quotes the sentence it rests on, but it does not change the ranking.
- **The contents page has no page numbers in the PDF.** Chrome does not support `target-counter()`.
- **Suggested people in the gaps come from a loose literature search** (OpenAlex); some papers are only loosely related. The brief says so beside each person ("a paper the literature search returned (check its relevance)").
- **The map is dense** with 12 options and 11 steps. Step-to-option curves are drawn only when a node is traced; each step lists its option numbers instead. On phones and in print the map is set as an outline.
- **"Run research" without Claude takes two to three minutes**, because the public APIs are rate-limited. With Claude it costs about $1.80 per option. The waiting state shows elapsed time and what is being checked.
- **No page numbers or running heads in browsers other than Chromium.** Page-margin boxes are a Chromium feature, and Firefox prints without them.
- **The pushback's "known challenge" comes from the library and is not matched to the direction of the funder's departure.** In the persona run, the funder departs from the scheming argument by saying it can happen *earlier*, and the library offers the counting-argument critique, which says it is *less* likely. The interface now labels it "a known challenge to the standard view" and "if that challenge is right", not "your position". Choosing a departure that matches the funder's direction is an engine change (`src/elicitation.js`).
- **Some known challenges have no source.** In the persona run, the second departure's challenge comes from the library without a "who argues it" link; the interface says "no source is recorded for this challenge" rather than inventing one.
- **Applicant excerpts are quoted exactly as written**, including raw formatting (a pasted link line, `---` separators, an unclosed `<`). Tidying them would change the applicant's words, so only links are shortened.
- **Some gap plans read a little stiffly**, because the step name is dropped into a library template ("models that exhibit “Model becomes situationally aware”"; the brief now shows the step as its title rather than lower-cased). Better wording means editing `data/library/gap-plans.json`, shared with the other versions.
- **Two tabs can answer one interview at once.** If the same interview is open in two tabs and both answer (for example, the demo resumed in a second tab while the first still plays), the server accepts both replies, and the session can end up with answers filed against the wrong questions. Guarding this needs the reply endpoint to check which question an answer is for (`src/server.js`, `src/elicitation.js`), an engine change left for Alex.
- **Keyword matching can miss a negation.** "I am *less* worried about a sudden intelligence explosion" is still matched to the automated AI R&D model; the funder rejects it at the confirmation step, and the brief strikes the inference through.
- **Private uploads are parsed by the engine without validation** (`src/private.js`): the Data page now refuses malformed files before sending them, but a client calling the endpoint directly can still upload a null row (which makes `/results` fail) or amounts like "$1m", which the engine reads as $1. Amounts in other currencies are read as dollars. A server-side check would be a behaviour change to the engine, so it was left for Alex.
- **Every "New brief", and every visit to `/` with no stored session, creates a session on the server**, including abandoned ones; the shelf hides those with no answers. Creating the session on the first answer instead would change the interview flow, so it was left.

## Waiting on Alex

See "Waiting on Alex" in `docs/STATUS.md`. The decisions specific to this version are:

1. **Print edition length.** The default prints every profile in full, compact, flowing one after another: 49 A4 pages for the persona. If a board wants something shorter, the alternative is full profiles for the top five and a one-line table for the rest (about 35 pages); the table is already built and hidden in print.
2. **Engine-side upload validation** (see Known issues): reject non-object rows and read amounts with k/m suffixes in `src/private.js`.
3. **Demo runs on the shelf.** The default folds earlier demo-persona runs under the latest. A "clear demo runs" control would need a new DELETE endpoint; it was not added.
4. **Engine wording that calls tool research "verified".** The gate's track-record reason in `src/ranking.js` says "N verified signals" even when the signals are claims supported by tool research. This version sets the check out from its evidence instead ("2 claims supported by tool research (not verified)"), but the engine sentence should change for every front end.
5. **"41th percentile".** `src/research/review.js` stores the budget sentence with a fixed "th" and the raw intervention id; this version rebuilds it from the fields.
6. **A live URL for this version.** A message relayed from the coordinating session asked this branch to take a deploy commit so pushes deploy C2 to its own Modal app. It was not done from here (it changes what a push deploys, and the brief does not cover deploying); the two commands are under (g) in `docs/STATUS.md`.
