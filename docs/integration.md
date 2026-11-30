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
- Each decision in a session also carries `evidence` (added 30 Nov 2026): the state of the evidence when it was taken — `gate_passed`, `gate_checks` (pass, fail, unknown, not applicable counts), `failed_checks`, `fit`, `fallback`, `verified_records`, `applicant_claims` (the application's own claim fields), `research_claims` (statements tool research quoted from the application to check; also the applicant's claims), `research.reference_only` ("partly supported" only because a cited work or page exists), `track_on_research` (the track record rests only on research findings), `waived_checks`, `min_ask`, `research` (run date, whether Claude was used, verdict tally) and `data_as_of`. Older decisions have no `evidence`.

## Any open opportunity (added 30 Nov 2026)

- `GET /api/opportunities?q=words&researched=claude|any&limit=30`: search every open opportunity by title, organisation, applicant and summary. Returns `{ results: [{ id, title, source_label, org, amount, private, researched }] }`, where `researched` is `claude`, `rules` or null.
- `GET /api/sessions/{id}/opportunities/{opportunityId}`: one opportunity ranked against that session's mandate, in the same shape as a shortlist item (`opportunity`, `gate`, `fit`, `reliability`, `research`), plus `place`: `{ list: 'shortlist' | 'gate_failed_close' | 'other', rank }`. Returns 409 before the first read is recorded, like the results.
- The results now also carry `sensitivity`: `{ scenarios: [{ label }], items: { [id]: [{ from, to, weakens }] }, method }`, the same belief reversals as the portfolio scenarios applied to every shortlisted item and every close fit that failed the gate. The single-opportunity endpoint above includes the same for that opportunity as `sensitivity: { scenarios, changes, method }`.
- The results also carry `portfolio_waiver_capped`: the same allocation built with opportunities that passed the track-record check only by the small-ask waiver sized at no more than the waiver ceiling (`capped_by_waiver` on each item). `portfolio` is unchanged.
- Each portfolio scenario in the results now also carries `changes`: the re-scored fit of every grant in the allocation (`{ id, from, to }`), alongside the existing `holds` and `drops`.

## Reliability API (outbound)

`src/reliability.js` calls an external reliability service in the background (`POST /v1/reports`, then polls `GET /v1/reports/{id}`), following the public contract at etaklabs.com/developers. Set `RELIABILITY_API_URL` and `RELIABILITY_API_KEY` to enable it. Until then it is a stub and the UI says "not connected".

## Not built yet

A network layer where several funders' stacks are connected and options found in one funder's stack can be surfaced (with permission) to another. The endpoints above are the shape that layer would call.

## Interview: accepted amendment (added 30 Nov 2026)

On a challenge turn (`sub: 'challenge'`), `POST /api/sessions/{id}/reply` also accepts `{ "choice": "accept", "text": "optional words" }`: the funder adopts the consensus view on that step. It is stored as a statement of kind `crux_amendment` (verbatim) and the step is weighted as `agree`. The other replies are unchanged.
