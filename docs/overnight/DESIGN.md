# Design: Version C2, "The Brief"

## Point of view

ThesisMap hands the funder a document, not a dashboard: a typeset, dated briefing called *Your giving thesis*, built from their own words and real public data, that reads top to bottom, prints well and can go to a board. The interface is paper and ink. The structure comes from typography, proportion and well-made figures. A living margin carries what paper cannot: evidence, research and decisions.

## Information architecture

| Screen | Path | What it is for |
|---|---|---|
| Interview | `/interview/:id` | One question in focus, set large. The funder's earlier answers build up above it as the opening pages of their brief (pull-quotes under running section heads). Crux pushback is set as an aside: the standard view, who argues it (linked), and the question. The first read is a **sealed note**, shown locked before the brief is produced. |
| The brief | `/brief/:id` | Title page (the funder's opening words as epigraph), a two-minute summary, contents, nine numbered sections, Appendix A (decision log). Left: a contents rail that tracks position, with "decisions so far" under it. Centre: the text column, 60–75 characters wide. Right: the living margin. |
| Shelf | `/shelf` | Earlier briefs listed as documents: date, opening line (verbatim), stage, decisions. Opens either the brief or the unfinished interview. |
| Data and connections | `/data` | A plainer companion document: sources and their fetch dates, private uploads carrying the "your data · local" badge, and `/api/v1/*` presented as integration points. |
| Evaluation | `/evaluation` | A companion document: back-test, overrides, blind set, the comparison with a plain chat model. |

Masthead on every screen: wordmark, Shelf, New brief, Demo persona, Data, Evaluation, theme toggle. It is hidden in print.

## Type

- **Source Serif 4 Variable** (optical sizes, OFL): body text, headings and pull-quotes. Optical size follows the font size automatically.
- **IBM Plex Sans Variable** (OFL): labels, running heads, margin notes, tables, status marks, figure text. Tabular figures in tables.
- **IBM Plex Mono** (OFL): endpoints and identifiers only.
- Scale (ratio 1.25, base 18px on desktop, 17px on phones): 12.5 / 14 / 18 / 22.5 / 28 / 35 / 44 / 60 (title page). Body line height 1.6; headings 1.15. Measure: `max-width: 66ch` for running text.
- Proper quotation marks (“ ” ‘ ’), en dashes for ranges, `hanging-punctuation: first` on pull-quotes, `text-wrap: pretty` on paragraphs, `text-wrap: balance` on headings, `break-after: avoid` on headings in print.

## Colour tokens

| Token | Light | Dark (“reading at night”) |
|---|---|---|
| `--paper` | `#FBF8F1` | `#1B1915` |
| `--paper-2` (insets, margin cards) | `#F3EEE3` | `#24211C` |
| `--ink` | `#1D1B17` | `#E8E2D4` |
| `--ink-2` (secondary text) | `#57514A` | `#B3AB9C` |
| `--ink-3` (captions, rules text) | `#6E675D` | `#9A9284` |
| `--rule` | `#DCD3C3` | `#3A352D` |
| `--accent` (madder; used sparingly: section numbers, selected state, links on hover) | `#9C2F1E` | `#E58A70` |
| `--pass` (verified) | `#2F5D3A` | `#93CDA0` |
| `--tool` (tool research, never "verified") | `#2C4C7C` | `#A9C1E8` |
| `--line-ui` (control borders, 3:1) | `#8C8273` | `#776E60` |
| `--fail` | `#9C2F1E` | `#F08F78` |
| `--warn-bg` | `#F6E7C8` | `#3A3020` |

Every text/background pair passes WCAG AA in both themes (lowest 5.05:1); control borders pass 3:1. **Status marks never rely on colour**: each is a small drawn SVG shape plus a label, identical in print.

| Status | Mark |
|---|---|
| verified (platform record) | filled disc, green |
| claimed by applicant | open ring, ink |
| supported by tool research | half-filled ring, blue |
| partly supported | quarter-filled ring, blue |
| contradicted | cross, red |
| not found | slashed ring |
| could not check | dashed ring |
| gate check pass / fail / unknown / n/a | ✓ / ✗ / ? / – |

## Spacing and grid

A 4px base unit; vertical rhythm in multiples of 0.5 line (14.4px). Brief grid on wide screens: `[rail 14rem] [text minmax(0, 40rem)] [margin 17rem]`, gap 3rem. Below 1100px the rail collapses into a contents button. Below 760px the margin folds beneath each passage and nothing scrolls sideways. Figures may span text and margin.

## Components

Masthead · running head · contents rail with position tracking · section heading (accent number, serif title) · pull-quote (verbatim, with the time it was said; a button answer or a skip is a plain “Chose …” record line, never a quotation) · “Tool inference” margin note (sans, boxed, labelled) · crux aside (standard view, source, question) · sealed note (first read, lock and timestamp) · status mark · reference mark and footnote · gate checklist (a check waived for a small ask has a neutral mark, never a tick) · fit paths back to the funder's words · claim list with numbered notes · evidence card (margin) · research waiting state (elapsed clock and what is being checked) · decision control (amount and reason first, then fund / maybe / pass; Enter moves on) · figure with numbered caption · data table (tabular figures) · two-minute summary · shelf card · placeholder block (for sections whose data is still arriving).

## Figures

- **Figure 1, the map**: four labelled columns (your words → threat models → steps → options). The funder's words in serif italic, quoted in full; steps they dispute have a dashed rule; options that failed the gate have an open marker. Step-to-option curves are not drawn by default: each step lists the numbers of the options that address it (runs as ranges). Selecting a node traces its path and lists the profiles it leads to; selecting an option goes to its profile. On phones and in print the map is set as an outline.
- **The funnel** (summary): every open ask → close matches → pass the gate → profiled, as bars on one scale.
- **Figure 2, the allocation**: one horizontal bar per grant, in ink, amounts direct-labelled, the unallocated remainder hatched, and a total line. Decisions taken in the margin recolour their bars.
- **Figure 3, the stress test**: only the views on which the allocation actually depends are charted; the caption names the rest in one sentence.
- All single-series in ink, so no categorical palette is needed. Each has a table equivalent in the text.

## The three moments

1. **The title page**: the funder's own opening words set as the epigraph of a report that is plainly about them, dated today.
2. **A shortlist profile**: the gate first, then fit traced back to their words, then each claim with a status mark and a numbered note. Clicking the note opens the evidence in the margin.
3. **Save as PDF**: a title page, running heads, page numbers, notes that stay with their profile, figures that never split. A document they would forward to their board.

## Print edition

A4. Title page with the epigraph and the finding; contents; the two-minute summary; every section starting on a new page; running heads (Chromium page-margin boxes) and page numbers; every profile on its own page, compact, with its notes beneath it; the map as a numbered outline; screen-only instructions, controls and connector status left out.
