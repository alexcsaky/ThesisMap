# Integration points

ThesisMap is meant to be called by other grantmaking software, not to replace it. Everything below is JSON over HTTP on the same server as the UI. Private data sent to these endpoints is processed in memory or stored under `data/local/` on the machine running ThesisMap; nothing is forwarded.

## Library

`GET /api/v1/templates` returns the threat-model templates (causal steps, cruxes with the standard argument and common departures, interventions per step, sources) and the intervention taxonomy.

## Match a funder's words to threat models

`POST /api/v1/match`

```json
{ "statements": ["Labs will train models that pretend to be aligned in testing...", "..."] }
```

Returns each template with a score and the funder's phrases it rests on. Without a non-empty `statements` array it answers 400 with the expected shape.

## Errors

A caller's mistake is a 400 with `{ "error": "..." }` in plain words (for example, a body that is not valid JSON, or a decision other than "fund", "maybe" or "pass", for an unknown option, or with an amount that is not a number; such a decision is not logged); `/api/v1/match` without a non-empty `statements` array, and `/api/v1/rank` without `funder.templates` naming at least one library template, are 400s too, rather than empty results. A private upload (`/api/private/applications` or `/talent`) with an unknown format, no content, invalid JSON or no rows is refused with 400 and leaves what is loaded untouched; use DELETE to clear it. A missing session or option is a 404, and a body over 5 MB a 413. Anything else is a 500.

## Rank options for a funder

`POST /api/v1/rank`

```json
{
  "funder": {
    "templates": [{ "id": "scheming", "status": "confirmed", "steps": { "s4": "depart" } }],
    "money": { "typical_grant": { "best": 40000 }, "total_budget": 400000 },
    "constraints": { "exclude_interventions": ["governance-policy"], "max_ask_usd": 250000 }
  },
  "opportunities": [
    { "title": "...", "applicant": "...", "organisation": "...", "summary": "...", "amount_min": 20000, "amount_ideal": 50000, "track_record": "...", "prior_funding_verified": 30000 }
  ],
  "include_public": true
}
```

`opportunities` accepts the simple upload shape above (or full ThesisMap records). Returns the shortlist with gate checks and fit reasons per option, and whether the fallback was used. A gate pass by exception (a small first ask with little public record) has `little_public_record: true` on the gate and `by_exception: true` on its `track` check; treat it as a chance, not a track record. Each option's `fit.per_template` gives each threat model's weight and best path; the path the fit rests on is the best path of the threat model with the highest `weight × tfit`.

## Private stack uploads (UI and API)

- `POST /api/private/applications` with `{ "format": "csv" | "json", "content": "..." }`
- `POST /api/private/talent` with the same shape (`name, role, skills, notes`)
- `DELETE` on either removes everything.

## Decision log

- `GET /api/sessions/{id}/export`: one session (beliefs verbatim, inferences, first read, what was shown with the config used, decisions).
- `GET /api/log/export?format=json|csv`: all sessions. The CSV has one row per decision, with `tool_rank`, `gate_passed` (as the shortlist showed it) and `gate_by_exception`.

## Session views (read-only; used by the console front end)

Each needs a session whose first read is recorded (409 otherwise). They summarise the same ranking; nothing here changes how options are ranked.

- `GET /api/sessions/{id}/pipeline`: every close match as a compact row (gate result and checks, fit, best path, ask, shortlist rank, research tally, latest decision).
- `GET /api/sessions/{id}/overview`: counts from open to shortlisted, asks against the budget, the split by threat model and step, freshness, decisions.
- `GET /api/sessions/{id}/opportunities/{oid}`: one option in full, with `shortlist_rank`, `close_match` and `others_likely`.
- `GET /api/research/{id}` now also carries `progress` (`stage`, `stages_done`) while a run is queued or running.
- `GET /api/sessions/{id}/pipeline?scope=all`: every open listing, not only close matches (`close_match` false below the threshold; `excluded` gives the reason when a filter removes it).

Two small writes on a session, both logged as events and neither touching the funder's statements:

- `POST /api/sessions/{id}/name` with `{ "name": "Q1 loss-of-control round" }`: a label for the thesis (at most 80 characters).
- `POST /api/sessions/{id}/filters/remove` with `{ "kind": "intervention" | "keyword" | "organisations_only" | "max_ask", "value": "..." }`: removes a filter the tool inferred from the funder's words; 400 if no such filter is in force.

`GET /api/status` gives `data.listings_fetched_at` (when the listings were last fetched from the platforms) next to `data.generated_at` (when the data file was built).

## Reliability API (outbound)

`src/reliability.js` calls an external reliability service in the background (`POST /v1/reports`, then polls `GET /v1/reports/{id}`), following the public contract at etaklabs.com/developers. Set `RELIABILITY_API_URL` and `RELIABILITY_API_KEY` to enable it. Until then it is a stub and the UI says "not connected".

## Not built yet

A network layer where several funders' stacks are connected and options found in one funder's stack can be surfaced (with permission) to another. The endpoints above are the shape that layer would call.
