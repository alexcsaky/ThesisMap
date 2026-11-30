# C1 Atlas: review notes for Alex

Branch `claude/overnight-c1-atlas`. Draft written at 01:50 PST; final version at hand-over.

## What this version is

The map is the whole product. The funder's own sentences sit on the left of one calm canvas. As they answer, threat models (resting on their exact phrases), the steps of each argument (forking wherever they depart from the standard view) and finally real, open funding options grow out of those sentences. The conversation, the pushback, the evidence and the decisions all happen docked to that map or in sheets beside it, so anyone watching can trace how this person's beliefs lead to these grants, and see where the argument is thin.

## How to run it

```
git checkout claude/overnight-c1-atlas
npm install
npm start            # http://localhost:3000, no key needed
npm run ui-check     # optional: plays the demo persona through the UI, saves screenshots (about 4 minutes)
```

## Two-minute demo script

1. **Open the page.** The title block explains the four numbered bands. Press **Watch a fictional funder go through it** (or the Demo button on the rail). Everything except the funder's answers is real data.
2. **Moment one: the first answer lands.** The typed answer flies from the question box into a card on the left, in the funder's own words, in serif. After the second answer, threat models light up with dashed outlines, marked "Tool inference", and the exact phrases they rest on are underlined in the funder's cards in each model's line colour.
3. **The funder marks the models.** Steps unfold as transit lines.
4. **Moment two: the crux fork.** The step under discussion forks on the map: "Standard · Joe Carlsmith" against "Yours". The dock shows the standard route with its source beside the funder's route. When they differ, the pushback names who argues their position, and their lane turns solid. (After results: open any disputed step and press **Flip this crux and re-flow the map**. The engine re-ranks every open option, and each option shows "↑ 4 places", "↓ 2 places" or "new in preview". Nothing is saved.)
5. **Moment three: the reveal.** The first read is sealed with a lock. Only then do options arrive, grouped at the end of the route they mainly serve. Each wears its gate result (filled tick or dashed cross), its fit, and an evidence meter. The sealed first read heads the options band with "Both / Tool adds / Only you". Empty ground marks the gaps.
6. **Open an option.** The sheet shows the gate first, with every check and its reason, then fit with its paths lit on the map, then every claim with its status and source, then research, reliability and the decision. Fund it with an amount and a reason.
7. **Lenses.** Money (the portfolio flowing along the routes against the budget), Evidence (verified, supported, only claimed), Gaps, Decisions. Then the Log rail panel: export the session's decision log.

## What changed in the engine (additive only)

- `src/atlas.js` (new) with two read-only endpoints in `src/server.js`:
  - `GET /api/sessions/:id/live-map` returns the map during the conversation. Before the funder marks threat models, it includes the candidate matches, flagged `inference: true`.
  - `GET /api/sessions/:id/what-if?flip=templateId:stepId[,…]` re-ranks a copy of the session with those crux positions flipped. It returns the usual results payload plus `what_if`, and saves nothing. Internally, `results()` gained an option to skip recording what was shown; the existing route behaves as before.
  - The what-if endpoint ignores steps that do not exist and repeated flips; with nothing valid to flip it answers 400.
- `POST /api/sessions/:id/decision` accepts an optional `what_if` array (the flips shown when the decision was made) and stores it on the decision. Decisions without it are recorded exactly as before.
- `POST /api/sessions/:id/rfp` also accepts `{ template, step }` to name the gap. `{ index }` still works as before.
- `src/portfolio.js`: `flipState` is now exported (no behaviour change).
- `src/server.js`: MIME types for `.woff2`, `.txt`, `.png`, `.md`; files under `/vendor/` get a one-day cache header.
- `test/atlas.test.js`: 4 new tests. `npm test`: 33 pass.
- No changes to `config/`, `data/` or any existing response shape.

## Known issues

Filled in at hand-over.

## Waiting on Alex

See `docs/STATUS.md`.
