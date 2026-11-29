# Ranking: gate first, then fit

All values below live in `config/ranking.json`. The server re-reads the file on every ranking request, so tuning needs no restart. Each results view records the config it used in the decision log (`shown[].config`), so later analysis can tell which settings a funder saw.

## 1. Quality gate (`gate` in `src/ranking.js`)

An option passes only if no applicable check fails. Checks:

| Check | Passes when | Config |
|---|---|---|
| Ask is specified | the listing has a minimum or ideal amount | `require_ask_specified` |
| Ability to absorb the money | with verified funding history: minimum ask ≤ `max_ask_to_largest_verified_funding_ratio` × the largest verified grant or platform funding; without: minimum ask ≤ `max_ask_without_verified_record_usd` | both |
| Verified track record | at least `min_verified_track_record_signals` verified signals | `track_record_signals.*`, `min_prior_grant_usd`, `min_platform_donations_usd` |
| External reliability | only when a report exists: score ≥ `reliability_min_score` (0 to 100) | `reliability_min_score` |

Added 29 Nov 2026 (research agents, `gate.research`):

| Check | Applies when | Config |
|---|---|---|
| Delivered on past grants | the delivery agent found at least one decided past Manifund project | `delivery_check`, `min_delivery_rate` (default 50%) |
| No claim contradicted | the claim agent marked a claim "contradicted" | `contradicted_claims_fail`: `llm_only` (default; rule-based contradictions are shown as warnings), `always`, `never` |
| Reviewer panel | Claude reviewers ran | `review_in_gate` (`llm_only` default), `min_review_median` (2.5 of 5) |

`small_ask_without_record_usd` (default $10k): a minimum ask at or below this passes the track-record check without a verified record, still labelled "little public record". The back-test (`docs/evaluation.md`) found first-time teams delivered 22 of 38 small grants, while the strict gate would have rejected 28 of the 41 grants that delivered. Set 0 to turn off.

Verified signals: a grant recorded by a third party (grantmaking.ai grants database, with source link), money recorded as moving on Manifund, a public named endorsement on grantmaking.ai (often added when a reviewer grades a project S or A), and a reliability score above threshold. Claims in the application never count. An option with no verified signal is labelled "little public record".

`unknown_is: "fail"` means missing evidence fails the track-record check. Set it to `"pass"` to make the gate lenient while keeping the label.

## 2. Fit (`fit`)

For each threat model the funder kept (weight from `template_weight` by status: confirmed, partly, unconfirmed, rejected) and each step in its causal chain (weight from `step_weight` by the funder's position: agree, emphasised, partly, depart, reject framing, unanswered), the option's score for each intervention type that addresses the step is multiplied by the step weight. The best path per threat model is kept.

`threat_fit = 0.8 × best weighted template fit + 0.2 × weighted average across templates`

`fit = threat_fit × (1 − size_weight + size_weight × size_fit)`

When an application has a structured reading (`data/research/`), each path score blends the keyword score with the structural support for that template step: `(1 − structure_weight) × keyword + structure_weight × structure` (default 0.4). A rule-based reading can only raise a path; a Claude reading can also lower it. A step supported only by the structured reading counts at `structure_only_discount` (0.8) if its support is at least `structure_only_min` (0.5). Research-supported claims and delivered past projects also count as track-record signals (`track_record_signals.research_supported_claim`, `delivered_past_project`).

`size_fit` compares the funder's typical grant with the minimum ask (`size_fit.*`). Options under `close_match_threshold` are not considered close matches.

The reasons shown on each card are the top paths: step, threat model, intervention type, and the words in the listing that triggered the tag.

## 3. Fallback

If no close match passes the gate and `fallback.enabled` is true, the best `fallback.max_options` close matches are shown with a banner and a per-card flag: "possibly low quality, but the only close match".

## 4. Constraints

Hard filters from the funder's own words: excluded intervention types ("no policy work"), excluded keywords ("no lobbying"), organisations only, maximum ask. Anything the parser cannot apply is shown to the funder as "noted but not machine-applied".

## Known weaknesses

- Intervention tags come from keyword matching (transparent but crude). With `ANTHROPIC_API_KEY` set, template matching and crux stances use Claude; opportunity tagging does not yet.
- Absorptive capacity uses funding history as a proxy. Team size, burn rate and runway are self-reported on grantmaking.ai and therefore not used in the gate.
