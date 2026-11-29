# Evaluation

## Back-test of the quality gate

**Question.** The gate (`gate` in `src/ranking.js`, values in `config/ranking.json`) assumes that teams with a verified track record, asking for money in proportion to what they have handled before, deliver more often. Does Manifund's history agree?

**Short answer.** The direction agrees, but the evidence is weak. Funded AI safety grants that would have passed the gate reported a result 72% of the time; those that would have failed it reported 50% of the time. The intervals overlap and the difference is not statistically significant (Fisher exact p = 0.11, n = 74). The gate also screens out most teams that went on to deliver: 28 of the 41 grants that delivered would have failed it.

Reproduce with `node scripts/backtest.js` (writes `data/eval/backtest.json`; tests in `test/backtest.test.js`). Run on 29 November 2026.

### Method

1. **Projects.** Every project in Manifund's documented public API (`/api/v0/projects?before=…`, paged backwards 100 at a time), created between 1 January 2023 and 1 June 2025. The API's history begins on 24 February 2023, so the effective window is 24 Feb 2023 to 31 May 2025: 646 projects. Of these, 214 carry at least one AI safety cause slug: `tais` (167 in the window), `ai-gov` (121), `ais-fieldbuilding` (9) or `ais-advocacy` (2). Other slugs seen include `gcr`, `science`, `ea`, `forecasting`, `ltff`, `acx-grants-2024`, `ai-worldviews` and `china-talk`; the full counts are in `meta.cause_slugs_seen_in_window`.
2. **Funded grants only.** Stages: 108 funded (`active` or `complete`), 106 `not funded` (counted, not labelled). Of the 108 funded, 19 are not ordinary grants: 18 impact certificates or prize-essay entries (the 2023 AI Worldviews and 2024 ChinaTalk essay contests and two ACX 2024 certificates) and one internal `dummy` project. In those, the essay is the deliverable, there is no ask and no reporting norm, so they are excluded. Leaving them in would have widened the gap to 72% against 38%, which would have been misleading. **89 funded grants remain.**
3. **Outcome label** (from comments via the Manifund MCP tool `get_comments`; `special_type` is `progress update`, `final report` or null):
   - **delivered**: at least one `final report`, or stage `complete` and at least one `progress update`;
   - **no_report**: funded, created more than 9 months before 29 Nov 2026, with no final report and no progress update;
   - **in_progress**: everything else that was funded (in practice, `active` with progress updates but no final report). Counted but excluded from rates;
   - **delivery rate** = delivered / (delivered + no_report), with Wilson 95% intervals.

   This is a **reporting proxy**. A report shows that the team reported back, not that the work was good, and a missing report does not prove failure: some teams report in papers or directly to donors. Among grants, `complete` almost always coincides with a final report (41 of 44), so in practice the label means "posted a final report" against "posted nothing at all".
4. **Gate signals as of the project's creation date** (no leakage from later events):
   - *earlier Manifund projects*: from `get_user`, the creator's projects created before this one. A project counts as a platform-funding signal when its current stage is funded and its recorded USD transfers total at least `min_platform_donations_usd` ($1,000);
   - *earlier third-party grants*: grants in the grantmaking.ai database (1,529 records once Manifund-sourced and self-reported ones are removed) dated before creation, matched exactly and case-insensitively on the creator's full name, either as `recipient.name` or as the person a funder names in the grant title ("LTFF 2023 Q2 - Name", "SFF-2024 - Name"). Only names of at least two words are matched. Amounts must be at least `min_prior_grant_usd` ($1,000);
   - *ask*: `min_funding`, else `funding_goal`.

   Then the same checks as `gate`, with the shipped `config/ranking.json`: ask specified; absorb (ask ≤ 4× the largest verified funding, or ≤ $60k with no record); at least one verified signal, with `unknown_is: "fail"`. Endorsements and reliability scores have no historical record, so they cannot count, which makes the reconstructed gate stricter than the live one.

### Results (89 funded AI safety grants; 74 with a labelled outcome)

| Labels | Count |
|---|---|
| delivered | 41 |
| no_report | 33 |
| in_progress | 15 |
| not funded (not labelled) | 106 |
| funded certificates and essays (excluded) | 19 |

Overall delivery rate: 41 / 74 = 55%.

| Split | Delivered / labelled | Rate | Wilson 95% |
|---|---|---|---|
| **Gate pass** | 13 / 18 | **72%** | 49% to 88% |
| **Gate fail** | 28 / 56 | **50%** | 37% to 63% |
| Any verified prior signal | 13 / 19 | 68% | 46% to 85% |
| No verified prior signal | 28 / 55 | 51% | 38% to 64% |
| Ask under $10k | 31 / 51 | 61% | 47% to 73% |
| Ask $10k to $50k | 7 / 16 | 44% | 23% to 67% |
| Ask $50k or more | 3 / 7 | 43% | 16% to 75% |

