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

1. **Open the page** (desktop, 1440 px or wider is best). The title block explains the four numbered bands. Press **Watch a fictional funder go through it**. The persona's answers are scripted; everything else is real data (311 open asks from Manifund and grantmaking.ai). Press the rail's **Stop** at any point to take over.
2. **Moment one: the first answer lands.** The typed answer flies from the question box into a card on the left, in the funder's own words, set in serif. After the second answer, threat models appear with dashed outlines marked "Tool inference". The exact phrases each one rests on are underlined in the funder's cards, in that model's line colour.
3. **The funder marks the models.** The steps unfold as transit lines.
4. **Moment two: the crux fork.** The step under discussion forks on the map: "Standard · Joe Carlsmith" against "Yours". The dock shows the standard route and its source beside "The question for you". When the funder differs, the pushback quotes a known version of their position and who argues it, and their lane turns solid. From then on the step reads "You differ · reason given" in red.
5. **Moment three: the reveal.** Sealing the first read closes a lock. Only then do the routes draw themselves from the stations to groups of real, open options, each wearing its gate mark (a filled tick, or a dashed cross for failures shown for contrast). The sealed first read heads the options with "Both / Tool adds / Only you". Hatched "empty ground" and "gap here" mark where nothing fundable exists.
6. **Read a pass honestly.** Several cards say "track record waived: small first ask" or "track record from tool research, not verified". This is the product separating verified from claimed. Open **Benchmark Reporting Census** (option 2). The sheet starts with "Your route here" (the funder's phrases, threat model, step), then the gate with every check and what it counted, then fit with its paths lit on the map, then each claim with its status and source. Fund it at 40k with a reason. A route strip along the foot of the map spells out the same chain.
7. **Flip the crux.** Click the red "You differ" step and press **Flip this crux and re-flow the map**. The engine re-ranks every open option: cards wear "↑ 4 places", "↓ 2 places" or "new in preview", and nothing is saved. Press **Return to your view**.
8. **Lenses:** Money (each ask on one scale, the portfolio flowing along the routes, the budget meter), Evidence (verified, supported, only claimed), Gaps (each gap with a plan and suggested people to check), Decisions.
9. **Rail:** Log (export the session's decision log), Data (connections, private uploads shown on the map with "your data · local"), Evaluate (the back-test, tied back to the map: "9 of your 15 shortlisted options pass only because their ask is small").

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
