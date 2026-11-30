# Research agents

Added 29 Nov 2026. Each agent gathers evidence with public APIs first, then (when a Claude key is set) uses Claude to judge that evidence. Every agent has a deterministic path, so the flow never depends on the model. Results are stored per application in `data/research/<id>.json` with the method used, when it ran, and token usage.

Run: `node scripts/research.js [--limit N] [--only id1,id2] [--skip-done] [--gaps]`, or the "Run research" button on any option card (runs in the background; the page polls).

## Statuses

| Status | Meaning |
|---|---|
| verified | A platform or third-party record (Manifund transactions, grantmaking.ai grant records, public endorsements). Unchanged. |
| claimed by applicant | Anything the applicant wrote. Unchanged. |
| supported by tool research | The tool found public evidence that matches the claim and names the applicant. Weaker than "verified"; open the source. |
| partly supported | Evidence matches the work but does not clearly name the applicant, or only the cited page exists. |
| contradicted | A specific identifier does not resolve (rules), or Claude judged the evidence contradicts it. |
| not found | Searched; nothing found. Absence of evidence is not evidence the claim is false. |
| could not check | No public API covers this kind of claim (roles, degrees, awards) and no Claude key for web research. |

## 1. Claim checking (`src/research/claims.js`)

1. Extract checkable claims about the applicant's past (publications, code, prior funding, roles, degrees, traction, awards) as verbatim spans. Claude when available (spans checked to be exact substrings); otherwise pattern rules, which skip plans and statements about not having something.
2. Evidence: arXiv (IDs and title search), Crossref (DOIs), OpenAlex or Semantic Scholar (titles), OpenReview, GitHub (repository exists, last push), the grantmaking.ai grants database (prior funding), and the cited page itself (one GET, only if robots.txt allows).
3. Verdict: rules, or Claude judging the gathered evidence by index. With Claude, claims no API covers go to Claude's web search; a verdict must cite a URL the search actually returned, or it is downgraded to "not found".

## 2. Delivery (`src/research/delivery.js`)

Links the applicant to a Manifund account (from the listing, or an exact full-name match, recorded as such), reads earlier projects and their "progress update" and "final report" comments through Manifund's MCP server, and labels each funded project with the back-test rule: delivered (reported), no report (funded over 9 months ago, nothing posted), in progress. With Claude, each original proposal is compared with the reports promise by promise, quoting the report. Final reports are self-reported; the record shows that a report exists, not that the work was good.

Gate: `gate.research.delivery_check` and `min_delivery_rate` (default 50%). A delivered past project also counts as a track-record signal.

## 3. Structured reading (`src/research/structure.js`)

The application's theory of change as up to six steps, each a verbatim quote mapped to template steps with a confidence. With Claude: three independent readings with the library in shuffled order, reporting mean and spread per template step (single model judgements are inconsistent and order-biased). Without Claude: sentence-to-step matching on content words and intervention keywords.

Fit: path score = (1 − `fit.structure_weight`) × keyword score + `structure_weight` × structural support. A rule-based reading can only add support; a Claude reading can also lower it (useful when keywords are spurious). A step supported only structurally counts at `structure_only_discount`.

## 4. Reviewer panel (`src/research/review.js`)

Evidence, always: budget against comparable public grants of the same kind (percentile), similar open listings and similar published papers (prior art), and a rule-based plan specificity score. With Claude: three reviewers with different briefs (methodologist, grantmaker focused on absorptive capacity, domain sceptic), in random order, each scoring four criteria from 1 to 5 with a verbatim quote; median and range are reported. The panel feeds the gate only when `gate.research.review_in_gate` allows (default: only when Claude reviewers ran).

## 6. Gap research (`src/research/gaps.js`)

For every template step and kind of work, a hand-written literature query (`data/library/gap-queries.json`) is run against OpenAlex for the last two years, and the grants database is scanned for recent grants of that kind. A gap is then labelled "likely gap", "partly covered" or "active elsewhere" (the gap is in open funding asks, not the field). People suggestions now come first from authors of those recent papers, each with the paper as source. "Draft a request for proposals" writes an RFP (Claude, or assembled from the plan).

## 7. Portfolio (`src/portfolio.js`)

Greedy allocation within the budget (stated, or 10 × typical grant): value = fit × (1 − `others_fund_discount` × chance others fund it) × `diversity_decay`^(grants already on the same step). "Others likely to fund" uses only public signals (pending offers, money raised, endorsements). Robustness: for every crux the funder answered and every threat model kept, the portfolio is re-scored with that view flipped; a grant "holds" if its fit falls by less than `robustness_drop`.

## 8. Evaluation (`src/evaluation.js`, `scripts/backtest.js`, `scripts/ablation.js`)

- Back-test of the gate on historical Manifund grants: see `docs/evaluation.md`.
- Override analysis from the decision log (demo-persona sessions excluded).
- Blind set: download options without tool scores for a grantmaker to rate; upload the sheet to get rank agreement with fit and agreement with the gate. The key stays in `data/local/eval/`.
- Chat-model comparison: `node scripts/ablation.js` (needs a Claude key) asks Claude for grant ideas from the funder's own words and checks them against the same open listings and the gate.

## Keys and costs

- `THESISMAP_ANTHROPIC_API_KEY` (or `ANTHROPIC_API_KEY`): turns on Claude for extraction, judging, structured reading, the panel, delivery comparison and RFPs. `THESISMAP_WORKER_MODEL` sets the model for bulk per-application work (default: the main model).
- `S2_API_KEY`: use Semantic Scholar for title search (anonymous access is rate-limited from shared cloud IPs; OpenAlex is used otherwise).
- `GITHUB_TOKEN`: higher GitHub rate limit.
- `THESISMAP_SPEND_CAP_USD`: estimated spend (list prices) after which Claude is switched off for the rest of the process and the deterministic paths take over. Checked before each call, so concurrent calls can overshoot by a few calls.
- Measured cost (30 Nov 2026, `claude-opus-5-5` for everything): $1.55 to $2.03 per application, mean $1.80, 85 to 134 seconds. About 70% is input tokens, mostly search results inside web research. Each result's `llm_usage` records calls, tokens, searches and `cost_usd_list`. See `docs/STATUS.md` for the five-application test and what it found.
- Quotes from Claude are matched with `matchQuote` (`src/llm.js`): it tolerates Markdown escapes, whitespace and curly quotes, and always stores the original substring, so what is shown stays verbatim.
