# Version A: Console (the SaaS product dashboard)

Branch: `claude/overnight-a-console`

## Direction

ThesisMap as a professional SaaS product in the tradition of the Stripe Dashboard, the Shopify admin and Rogo: a calm, precise, information-dense workspace that a grants team would keep open all day. Take inspiration from how those products are structured and how carefully they are finished; do not copy their branding, logos, colours or illustrations. ThesisMap gets its own identity.

What those products do well, and what this version should therefore have:

- **Stripe Dashboard**: a persistent left navigation, a home screen that answers "what needs my attention", quiet colour with one confident accent, superb tables, detail pages with a summary header and a metadata side column, a developer area that makes the API feel like a product.
- **Shopify admin**: resource lists with filters, saved views, bulk actions and a detail page per resource; cards on a soft background; clear primary actions; helpful empty states.
- **Rogo**: an analyst's assistant where every statement carries a citation, with the sources in a side panel next to the answer.

## What to build

Treat this as the starting map and improve on it where you see better.

- **App shell**: left sidebar (Overview, Thesis, Pipeline, Portfolio, Gaps, Decisions, Evaluation, Data and connections), top bar with the active thesis, a command palette (Ctrl or Cmd K) that jumps to any screen or opportunity, system status (data freshness, Claude on or off, Reliability API, private stack) folded into a quiet status area.
- **Overview**: the home screen once a thesis exists. Real figures only: open opportunities, how many are close matches, how many pass the gate, total asked against the funder's budget, the split by threat model and step, what has changed since the data was fetched, decisions made and outstanding. Each tile links to the filtered list behind it. Before a thesis exists, the home screen is a clear invitation to start one (or to play the demo persona).
- **Thesis** (the conversation): in the Rogo manner. The conversation on the left, and on the right a live thesis panel that fills in as the funder answers: their words verbatim, the matched threat models with the tool's inferences labelled, cruxes with their stance, money and constraints. Crux pushback appears as a cited card: the standard view, who argues it with the link, the crux question. A stepper shows progress. The first read is a distinct, deliberate step that visibly locks.
- **Pipeline** (the shortlist as a resource list): a proper table with sortable columns, filters (gate result, threat model, step, source, ask size, status of claims), saved views such as "Passes gate", "Failed gate but close" and "Needs a look", and a detail drawer or page per opportunity. In the detail: gate result first with each check and its reason, then fit with its paths, then claims in a table with a status badge and a source link on every row, research results, reliability, and the decision controls. Gate and fit never merge into one number.
- **Map**: the beliefs-to-options map as a first-class view tied to the pipeline, so selecting a node filters the table and the other way round.
- **Portfolio**: allocation against the budget as a table and a chart, the diversity across steps, the crux-flip stress test, worded as a starting point.
- **Gaps**, **Decisions** (the log, as an activity timeline with export) and **Evaluation** (back-test, overrides, blind set) as finished pages rather than plain tables.
- **Data and connections**, in the manner of Stripe's developer area: each `/api/v1/*` endpoint presented as an integration point with a copyable example request and a live response, the private upload slots with the "your data · local" badge, and connection cards for the Reliability API and other grantmaking stacks showing honestly what is connected and what is not.

## Feel

Light theme first, dark theme equally finished. A neutral, slightly cool palette with one accent; status colours reserved for claim and gate statuses so they mean something. A crisp sans for the interface with tabular figures in every table. Compact but never cramped. Skeletons while loading, toasts for actions, no modal where a drawer will do.

## The three moments to land

1. The thesis panel filling in with the funder's own words as they answer, and a crux card pushing back with its source.
2. Opening an opportunity and seeing the gate, the fit and every claim with its status and source, in one clean view.
3. The Overview after the first read is locked: the whole pipeline reorganised around this funder's thesis.
