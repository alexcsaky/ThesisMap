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

Verified signals: a grant recorded by a third party (grantmaking.ai grants database, with source link), money recorded as moving on Manifund, a public named endorsement on grantmaking.ai (often added when a reviewer grades a project S or A), and a reliability score above threshold. Claims in the application never count. An option with no verified signal is labelled "little public record".

`unknown_is: "fail"` means missing evidence fails the track-record check. Set it to `"pass"` to make the gate lenient while keeping the label.

## 2. Fit (`fit`)

For each threat model the funder kept (weight from `template_weight` by status: confirmed, partly, unconfirmed, rejected) and each step in its causal chain (weight from `step_weight` by the funder's position: agree, emphasised, partly, depart, reject framing, unanswered), the option's score for each intervention type that addresses the step is multiplied by the step weight. The best path per threat model is kept.

`threat_fit = 0.8 × best weighted template fit + 0.2 × weighted average across templates`

`fit = threat_fit × (1 − size_weight + size_weight × size_fit)`

`size_fit` compares the funder's typical grant with the minimum ask (`size_fit.*`). Options under `close_match_threshold` are not considered close matches.

The reasons shown on each card are the top paths: step, threat model, intervention type, and the words in the listing that triggered the tag.

## 3. Fallback

If no close match passes the gate and `fallback.enabled` is true, the best `fallback.max_options` close matches are shown with a banner and a per-card flag: "possibly low quality, but the only close match".

## 4. Constraints

Hard filters from the funder's own words: excluded intervention types ("no policy work"), excluded keywords ("no lobbying"), organisations only, maximum ask. Anything the parser cannot apply is shown to the funder as "noted but not machine-applied".

## Known weaknesses

- Intervention tags come from keyword matching (transparent but crude). With `ANTHROPIC_API_KEY` set, template matching and crux stances use Claude; opportunity tagging does not yet.
- Absorptive capacity uses funding history as a proxy. Team size, burn rate and runway are self-reported on grantmaking.ai and therefore not used in the gate.
