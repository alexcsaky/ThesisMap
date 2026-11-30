# Version B: Committee — design

## Point of view

ThesisMap, Committee edition, turns a funder's beliefs into the paperwork of a serious investment committee: a signed mandate, a pipeline under diligence, a committee paper for each opportunity, and an allocation stress-tested against every belief. Its authority comes from restraint: everything numbered, sourced, footnoted and auditable, nothing decorative.

## Information architecture

A left rail holds the binder, numbered like the sections of a board pack. Each item carries its institutional name with the plain meaning beneath it. Sections 02 to 06 and 10 stay locked (lock mark, explanation) until the pre-commitment record exists, which mirrors the server's 409.

| # | Screen | Route | What it is for |
|---|---|---|---|
| 01 | **Mandate** (your giving policy) | `#/mandate` | The interview on the left and the mandate document assembling itself on the right, quoting the funder verbatim: objectives, beliefs, adopted threat models (tool inference, labelled), challenges with consensus view and source and the funder's recorded position (concurs, noted dissent, or an accepted amendment when they adopt the consensus view), constraints, ticket size, lessons from past grants, pre-commitment. Once complete it becomes the signed mandate: print or export. |
| 02 | **Pre-commitment** (your first read) | `#/precommit` | The sealed, time-stamped first read, and the attribution table setting it against the tool's pipeline. |
| 03 | **Pipeline** (the shortlist) | `#/pipeline` | Funnel from every open opportunity to the shortlist; a dense, sortable table (ask, diligence, alignment, representations verified against stated, source, decision); the alignment map from the funder's words to options as a second tab; failed close fits below, flagged; the diligence policy read live from the config; a search of every open opportunity ("Beyond the pipeline"); tick up to four rows for a side-by-side comparison (`#/compare/<ids>`). |
| 04 | **Committee paper** (one option, in depth) | `#/paper/<id>` | A footnoted paper (about six A4 pages) per opportunity, and a one-page A4 summary of it for the board (a fair sample of representations with the full count, the main risks, one line on what would change the view, the decision and sign-off): summary and status, due-diligence checklist, mandate alignment with the funder's words, footnoted representations, risks, what would change the view, decision block. Prints and saves as PDF. |
| 05 | **Allocation** (one way to spend the budget) | `#/allocation` | Proposed amounts against the budget, exposure by threat model and step, limits applied, others likely to fund, and scenario analysis: pick a belief, see which grants hold, with a stress-test grid of every grant under every belief. Grants that passed diligence only by the small-ask waiver are sized within its ceiling by default; the shared allocator's uncapped sizing is one switch away. A tile says how much of the proposal rests on no verified record. |
| 06 | **Unfilled mandates** (gaps) | `#/unfilled` | What the mandate wants and the market does not offer, with evidence, draft terms of reference, people to consider (suggestions) and the private talent slot. |
| 07 | **Minutes** (decision log) | `#/minutes` | Every decision with time, reason and the state of the evidence when it was taken; earlier sessions; export JSON and CSV. |
| 08 | **Track record** (evaluation) | `#/record` | The gate back-test, overrides, blind comparison, and the chat-model comparison. |
| 09 | **Custody** (your data and connections) | `#/custody` | Public sources, what is held locally for the funder, external services, and the `/api/v1/*` integration points, with a live "try it" call. |
| 10 | **Board pack** (the whole record) | `#/pack` | Cover with the headline figures and contents, then mandate, pre-commitment, pipeline, allocation and scenarios, every committee paper, unfilled mandates and minutes as one printable document. |

## Type

- **Source Serif 4** (variable, optical sizes) for headings, document body, and every quotation of the funder. Quotes set in italic with a hairline left rule.
- **Inter** (variable) for interface and data, `font-variant-numeric: tabular-nums` on every figure.
- Scale (px): 11.5 kicker caps · 12.5 meta · 13.5 table and UI · 15 body · 17 document body · 21 h3 · 27 h2 · 36 h1 · 46 cover title. Line height 1.5 for text, 1.25 for headings, 1.35 in tables.

## Colour tokens

| Token | Light (paper) | Dark (reading room) |
|---|---|---|
| `--paper` ground | `#FAF7F0` | `#161614` |
| `--paper-2` rail, wells | `#F2EDE2` | `#1D1D1A` |
| `--sheet` documents | `#FFFEFB` | `#1B1B18` |
| `--ink` | `#1A1D21` | `#ECE6D8` |
| `--ink-2` | `#454A52` | `#C3BCAC` |
| `--ink-3` meta | `#636871` | `#9C9586` |
| `--rule` hairline | `#DCD5C6` | `#36352F` |
| `--accent` deep green | `#1E4D3B` | `#93C7AB` |
| `--pass` | `#1F6B47` | `#93C7AB` |
| `--fail` oxblood | `#8E2C2C` | `#E6968C` |
| `--caution` | `#7D5300` | `#DDB46C` |
| `--research` navy | `#28466E` | `#9DB7DE` |

All text tokens pass WCAG AA on `--paper` and `--sheet` in their theme. The theme follows the system and can be forced from the rail.

## Spacing and layout

4px base: 4, 8, 12, 16, 24, 32, 48, 64. Rail 248px. Documents sit on a sheet with 56px margins on desktop, 20px on phone, max 820px measure. Tables run tight (8px rows). Hairline rules instead of boxes; one strong rule under document titles.

## Components

Rail item (number, name, plain meaning, lock) · document head (kicker, title, meta line) · numbered section heading · ledger table (sortable, tabular figures, hairlines) · status mark (verified, record, claimed by applicant, the five research verdicts with "reference only" where a cited work is not tied to the applicant, pass, passed with waiver, passed on research, fail, unknown, n/a) · weak-match tag (fit resting only on generic words) · footnote reference and note list · verbatim quote · tool-inference block · diligence row · funnel strip · allocation bar · exposure bars · scenario matrix · seal (pre-commitment) · decision block · buttons (primary, secondary, quiet) · segmented control · fallback banner · empty, loading and error states · toast.

## Three moments

1. While the demo persona answers, the mandate on the right writes itself in their own words, and the challenge is entered as a **noted dissent** with the consensus view and its source.
2. The committee paper for the top open opportunity: diligence, alignment and footnoted representations on one page, then printed to A4.
3. Scenario analysis: choose "If Scheming is not a real risk" and watch which grants hold, which weaken and how much of the allocation is exposed.
