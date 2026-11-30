# Overnight log: Version B (Committee)

## Preflight (Sun 29 Nov 2026, 23:58 PST)

| # | Check | Result | Notes |
|---|---|---|---|
| 1 | node ≥ 20, npm install, npm test | PASS | node v22.23.5; install ok; 29/29 tests pass |
| 2 | App starts without key, GET /api/status | PASS | llm disabled (no key), 311 opportunities, 6 templates |
| 3 | Playwright launch + screenshot | PASS | chromium.launch() with no options, title "ThesisMap" |
| 4 | Push to claude/overnight-b-committee | PASS | this commit |
| 5 | Subagent (opus, high) | PASS | answered "pong" |
| 6 | TZ=America/Los_Angeles date | PASS | Sun Nov 29 23:58:00 PST 2026 |

## Cycles

| Time (PST) | What changed | Next |
|---|---|---|
| 00:16 | Shell, mandate, pipeline, paper, allocation, unfilled built; minutes, track record, custody and ui-check by subagents; phone funnel/scenario fixes; demo animation fix | First screen for a new funder; rail density |
| 00:24 | First independent review (5 problems). Fixed: scenario analysis now shows the re-scored fit of every grant (additive `changes` field on each portfolio scenario, tested); small-ask track-record pass shown as "waived", never a plain tick; "alignment" renamed "mandate fit"; people in unfilled mandates grouped and stripped of raw queries; seal stamp, transcript fade, toast position; demo replay labelled as compressed time; empty overrides collapsed | Paper first viewport; rail density; dark-mode pass |
| 00:26 | Paper shot now taken at the top (decision as 04b); waived mark sizing; amount formatting; denser rail with the data status visible at 1440×900 | Board pack (mandate + allocation + papers as one printable document); accessibility audit |
| 00:28 | Board pack (section 10): cover and contents, mandate, sealed first read, pipeline, allocation with scenario table, a committee paper for every decided or allocated opportunity, minutes; prints as one A4 document (56 pages for the demo). Paper and mandate refactored into reusable renderers | Accessibility fixes from the audit; dark-mode review of every screen |
| 00:36 | Phone overflow check fixed (it compared against a viewport that grows under mobile emulation) and the overflows it then found fixed; accessibility audit (subagent) and fixes: map nodes reachable, focus kept and moved to headings, aria-pressed controls, 3:1 field borders, heading order, names, tap targets, Escape closes the phone menu; allocation shows committed amounts | Second independent review of the screenshots |
| 00:44 | Pipeline by committee stage; paper states where it stands against the sealed first read; fallback state checked (temporarily stricter gate, restored) with paper wording and an allocation empty state; typed (non-demo) interview checked; 'matched phrases' label; committee paper for any open opportunity (search, Claude-researched filter; additive endpoints, tested, documented in docs/integration.md) | Second independent review |
| 00:52 | Second independent review. Fixed: one diligence vocabulary everywhere (passed / passed with waiver in amber / failed), minutes included (additive `waived_checks` and `min_ask` on the evidence snapshot, tested); a risk line when diligence tested a smaller ask than the amount proposed or decided; consistent budget figures; stress-test summary for scenarios where everything holds and an explanation of fits that rise; unfilled mandates name the missing kind of work, hide small and anonymous grants, collapse keyword-matched papers; plain-language research methods; flat seal label; signature line states the electronic seal; orphan map boxes removed; walkthrough script (decision on the best-evidenced paper) | Claude-on check near the end; final polish |
| 00:57 | Map traces paths on hover; diligence policy section (live from config); overrides marked in the minutes; every paper's 'what would change the view' now a table of re-scored fits (additive `sensitivity`, tested); re-run research held back where it would overwrite Claude results without a key | Phone mandate experience; print of pipeline and minutes |
| 01:02 | Mandate switch on narrow screens; print layouts for tables; pipeline CSV export (formula-safe); one set of decision labels (Fund, Hold, Decline); RFP copy; private uploads checked end to end (sample CSV uploaded, seen in pipeline and paper with the local mark, removed) | Mandate document polish; third review later |
| 01:05 | Mandate positions link to the scenario that reverses them (allocation accepts #/allocation/sN); policy table stacks on phones; sealed pages offer the demo; custody gains a live 'try it' for POST /api/v1/match and lists the new endpoints | Third independent review |
| 01:10 | Map drops bare concurrence boxes, hover hint; dropped connection tested live (server killed mid-interview): plain message, typed text kept, Send no longer stuck disabled (bug fixed in state.js); per-session view state reset (a drafted RFP could have shown under another session's gap) | Apply the rendering-safety audit; third design review |
| 01:15 | Rendering-safety audit (no injection found) fixes: answers dropped if the session changed mid-request (reply, results, decision, fetch), board pack no longer refetches forever when an opportunity is gone, results errors repaint instead of a stuck skeleton, async paints check the route, ordered search results, statuses reset on resume, Minutes 'Open' stops the demo, CSV formula injection neutralised in server exports (src/csv.js, tested), escaped map classes; print page numbers | Third review fixes |
