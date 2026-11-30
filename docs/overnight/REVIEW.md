# Version B: Committee — review

## What this version is

ThesisMap presented as the paperwork of a serious investment committee: the interview draws up a **mandate** in the funder's own words while the document assembles beside it; a **challenge** records where they depart from the consensus view, with sources, as concurrence or noted dissent; their first read is **sealed** before anything is shown. Then a **pipeline** under diligence, a **committee paper** for any open opportunity (A4, footnoted), an **allocation** stress-tested against every belief, **unfilled mandates**, **minutes** with the evidence at the time of each decision, the **track record**, data **custody**, and a printable **board pack** of the whole record. Authority comes from restraint: Source Serif and Inter (vendored), tabular figures, hairline rules, numbered sections and footnotes, a print stylesheet made for A4, light and a "reading room" dark theme.

## How to run it

```
git checkout claude/overnight-b-committee
npm install
npm start            # http://localhost:3000
npm test             # 34 tests
npm run ui-check     # demo funder end to end, every screen, desktop and phone, light and dark (about 20 s)
node scripts/walkthrough.js   # records docs/overnight/walkthrough.webm at real pace
```

No key is needed. Press **Play demo** in the left rail to watch the fictional funder go through the real API (about a minute).

## Two-minute demo script

1. **Mandate (0:00–0:55).** Press *Play demo*. Left: the interview. Right: the mandate writing itself, every entry quoted verbatim with its time. At the first challenge, point to section 4 of the mandate: the consensus view with its source (Carlsmith), the funder's position, the counter-position put to them with its source, and their reasoning, entered as a **noted dissent**. **Moment 1.**
2. **Pre-commitment (0:55–1:05).** The last answer is sealed and time-stamped before anything is shown. *02 Pre-commitment*: the sealed record and the attribution table against the pipeline.
3. **Pipeline (1:05–1:15).** Funnel: 311 screened → 148 close to the mandate → 117 pass diligence → 15 in the pipeline. The table keeps diligence and mandate fit in separate columns; amber "passed with waiver" marks small asks that passed with nothing verified. Section C is the diligence policy, read live from the config.
4. **Committee paper (1:15–1:40).** Open paper **14** (*Formally verified autoresearch…*: four verified records, no waiver) or paper **3**. Diligence checklist, fit to the mandate with the funder's words, representations footnoted with status (verified / claimed by applicant / tool-research verdicts), risks, a table of what would change the view, decision block. Minute *Fund*, then *Print or save as PDF (A4)*. **Moment 2.** For the strongest representations table, open *03 Pipeline → D Beyond the pipeline → Researched with Claude → Simulating the Impact of Transformative AI on Farmed Animals*: the applicant's "nearly $600k" is set against $232k in SFF's records, marked *partly supported*, with sources.
5. **Allocation (1:40–2:00).** Choose **S1 If Scheming is not a real risk**: 4 of 12 grants hold, $176k (64%) of the proposal weakens; the stress-test grid shows the fit change for every grant under every scenario, and the note says the other five beliefs barely move anything. **Moment 3.** Close on *10 Board pack*: the whole record as one 56-page document.

## What changed in the engine (additive only)

- `POST /api/sessions/:id/decision`: each decision also stores `evidence`, the state of the evidence when it was taken (gate result and check counts, failed and waived checks, the minimum ask diligence tested, fit, verified records against applicant claims, research tally, data date). New `src/minutes.js`; test `test/minutes.test.js`.
- Results: each portfolio scenario also carries `changes` (re-scored fit of every grant); results also carry `sensitivity` (the same belief reversals applied to every pipeline item and every close fit that failed). In `src/portfolio.js`; tests in `test/research.test.js`.
- New read-only endpoints: `GET /api/opportunities` (search every open opportunity) and `GET /api/sessions/:id/opportunities/:oppId` (one opportunity ranked against that mandate, with its sensitivity). In `src/lookup.js`; test `test/lookup.test.js`.
- `src/server.js`: MIME types for `.woff2`, `.png`, `.webm`, `.txt`, `.md`.
- Documented in `docs/integration.md`. `npm test`: 34 tests (29 before), all passing. Existing response shapes are unchanged.

## Known issues

(Completed at hand-over.)

## Waiting on Alex

(Completed at hand-over.)
