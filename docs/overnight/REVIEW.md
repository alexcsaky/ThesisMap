# Version B: Committee — review

## What this version is

ThesisMap presented as the paperwork of a serious investment committee: the conversation draws up a **mandate** in the funder's own words, a **challenge** records where they depart from the consensus view, their first read is **sealed** before any recommendation, and then a **pipeline** under diligence, a **committee paper** per opportunity, an **allocation** stress-tested against every belief, **unfilled mandates**, **minutes** and a printable **board pack**. Authority comes from restraint: serif headings and quotations, tabular figures, hairline rules, numbered sections and footnotes, a print stylesheet built for A4. The engine is the shared one; two small additive fields were added (below).

## How to run it

```
git checkout claude/overnight-b-committee
npm install
npm start            # http://localhost:3000
npm run ui-check     # end-to-end check: demo funder, every screen, 4 contexts, about 20 s
```

No key is needed. Press **Play demo** in the left rail to watch the fictional funder go through the real API (about a minute).

## Two-minute demo script

1. **Mandate (0:00–0:55).** Press *Play demo*. On the left, the interview; on the right, the mandate writing itself, quoting the funder verbatim. At the first challenge, point at section 4: the consensus view with its source, the funder's position, the counter-position put to them, and their reasoning, recorded as a **noted dissent**. **Moment 1.**
2. **Pre-commitment (0:55–1:05).** The last answer is sealed and time-stamped before anything is shown. Open *02 Pre-commitment*: the sealed record and the attribution table against the pipeline.
3. **Pipeline (1:05–1:15).** The funnel (311 screened → 148 close → 117 pass diligence → 15 in the pipeline), then the sortable table: diligence and mandate fit in separate columns, representations as verified against stated.
4. **Committee paper (1:15–1:40).** Open paper 1. Diligence checklist (note the *waived: small ask* mark), fit to the mandate with the funder's words quoted, representations footnoted with their status, risks, what would change the view, decision block. Minute a decision, then *Print or save as PDF (A4)*. **Moment 2.**
5. **Allocation (1:40–2:00).** Choose *S1 If Scheming is not a real risk*: 4 of 12 grants hold, $176k (64%) of the proposal weakens; the stress-test grid shows the fit change for every grant under every scenario. **Moment 3.** Close on *10 Board pack*: the whole record as one document.

## What changed in the engine (additive only)

- `src/minutes.js` (new) and `POST /api/sessions/:id/decision`: each decision now also stores `evidence`, the state of the evidence when it was taken (gate result and check counts, failed checks, fit, verified records against applicant claims, research tally, data date). Older decisions without it still render. Test: `test/minutes.test.js`.
- `src/portfolio.js`: each scenario now also carries `changes`, the re-scored fit of every grant in the allocation (holds and drops are unchanged). Test added in `test/research.test.js`.
- `src/server.js`: MIME types for `.woff2`, `.png`, `.webm`, `.txt`, `.md` so vendored fonts are served.
- `npm test`: 30 tests (29 before), all passing.

## Known issues

(Filled in at hand-over.)

## Waiting on Alex

(Filled in at hand-over.)
