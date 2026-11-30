# Version B: Committee (the institutional investor)

Branch: `claude/overnight-b-committee`

## Direction

ThesisMap as the tool an endowment, a family office or a foundation's investment committee would recognise at once: a mandate, a pipeline under diligence, a committee paper for each opportunity, an allocation with limits and scenarios, and a record of every decision. The audience this evokes trusts things that look considered, sourced and auditable. Think of the best committee papers and tear sheets, an Addepar or Aladdin portfolio view, a well-made annual report: authority through restraint, density and typography, not through decoration.

Take the conventions, not anyone's branding. This is not a Bloomberg terminal pastiche: no black-and-amber, no ticker tape.

## The translation

The product's stages map naturally onto institutional practice. Use the institutional names in the interface, with the plain meaning one hover or one line away so a first-time funder is never lost.

| ThesisMap | Institutional form |
|---|---|
| Conversation about values and beliefs | Drawing up the **mandate** (a giving policy statement): objectives, beliefs, constraints, ticket size |
| Crux pushback | **Challenge**: where the mandate departs from the consensus view, with the source, recorded as a noted dissent or an accepted amendment |
| Summary in the funder's words | The signed mandate, quoting them verbatim |
| First read, locked | **Pre-commitment record**: what the funder would fund today, sealed and time-stamped before any recommendation |
| Quality gate | **Due diligence**: a checklist per opportunity, each check pass or fail with its reason |
| Fit | **Mandate alignment**, with the paths from belief to opportunity |
| Claims with statuses | **Representations**: what the applicant states against what is verified or supported by research, each footnoted to its source |
| Shortlist | **Pipeline**, by stage, and a **committee paper** for each opportunity |
| Portfolio and crux flips | **Proposed allocation** with concentration limits, and **scenario analysis** (how the allocation holds if a belief is wrong) |
| Gaps | **Unfilled mandates**: exposures the mandate wants and the market does not offer, with draft terms of reference |
| Decision log | **Minutes and audit trail**, exportable |
| Evaluation | **Track record**: the back-test of the gate, and overrides where the funder disagreed with the tool |

## What to build

- **The mandate** as a document that assembles itself during the conversation and can be read, printed and exported at the end.
- **The pipeline** as a dense, sortable table with tabular figures: opportunity, ask, diligence result, alignment, representations verified against stated, source, decision.
- **The committee paper**: one page per opportunity, designed to print on A4 and to export as PDF from the browser. Summary and recommendation status at the top, diligence checklist, alignment to the mandate with the funder's own words quoted, representations in a footnoted table, risks, what would change the view, the decision block. Diligence and alignment are never combined into a single score. This is the centrepiece.
- **The allocation**: table and chart of proposed amounts against the budget, exposure by threat model and step, concentration limits, what others are likely to fund, and scenario analysis for each crux, worded as a starting point for the committee and not as a recommendation to fund.
- **The pre-commitment comparison**: the sealed first read set against the tool's shortlist, as an attribution table.
- **Minutes**: every decision with time, reason and the state of the evidence when it was taken.
- **Connections**: custodianship of data made explicit. What is public, what is the funder's own and held locally, which systems can call `/api/v1/*`.

## Feel

A serif for headings and for the funder's quoted words, a clean sans for data, tabular figures throughout. An ivory or white ground with deep ink and one restrained accent (a dark green, navy or oxblood); a dark theme that reads as a reading room, not a terminal. Hairline rules instead of boxes. Numbered sections and footnotes. Generous margins on documents, tight rows in tables. A print stylesheet that is as carefully made as the screen.

## The three moments to land

1. The mandate taking shape in the funder's own words, and the challenge that records where they depart from the consensus view.
2. A committee paper for a real open opportunity that looks ready to hand to a board: diligence, alignment and footnoted representations on one page.
3. The scenario analysis: change one belief and see which parts of the allocation hold.
