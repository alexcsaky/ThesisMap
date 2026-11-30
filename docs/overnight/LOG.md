# Overnight log: Version C2, "The Brief"

## Preflight (Mon 30 Nov 2026, 00:00 PST)

| # | Check | Result | Notes |
|---|---|---|---|
| 1 | Node ≥ 20, `npm install`, `npm test` | PASS | Node v22.23.5; 29/29 tests pass |
| 2 | App starts without a key; `GET /api/status` | PASS | llm disabled, 311 opportunities, 6 templates |
| 3 | Playwright `chromium.launch()` + screenshot | PASS | Screenshot of http://localhost:3000 saved |
| 4 | First commit and push to `claude/overnight-c2-brief` | PASS | This commit |
| 5 | Subagent (opus, high effort) answers | PASS | Replied "PONG" |
| 6 | `TZ=America/Los_Angeles date` | PASS | Mon Nov 30 00:00:16 PST 2026 |

## Cycles
- 00:22 — Shell committed: interview, brief (nine sections and appendix), shelf, data and evaluation companions, print stylesheet, vendored fonts, `scripts/ui-check.js` (passes: desktop and phone, light and dark, PDF). Next: review the screenshots.
- 00:25 — Cycle 1 (review of the first screenshots): evidence card now opens at the top of a sticky margin, beside the claim; allocation bars drawn to the largest amount with values beside each bar; departure labels resized; sealed-note question capitalised; no running head on the PDF title page; duplicate money inference removed; theme icon drawn. Next: the interview's first screen and the summary at the top of the brief.
- 00:27 — Cycle 2: research waiting state added to the UI check (endpoints intercepted in the test only); gap levels marked; shelf dates and rules tidied; map in print fits one page with its heading and drops the on-screen highlight. Next: an independent review of the screenshots.
- 00:36 — Cycle 3 (after the first independent review): applicant text set as quoted matter; tool research has its own colour, distinct from verified; 'could not check' claims grouped; gate shows 'waived for a small ask'; fit quotes the applicant's own sentence that the match rests on and says how it was matched; evidence card states what independent evidence exists; funnel figure replaces KPI tiles; stress test leads with a computed sentence; opaque masthead, full nav on phones, inferences shown once; control borders meet 3:1. Next: the print edition (length, clipped quotes, screen-only copy).
- 00:40 — Cycle 4: print edition. Full profiles for the top five; options 6.6 onwards as a one-line table with gate, fit, ask and evidence counts; screen-only instructions hidden; opening quotes no longer clipped; at most three suggested people per gap in print. 59 → 40 pages. Next: the interview flow.
- 00:44 — Cycle 5: UI check now covers the threat-model choice, crux, pushback and read-back stages; the live question scrolls to the top with the previous answer still in view; below 1200px a slim bottom bar keeps Contents, decisions so far and Save as PDF to hand (it was lost with the rail). Next: act on the accessibility audit.
- 00:46 — Cycle 6: status marks drawn as small SVG shapes (filled, hollow, half, quarter, cross, slashed, dashed), legible in black and white and identical in print; gap levels and step positions use the same shapes; fallback case checked in a scratch rendering test, and the summary no longer says 'pass the gate' when none did. Next: accessibility findings.
- 00:52 — Cycle 7: decision control restyled as marginalia; map shows every quote in full, no clipped titles, and only each option's strongest link firmly; evaluation chart gains a base-rate line; interview shows 'Recording your answer…' while a reply is processed; walkthrough video recording tested (9.5 MB). Next: accessibility findings.
- 00:58 — Cycle 8 (accessibility audit by an independent agent: axe-core plus keyboard, all views, both themes and widths): focus kept after a decision, research start and closing evidence (Escape closes it); research status announced once, not every second; fit choices are aria-pressed toggles; decision buttons expose the recorded choice; margins are no longer 45 landmarks; focus rings never clipped; placeholder and traced-map text pass contrast; nothing hidden under the phone bar; reduced motion respected on phones. Two keyboard assertions added to the UI check. Next: the interview's crux and sealed-note moments.
- 01:00 — Cycle 9: private uploads tested end to end through the Data page (applications ranked with the local badge; talent matched to gaps); the shelf lists real briefs first and folds earlier demo-persona runs away; shelf badges wrap. Next: a second independent review.
- 01:03 — Cycle 10: cross-references like a scholarly edition: each step of an argument is anchored (§2.1, step 2); profiles link each fit path to its step; each departure in section 3 lists the shortlisted options that address that step, or points to the gaps. Next: second independent review.
- 01:06 — Cycle 11: an at-a-glance line under each profile title (gate first, then fit, the ask, and evidence beyond the applicant's word); tidier phone margins; placeholders set apart from entered text. Next: second independent review.
- 01:07 — Claude-on check (once, `THESISMAP_SPEND_CAP_USD=3`, persona only, no research): renders without errors; template matching shows the model's 'Why' lines and Claude-read quotes. Cost a few cents.
- 01:09 — Cycle 12: comparison lists tightened; each view has a proper title, and the brief's title makes the saved PDF's file name 'Your giving thesis – [funder] – [date]'.
