# Data access check

Checked on 29 Nov 2026 by Claude (Claude Code session). Every finding below was read directly from the site or API on that date unless marked otherwise.

## Summary

| Source | Official API? | Auth for reads | What we use | Status in ThesisMap |
|---|---|---|---|---|
| Manifund | Yes, documented at [manifund.org/docs](https://manifund.org/docs) | None | `GET /api/v0/projects` (open proposals), `GET /api/v0/comments` (not yet used) | Ingested |
| grantmaking.ai | Yes, documented at [app.grantmaking.ai/resources/api](https://app.grantmaking.ai/resources/api) | None for public reads (about 30 requests/minute per IP) | `GET /api/v1/funding-asks`, `GET /api/v1/projects/{id}`, `GET /api/v1/projects/{id}/grants`, `GET /api/v1/organizations` | Ingested |
| LessWrong / Alignment Forum | Yes, GraphQL at `https://www.lesswrong.com/graphql` | None | Post metadata for threat-model sources | See `data/library/SOURCES.md` |
| 80,000 Hours | No API | n/a | Links and our own summaries only | See `data/library/SOURCES.md` |
| BlueDot Impact | No API | n/a | Links only (see `data/library/SOURCES.md` for terms) | See `data/library/SOURCES.md` |

## Manifund

**There is a public API.** The docs page says: "Manifund makes all of our data public, for developers and LLMs alike. Our endpoints are open and require no authentication."

- `GET https://manifund.org/api/v0/projects` returns the 100 most recent projects; page backwards with `?before=<created_at of the last item>`.
- Fields per project: `title, id, created_at, creator, slug, blurb, description` (markdown), `stage` (`proposal`, `active`, `not funded`, `complete`), `funding_goal, min_funding, type, profiles {username, full_name}, txns [], bids [], causes [{title, slug}]`.
- Project URL: `https://manifund.org/projects/{slug}`.
- Also documented: `GET /api/v0/comments`, `GET /api/v0/users` (with `name`/`username` filters), and an MCP server at `https://manifund.org/api/mcp` with tools such as `search_projects`, `get_project`, `get_txns`, `recommend_projects`.
- **robots.txt** (`https://manifund.org/robots.txt`): `Allow: /`, `Disallow: /api/`, `Disallow: /_next/`.

**How we reconcile robots with the API.** robots.txt asks crawlers not to index `/api/`. The docs explicitly invite programmatic use of the same endpoints. ThesisMap is not a crawler: it calls the documented endpoints a handful of times per refresh (by default 3 pages, about 300 projects), caches every response with its URL and fetch date, and never follows links. We do not crawl HTML pages. If Manifund prefers otherwise, switching to their MCP server or stopping ingestion is a one-line config change (`config/sources.json`). Listed under Waiting on Alex as a judgement call.

**What is verified and what is claimed (Manifund):**

| Field | Status in ThesisMap | Why |
|---|---|---|
| Title, blurb, description, team, past work | claimed by applicant | Written by the applicant |
| `funding_goal`, `min_funding` | verified as the ask | A platform field: it is what they are asking for, not a claim about the world |
| Donations recorded in `bids`/`txns` | verified (platform record) | Money movements recorded by Manifund |
| Creator profile name | verified (platform account) | Shows who listed it, not who did the work |

## grantmaking.ai

**There is a public API.** The marketing host `grantmaking.ai` redirects to `app.grantmaking.ai`, which hosts both the site and the API. The API reference is written "for AI agents and other programmatic clients".

- Base URL `https://app.grantmaking.ai/api/v1`. Anonymous GETs work for `/organizations`, `/projects`, `/funding-asks`, `/tags`, `/grants` (public grants only) and comment counts. Rate limit about 30 requests per 60 seconds per IP; responses are CDN-cached for up to 5 minutes. A self-serve key (`xg_…`) raises the limit and adds comment contents; we do not need one.
- `GET /funding-asks` is the opportunity list: `title, oneLiner, summary, theoryOfImpact, fundingUse, amountRequested` (minimum), `idealAmount, status, closesAt, project {id, name, orgId}, createdAt`. `meta.total` was 120 on 29 Nov 2026. The live-ask test is `status = "open"` and `closesAt` in the future.
- `GET /projects/{id}`: `websiteUrl, linkedinUrl, trackRecord, teamSize, fundingRaisedToDate, annualBudget, fiscalSponsor, orgId, grantsApiPath`. Most are self-entered.
- `GET /grants` (2,849 public grants, about $1.13bn, on 29 Nov 2026) carries provenance per grant: `funder, recipient, amount, dateAwarded, source` (e.g. `manifund`), `sourceUrl, reporterKind, provenanceLabel`. This is the best public track-record signal available.
- List endpoints clip long text to 2,000 characters; detail endpoints return full text.
- Reviewer-only endpoints (`/applications`, `/evidence`) exist and are out of scope: they need private access.
- **robots.txt** (`https://app.grantmaking.ai/robots.txt`): `Allow: /` with `Disallow: /api/, /auth/, /login, /profile, /profiles, /settings, /apply, /list/project, /list/organization, /funders, /programs`. Same reasoning as Manifund: the API docs explicitly address programmatic clients; we stay well under the documented rate limit and cache everything.
- **Licence:** the site footer states content is released under CC BY-SA. No separate terms-of-use page was found (`/terms` returns 404). We store short summaries, structured fields and links, with attribution to the source URL.
- The public pages (`/actively-fundraising`, `/database`) embed the same records (Next.js flight data), including endorsements and the original import source (for example "From Apart Research's AI Control Hackathon 2026"). We use the API, not the pages.

**What is verified and what is claimed (grantmaking.ai):**

| Field | Status | Why |
|---|---|---|
| Summary, theory of impact, track record, team size, funding raised to date | claimed by applicant | Self-entered |
| `amountRequested`, `idealAmount` | verified as the ask | Platform fields |
| A grant in `/grants` with a `source` and `sourceUrl` from a funder or platform | verified (third-party record, via grantmaking.ai) | Recorded from the funder's or platform's public data, with a link to check |
| A grant whose `reporterKind` marks it self-reported | claimed by applicant | Self-reported |
| Endorsements | verified that the endorsement exists; the endorser's view is their opinion | Platform record |

## Overlap and deduplication

grantmaking.ai imports from Manifund and from Apart Research hackathons. The same project can appear in both. ThesisMap merges records whose normalised titles match, or whose grantmaking.ai record links to the Manifund URL, and keeps both source links.

## What we do not have

- Private application data from either platform (reviewer endpoints, private comments, private grant amounts).
- Any applicant data beyond what they chose to publish.
- A verified identity link between a platform account and a real person. A name on a listing is shown as "listed by", never as a verified identity.

## Rules we follow

- Official APIs only; no HTML crawling of either platform.
- Every external response is cached under `data/cache/` with URL, fetch date and HTTP status (`src/cache.js`).
- We store structured fields, short summaries and links. Long applicant text is truncated to an excerpt and labelled "claimed by applicant".
- No credentials in the repo. Neither source needs one for what we use.

## Research sources (added 29 Nov 2026 for the research agents)

All used through official APIs, cached with URL and fetch date, at low request rates.

| Source | Used for | Access notes |
|---|---|---|
| Manifund MCP server (`https://manifund.org/api/mcp`) | Past projects, progress updates and final reports (delivery agent) | Documented on manifund.org/docs as an interface for agents; no key |
| arXiv API (`export.arxiv.org/api/query`) | Paper IDs and title search | Public API; we wait 3.5 s between requests (arXiv asks for 3 s) |
| OpenAlex (`api.openalex.org`) | Title search, recent literature per threat-model step, authors | Free, CC0 data, no key |
| Semantic Scholar Graph API | Title search when `S2_API_KEY` is set | Anonymous use was rate-limited (HTTP 429) from this cloud IP |
| Crossref (`api.crossref.org`) | DOIs | Public API |
| OpenReview API | Conference paper titles | Public API |
| GitHub REST API | Whether a cited repository exists, last push | Blocked from the build container (HTTP 401 via its proxy); works from a normal network; `GITHUB_TOKEN` optional |
| grantmaking.ai `/grants` | Prior funding, budget comparables, gap checks | As above |
| Pages cited in applications | Whether a cited link resolves | One GET per link, only when the site's robots.txt allows the path |
