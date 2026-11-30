# C1 Atlas: overnight log

## Preflight (Mon Nov 30 00:00:40 PST 2026)

| # | Check | Result |
|---|---|---|
| 1 | node v22.23.5; npm install; npm test (29/29) | pass |
| 2 | server starts with no key; GET /api/status answers | pass |
| 3 | Playwright chromium.launch() and screenshot of localhost:3000 | pass |
| 4 | first commit and push to claude/overnight-c1-atlas | pass (this commit) |
| 5 | subagent (opus, effort high) answers | pass ("ready") |
| 6 | TZ=America/Los_Angeles date | pass (Mon Nov 30 00:00:40 PST 2026) |

## Cycles

- **Mon 30 Nov 00:39 PST** · Shell built and working end to end. New front end in `public/js/` (util, layout, canvas, dock, panel, views, mobile, main), vendored Inter and Newsreader, `docs/overnight/DESIGN.md`, `scripts/ui-check.js` (persona through the UI to an exported log, then every stage and view at 1440×900 and 390×844, light and dark). Engine, additive only: `GET /api/sessions/:id/live-map` and `GET /api/sessions/:id/what-if?flip=…` (`src/atlas.js`, 3 new tests, 32 pass). Fixed: lost clicks when a re-render moved a node mid-click; phone header overflow. Next: reveal and first-answer moments, link bundling into options, phone guided view polish.
- **Mon 30 Nov 00:47 PST** · Results map reworked as a transit map: stations spaced level with the options they serve; each option's strongest route solid, other routes faint until highlighted; options band moved right for gentler curves. Reveal now shows the whole map while options arrive, then eases into a readable view. Rail panels narrower so the map stays visible and reframes beside them. Money lens: allocation pills and proportionate flows; portfolio list fixed. Minimap redrawn with bands and colours; legend collapses after results; toasts at the bottom. Lens switch points the camera at what the lens shows. Next: phrase marks on word cards, the first answer visibly landing.
- **Mon 30 Nov 00:53 PST** · Moment one lands: the typed answer flies from the question box into its card on the map, following the camera. Threat models now mark the exact phrases they rest on inside the funder's cards, in each model's line colour (dock phrases use the same colours). Map top-aligns like a page. Next: independent review of the screenshots, then the weakest screen it finds.
- **Mon 30 Nov 01:01 PST** · Independent review (fresh subagent, screenshots only) ranked: unreadable reveal, tangle of links, chrome over the funder's words, ranking not looking like a gate, small text. Fixed: options band grouped by the station each option serves, one bundled route per step with counts, single routes only on hover or selection; stations compact again so both threat models fit; gate-failed close fits grouped last for contrast; reveal opens at a readable zoom and no longer covers the map with the shortlist (the button pulses instead); minimap opt-in; "little public record · claims only" flag on gate passes with no verified record; one shortlist headline; larger small text; taller crux sheet on phones; first read names what both agree on, what the tool adds and what only the funder named. Next: phone guided view, crux flip re-flow visibility.
- **Mon 30 Nov 01:06 PST** · What-if made legible: the map is no longer dimmed during a preview, every re-ranked option wears "new in preview" or "↑/↓ n places", and the banner is a compact bar at the bottom with entered, left and moved counts. Desktop page can no longer be scrolled by focus or scrollIntoView. Phone view shows the option groups. Next: phone results screen, evidence lens detail, sheet polish.
- **Mon 30 Nov 01:12 PST** · Evidence lens now leads with verified, supported and only-claimed counts in words on every option. Routes into gate-failing options hidden until highlighted. Private uploads always shown on the map when they are close fits (checked with the made-up example CSV, then removed). Research in progress pulses on the option's place on the map; decision fields no longer overlap. Phone reveal scrolls to the options. Token contrast checked: every text and badge pair is at least 4.5:1 in both themes. Next: gap sheet and decisions lens review, then dark theme pass.
