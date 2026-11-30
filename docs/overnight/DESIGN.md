# Version A: Console. Design

## Point of view

ThesisMap is a calm, precise workspace that a grants team keeps open all day: one funder's thesis at the top, the whole open pipeline reorganised around it, and every number traceable to a record. The funder's own words are always set apart in serif italic, the tool's inferences are always labelled, and colour is spent only on what a status means.

## Information architecture

Persistent left sidebar, top bar, hash routes (`#/overview`, `#/pipeline/<id>` …) so every screen is linkable and the back button works.

| Screen | Route | What it is for |
|---|---|---|
| Overview | `#/overview` | Home. Before a thesis: an invitation to start one or play the demo persona. After the first read: real figures (open, close matches, passing the gate, shortlist, asked vs budget), the split by threat model and step, freshness, decisions made and outstanding, top of the shortlist. Each tile links to the filtered pipeline. |
| Thesis | `#/thesis` | The conversation, Rogo-style: conversation on the left, live thesis panel on the right (the funder's words verbatim, matched threat models labelled as tool inference, cruxes with stance, money and constraints). Stepper across the top. Crux pushback as a cited card. First read is its own locked step. |
| Pipeline | `#/pipeline?view=…` | Every close match as a resource list: saved views (Shortlist, Passes gate, Failed gate but close, Needs a look, Decided, All close, All open listings) plus the funder's own, filters with counts (gate including on a record or by exception, threat model, step, kind of work, source, ask size, claims status), sortable columns, bulk decisions and a Compare drawer. Gate and fit are separate columns; the keywords a match rests on are shown under each row. |
| Opportunity | `#/pipeline/<id>` | Detail page: summary header, then gate (each check and reason), fit (score and paths), claims table (status badge and source on every row), tool research, reliability, decision controls. Metadata side column. Previous and next with `j`/`k`. |
| Map | `#/map` | Beliefs → threat models → steps → options. Opens on the funder's goal with its paths drawn; selecting any node traces its paths and lists what it connects to beside the map (below it on a phone); "Show on the map" from an option highlights its paths. |
| Portfolio | `#/portfolio` | Allocation against the budget as a table and a bar, spread across steps, crux-flip stress test. Worded as a starting point. |
| Gaps | `#/gaps` | Steps with too little gate-passing work: the plan, literature evidence, suggested people (with sources, labelled as suggestions), RFP draft, private talent slot. |
| Decisions | `#/decisions` | Activity timeline of decisions in this thesis, past theses, exports (JSON, CSV, per session). |
| Evaluation | `#/evaluation` | Back-test with rates and intervals, overrides, blind set for grantmakers, chat-model comparison. |
| Data and connections | `#/data` | Developer area: each `/api/v1/*` endpoint as an integration point with a copyable request and a live response; private upload slots ("your data · local"); connection cards showing honestly what is and is not connected. |

Global: command palette (Ctrl/Cmd K) for screens, opportunities and actions; system status folded into the sidebar foot; toasts for actions; skeletons while loading.

## Type

- Interface: **Inter Variable**, base 14px/20px, tabular figures (`tnum`) on every number and table.
- Funder's words: **Source Serif 4 Variable, italic**. Used for nothing else, so it reads as "this is what you said". A phrase a threat-model match rests on is set this way only if the funder actually wrote it; a library keyword matched loosely is plain text in a dashed outline (`.tool-kw`), with screen-reader text saying it is not their exact words.
- Code and API: **JetBrains Mono Variable**, 12.5px.
- Scale: 11 (overline, caps +0.06em) · 12 (meta) · 13 (table, secondary) · 14 (body) · 16 (section title) · 20 (page title) · 28 (KPI figure) · 32 (hero).
- Weights: 400 body, 500 labels and table heads, 600 titles and figures.

## Colour tokens

One accent (cobalt). Status colours are reserved for gate and claim statuses.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f4f5f7` | `#0d1015` | canvas |
| `--surface` | `#ffffff` | `#151920` | cards, tables, sidebar |
| `--surface-2` | `#f8f9fb` | `#1a1f27` | table heads, insets |
| `--line` | `#e2e5ea` | `#262c36` | hairlines |
| `--ink` | `#151821` | `#e8ebf0` | primary text |
| `--ink-2` | `#3d4350` | `#bcc3cf` | secondary text |
| `--muted` | `#5f6673` | `#8f98a7` | meta (AA on surface) |
| `--accent` | `#3346d3` | `#8291ff` | primary actions, focus, links, the funder's-words rule |
| `--pass` / `--verified` | `#157a3a` on `#e6f4eb` | `#5cc98a` on `#0f2619` | gate passed, verified |
| `--fail` / `--contradicted` | `#b4232a` on `#fcebea` | `#ff8a8a` on `#2e1517` | gate failed, contradicted |
| `--warn` / `--claimed` | `#8f5200` on `#fdf1dc` | `#f1b860` on `#2a1f0e` | claimed by applicant, partly supported, fallback |
| `--research` | `#0a6a7b` on `#e1f2f5` | `#5bc8da` on `#0e2529` | supported by tool research |
| `--neutral` | `#59606d` on `#eef0f3` | `#a0a8b6` on `#1e242d` | not found, could not check, n/a |
| `--private` | `#6a3ec2` on `#f1ebfd` | `#b89cff` on `#22193a` | your data · local |

## Spacing and shape

4px base: 4, 8, 12, 16, 20, 24, 32, 48. Page gutter 32 (16 on phones). Radius 6 for controls, 10 for cards. Hairline borders, one soft shadow for raised layers (palette, toasts, drawers). Sidebar 240px; collapses to a top bar with a menu button under 900px.

## Components

App shell (sidebar, top bar, status foot) · page header (title, description, actions) · KPI tile (figure, label, delta line, link) · card · data table (sticky head, sortable, tabular numerals, row hover, keyboard row focus) · saved-view tabs · filter chips and selects · badge (status colours only) · gate check list · fit meter (separate from gate, never merged) · claims table · quote (funder's words) · inference block (dashed, labelled "Tool inference") · stepper · crux card (standard view, source, crux question) · lock card (first read) · timeline · code block with copy · endpoint card with "Send request" · upload slot · command palette · toast · skeleton · empty state · drawer for the research wait · library keyword chip (dashed, muted; not the funder's words) · "Not marked by you" badge (a threat model stored as unmarked, as an API caller can leave it, which still counts in fit) · "Fit rests on this" marker on the path the fit score uses · "No verified record" note under a gate pass with no platform record.

## Three moments that should make the viewer sit up

1. **The thesis panel filling in.** As the persona answers, each sentence lands in the right-hand panel in serif italic under its heading, the matched threat models appear as labelled inferences, and the crux card pushes back with the named source and a link.
2. **One opportunity, fully accounted for.** Opening a pipeline row: gate verdict and every check with its reason first, fit and its paths beside it, then every claim in a table with its status badge and source link.
3. **The Overview after the lock.** The first read locks with a visible state change, and the home screen turns into this funder's pipeline: 311 open → 148 close → 117 pass the gate → 15 shortlisted, asks against the budget, split by their threat models.
