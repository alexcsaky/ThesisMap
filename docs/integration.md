# Integration points

ThesisMap is meant to be called by other grantmaking software, not to replace it. Everything below is JSON over HTTP on the same server as the UI. Private data sent to these endpoints is processed in memory or stored under `data/local/` on the machine running ThesisMap; nothing is forwarded.

## Library

`GET /api/v1/templates` returns the threat-model templates (causal steps, cruxes with the standard argument and common departures, interventions per step, sources) and the intervention taxonomy.

## Match a funder's words to threat models

`POST /api/v1/match`

```json
{ "statements": ["Labs will train models that pretend to be aligned in testing...", "..."] }
```

Returns each template with a score and the funder's phrases it rests on.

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

`opportunities` accepts the simple upload shape above (or full ThesisMap records). Returns the shortlist with gate checks and fit reasons per option, and whether the fallback was used.

## Private stack uploads (UI and API)

- `POST /api/private/applications` with `{ "format": "csv" | "json", "content": "..." }`
- `POST /api/private/talent` with the same shape (`name, role, skills, notes`)
- `DELETE` on either removes everything.

## Decision log

- `GET /api/sessions/{id}/export`: one session (beliefs verbatim, inferences, first read, what was shown with the config used, decisions).
- `GET /api/log/export?format=json|csv`: all sessions.

## Reliability API (outbound)

`src/reliability.js` calls an external reliability service in the background (`POST /v1/reports`, then polls `GET /v1/reports/{id}`), following the public contract at etaklabs.com/developers. Set `RELIABILITY_API_URL` and `RELIABILITY_API_KEY` to enable it. Until then it is a stub and the UI says "not connected".

## Not built yet

A network layer where several funders' stacks are connected and options found in one funder's stack can be surfaced (with permission) to another. The endpoints above are the shape that layer would call.

## Front-end helpers added by the Atlas version (read-only, additive)

- `GET /api/sessions/:id/live-map`: the map as it stands during the conversation (beliefs, threat models, steps). Before the funder marks threat models, it also includes the candidate matches with `status: "candidate"` and `inference: true`.
- `GET /api/sessions/:id/what-if?flip=templateId:stepId[,…]`: the results payload re-ranked as if those crux positions were flipped, plus `what_if.applied`. Nothing is saved. It answers 400 if nothing valid is given to flip.
- `POST /api/sessions/:id/decision` also accepts `what_if: ["templateId:stepId", …]`, stored on the decision when a choice was made during a preview.
- `POST /api/sessions/:id/rfp` also accepts `{ "template": "…", "step": "…" }` to name the gap.
