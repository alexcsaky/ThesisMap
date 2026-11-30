# Version C2: The Brief (a report written for one funder)

Branch: `claude/overnight-c2-brief`

## Direction

Most software hands a funder a dashboard. This version hands them a document: a beautifully typeset, personal briefing, "Your giving thesis", dated today, that reads as though a careful analyst had spent a week on it. It is assembled from the funder's own words and the real data, it can be read from top to bottom, printed, saved as a PDF and passed to a co-funder or a board, and it is alive: evidence can be opened, decisions are taken in the margin, and the document updates.

This is the free-flowing version: you have licence to rethink the interface from first principles. References for the feeling, not for copying: an Economist special report, a Stripe Press book, a well-made annual letter, the footnotes and marginalia of a scholarly edition, the figures in a good scientific paper. The editorial voice is plain, precise and never promotional.

## What to build

- **The interview**: the conversation that gathers the material is itself calm and editorial, one question in focus at a time with generous type, the funder's earlier answers accumulating as the opening pages of their brief rather than as chat bubbles. Crux pushback is set as a considered aside: the standard view, who argues it with the link, the question. The first read is requested as a sealed note before the brief is produced, and visibly locked.
- **The brief**, with a contents list and numbered sections:
  1. *What you told us*: the funder's words as pull-quotes, verbatim, never paraphrased or tidied. Anything the tool inferred is labelled "Tool inference" and set apart, for example in the margin.
  2. *How you think AI goes wrong*: the matched threat models, each argument set out step by step, with the library's sources as proper references.
  3. *Where you depart from the standard argument*: each crux, the standard view with its source, the funder's stance, and what follows from it.
  4. *The map*: the beliefs-to-options map as a designed figure with a caption, interactive on screen (selecting a node takes the reader to the relevant profiles) and clean in print.
  5. *What you said you would fund*: the sealed first read, set against what the tool found.
  6. *The shortlist*: a profile for each option. The quality gate comes first, with each check and its reason; fit follows separately, with its paths back to the funder's words; then what the applicant claims, each claim with a status mark and a numbered footnote to its source, so "verified" and "claimed by applicant" can never be confused. Where nothing that fits passes the gate, the closest fits are included with the warning kept prominent.
  7. *A possible allocation*: the portfolio as a table and a figure, with the stress test of each crux, worded as a starting point.
  8. *What is missing*: gaps, gap plans and suggested people, labelled as suggestions for the funder to check, each with a source and no contact details.
  9. *Method and sources*: how the gate and fit work, where the data came from and when it was fetched, the back-test, and every source cited, as a real reference list.
- **The living margin**: on screen, a margin column carries what a printed report cannot. Open the evidence for a claim, run research on an option (with a waiting state that looks intentional), record a decision (fund, maybe, pass, with a reason), see that decision reflected in the allocation and in a running "decisions so far" note. The decision log is the brief's appendix and exports as before.
- **Print and PDF**: a print stylesheet made with as much care as the screen. A title page with the funder's opening words, running heads, page numbers, footnotes that land sensibly, figures that do not split across pages, no interface chrome. Saving the brief as a PDF from the browser should produce something a funder would be proud to forward. Check it by generating a PDF with Playwright (`page.pdf`) in the UI check and looking at the pages.
- **A shelf**: earlier briefs (sessions) listed as documents, each with its date and opening line; the data and connections page and the evaluation page set as plainer companion documents in the same typographic system, with private uploads carrying the "your data · local" badge and `/api/v1/*` presented as integration points.

## Engineering notes

- Reading comfort decides this version: measure of 60 to 75 characters, a real type scale, proper quotation marks and dashes, hanging punctuation where it is cheap, tabular figures in tables, no orphaned headings. Vendor two or three excellent open-licence typefaces (a text serif, a display or the same serif at display sizes, a sans for data and labels).
- Long documents need wayfinding: a contents rail that tracks position, anchors on every section and profile, and a compact summary at the top for the reader with two minutes.
- The brief must be fast to produce and must never show a half-built page: render sections as their data arrives, with considered placeholders.
- On a phone the margin folds beneath each passage; nothing scrolls sideways.

## Feel

Paper and ink. A warm white ground, near-black text, one accent colour used sparingly, status marks that are legible in black and white as well as in colour. The dark theme should feel like reading at night, not like a terminal. Restraint is the point: the beauty comes from typography, proportion and the quality of the figures.

## The three moments to land

1. The title page: the funder's own opening words, set as the epigraph of a report that is plainly about them.
2. A shortlist profile where each claim carries a status mark and a footnote, and the reader can open the evidence in the margin.
3. Saving it as a PDF and getting a document they would forward to their board.