Fisher exact, two-sided: gate p = 0.11; prior signal p = 0.28.

Gate split within ask size:

| Ask | Pass | Fail |
|---|---|---|
| under $10k | 9 / 13 (69%) | 22 / 38 (58%) |
| $10k to $50k | 3 / 4 (75%) | 4 / 12 (33%) |
| $50k or more | 1 / 1 | 2 / 6 (33%) |

Why projects failed: 62 had no verified signal, 4 had no signal and asked more than $60k, and 1 had a signal but asked 5.4× its largest verified funding. Signals came from earlier funded Manifund projects (13 grants) and earlier third-party grants (15, mostly LTFF), with some grants having both.

**Sensitivity** (delivery rate, gate pass against gate fail):

| Setting | `unknown_is` | Pass | Fail |
|---|---|---|---|
| no-record cap $25k / $60k / $100k | fail (shipped) | 13/18 (72%) in all three | 28/56 (50%) in all three |
| no-record cap $25k | pass | 37/64 (58%) | 4/10 (40%) |
| no-record cap $60k | pass | 40/69 (58%) | 1/5 (20%) |
| no-record cap $100k | pass | 41/70 (59%) | 0/4 (0%) |
| ratio 2× / 4× | fail | 13/18 (72%) | 28/56 (50%) |
| ratio 8× | fail | 13/19 (68%) | 28/55 (51%) |
| ratio 2× / 4× / 8× | pass | 40/69, 40/69, 40/70 | 1/5, 1/5, 1/4 |

The 20 audit examples per group, with links and the reason for each check, are in `examples.pass` and `examples.fail`. Every labelled project, with its as-of signals, is in `projects`.

**Run.** The cold run took 280 seconds and made 208 HTTP requests to manifund.org (6 project-list pages plus 202 MCP calls; the rest came from cache), with no failures and no rate limiting. The grantmaking.ai grants list was already cached from an earlier session (within its 7-day window), so it made no new requests. Re-runs within 3 days are served entirely from `data/cache/`.

### Interpretation

- **Consistent with the assumption, not proof of it.** Teams with a verified record reported back more often (72% against 50%), but 18 passing projects is a small sample, and the difference could plausibly be chance (p = 0.11).
- **The gate's precision is modest and its recall is low.** Passing lifts the expected delivery rate from a 55% base rate to 72%, but it rejects 68% of the teams that did deliver. Teams with no verified record and an ask under $10k still reported back 58% of the time (22 of 38). That is the cost of treating "little public record" as a fail.
- **The absorb thresholds barely bind.** Moving the ratio from 2× to 8× changes the result for one project. Under the shipped `unknown_is: "fail"`, the $60k no-record cap has **no effect at all**: a team with no verified signal already fails the track-record check, whatever it asks. The cap only matters if `unknown_is` is set to `"pass"`, and then the few large asks with no record that it catches delivered poorly (1 of 5 at $60k). That sample is too small to tune on.
- **Ask size looks like the more useful lever.** Without a verified record, delivery falls as asks grow: 22 of 38 (58%) under $10k, 6 of 17 (35%) from $10k up. With a record, it stays roughly level: 9 of 13 under $10k, 4 of 6 from $10k up. This suggests the record matters most for larger asks.
- **Biases, in both directions.**
  - *Survivorship and selection*: every labelled project was already chosen by a regrantor or donor, so this says nothing about projects nobody funded.
  - *The proxy*: established teams may simply be better at Manifund's reporting etiquette, which would flatter the gate.
  - *Missed records*: exact name matching against an incomplete grants database misses real track records, which blurs the groups and flatters the fail group.
  - *Leakage*: earlier Manifund projects are judged by their current funding, so a few may have been funded only after the project under test.
  - *Repeat creators*: 9 creators appear twice, so the observations are not fully independent.
  - *Noise*: absolute rates swing by year (2023 59%, 2024 47%, 2025 65%).

### What this implies for the defaults

- **Keep the gate on, without claiming it is validated.** There is no evidence for tightening it, and the direction of the result supports keeping a track-record requirement. Show the funder the base rate (about 55% of funded grants report back) next to the gate result, so that "passes the gate" is not read as "will deliver".
- **The default to reconsider is `unknown_is: "fail"`, not the dollar thresholds.** Suggested alternative, for Alex to decide: treat a missing record as `"pass"` for small asks (under about $10k), keeping the "little public record" label, and keep requiring a verified signal above that. This would keep most small first-time grantees who delivered, and it would make `max_ask_without_verified_record_usd` do some work. It is not applied here: `config/ranking.json` is unchanged.
- **The ratio (4×) and the $60k cap are not supported or contradicted by this data.** Leave them as they are until there is more history: rerun the back-test as Manifund grows, and add grantmaking.ai funding asks once they have outcomes.
