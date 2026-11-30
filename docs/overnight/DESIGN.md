# C1 Atlas: design

## Point of view

The map is the product: a funder's own sentences sit on the left of one calm canvas, and threat models, the steps of each argument and finally real funding options grow out of those sentences as the conversation goes on. Everything else (the questions, the pushback, the evidence, the decisions) happens on or beside that map, so anyone watching can trace how this person's beliefs lead to these grants and see where the argument is thin.

## Information architecture

One screen. Nothing replaces the canvas; everything else docks to it or slides over part of it.

| Place | What it is for |
|---|---|
| **Canvas** (centre, full bleed) | Four bands, left to right: *Your words* (verbatim cards), *Threat models* (each a coloured line, like a transit line), *Steps in each argument* (stations on that line; a disputed step forks into the standard route and the funder's route), *Funding options* (places at the end of the routes). Pan and zoom by pointer, trackpad, touch and keyboard; fitted view at every stage; minimap when zoomed in. |
| **Question dock** (bottom right, over the sealed options band) | The conversation. One question at a time, with its chips and a text box; the crux fork, the template marks, the summary and the sealed first read all happen here. It sits on the ground where options will arrive, and steps aside once results are in (the transcript stays one click away in the top bar). |
| **Top bar** | Brand, lenses (Routes, Money, Evidence, Gaps, Decisions), budget meter, Transcript, Shortlist. The route of the conversation (a station per stage) heads the dock. |
| **Route strip** (foot of the map) | When an option is selected, its whole chain in one line: the funder's exact phrases → threat model → step and their stance → kind of work and the listing's matching words → gate → option and fit. |
| **Right panel** | Either the ranked **shortlist** (synchronised with the canvas both ways) or a **sheet** for whatever is selected: option (gate first, then fit with its paths lit on the canvas, then claims, research, reliability, decision), threat model, step (the crux, the funder's words, "what if I am wrong" preview), a word card, a gap, the first read. |
| **Quiet rail** (far left) | Map, Decision log, Your data & connections, Evaluation; New session, Demo persona, theme. Rail panels slide over the left part of the canvas, never replacing it. |
| **Phone** (760 px wide or narrower) | The canvas becomes a guided vertical atlas of the same structure (words, threat models with their stations, options), the dock is a bottom sheet and sheets go full screen. |

## Type

- **Newsreader** (variable, with italics) only for the funder's own words (and the wordmark): it reads like a quoted passage in an atlas, and because nothing else uses it, serif always means "you said this". Word cards 16.5/23.
- **Inter** (variable) for everything the tool or an applicant says: labels, questions, headings, numbers and controls. Tabular figures for money and scores.
- Scale: 11 (letter-spaced small capitals for band and section labels), 12.5, 14, 16, 20, 28.

## Colour

Colour encodes something or is not used. Threat models each get a line colour; status gets its own small set. The ground is quiet.

| Token | Day chart (light) | Night chart (dark) |
|---|---|---|
| ground | `#F3F0E8` | `#0C131B` |
| band (alternate ground) | `#ECE8DE` | `#101923` |
| surface (cards, panels) | `#FCFBF7` | `#152029` |
| ink | `#1A1E23` | `#E7EAEE` |
| ink-2 | `#474E57` | `#AEB8C4` |
| ink-3 (tertiary, AA on ground) | `#5F6670` | `#8B98A8` |
| line / line-strong | `#D5CFC1` / `#A39C8C` | `#24313D` / `#3B4B5B` |
| pass | `#1E6A4C` | `#5CC896` |
| fail | `#A13A1E` | `#F2906F` |
| unknown | `#8A6100` | `#E3BC55` |
| focus | `#2457D6` | `#8DB1FF` |

Threat-model lines (light / dark): blue `#2F5D8A`/`#79A9DB`, violet `#7B4C9C`/`#B892DA`, teal `#1D7471`/`#56BDB6`, ochre `#9A6E0E`/`#D9B24E`, rose `#A43C69`/`#E384AE`, indigo `#4A578C`/`#97A3E4`; the funder's own chain is graphite `#3E4852`/`#B9C2CC`.

The night chart is a deep blue-black ground with the lines brightened, not an inverted page.

## Spacing and shape

4-point grid: 4, 8, 12, 16, 24, 32, 48. Radii 6 (controls), 10 (cards, panels). Hairlines 1 px; transit lines 4 px; links 1 to 6 px by fit. Shadows only on things that float over the map (dock, panels).

## Encodings on the canvas

- **Said vs inferred**: the funder's words are solid cards in Newsreader. Anything the tool inferred (candidate threat models, read stances, fit) is drawn dashed or in the sans and carries "Tool inference".
- **Gate vs fit, never merged**: an option's gate is its marker (filled disc with a tick = passes; hollow dashed ring with a cross = fails). Fit is the weight of the link and a separate small bar. Paths into gate-failing options are dashed.
- **Evidence**: a three-part meter on each option: verified platform records, claims supported by tool research, claims only claimed by the applicant.
- **Disputed steps** fork: the standard route continues as a thin dotted lane; the funder's route jogs off it.
- **Empty ground**: gaps are hatched places in the options band, where no gate-passing option exists.

## Components

Rail, top bar, stage route, lens switcher, budget meter, canvas (bands, band headers, word card, threat-model station, step station, fork, option place, gap ground, sealed first read, links), zoom controls, minimap, question dock (question, crux fork, template marks, summary, seal), right panel (shortlist, sheets), rail panels (log, data, evaluation), badges (verified, claimed by applicant, tool-research verdicts, your data · local), toasts.

## The three moments

1. **The first answer lands.** The funder presses Enter and their sentence settles onto the left of the canvas in their own words, in serif; the camera eases to it. After the next answer, threat-model candidates light up with the exact phrases they rest on.
2. **The crux fork.** At a crux, the step splits into two routes on the map, the standard view (with who argues it, linked) and the funder's. Their answer makes one route solid and redraws what is downstream. After results, "What if I am wrong?" flips it and the options re-flow, re-ranked by the engine.
3. **The reveal.** The first read is sealed with a visible lock; only then do real, open funding options arrive at the ends of the routes, each wearing its gate result, with the funder's first read marked against the tool's.
