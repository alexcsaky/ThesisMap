# Version C1: Atlas (the map is the product)

Branch: `claude/overnight-c1-atlas`

## Direction

In every other version the beliefs-to-options map is one panel among many. Here it is the whole product. The screen is a canvas. The funder's own words sit on the left; as they answer, threat models, the steps in each argument and finally real funding options grow out of those words across the canvas. Everything else in the product (the conversation, the pushback, the evidence, the decisions) happens on or beside the map, never on a separate page that takes it away.

This is the free-flowing version: you have licence to rethink the interface from first principles. The test is whether someone watching over the funder's shoulder understands, without explanation, how this person's beliefs lead to these grants, and where the argument is thin. References for the feeling, not for copying: a well-drawn transit map, a Sankey or river diagram, the calm of a good mapping app, tech trees, the precision of a scientific figure.

## What to build

- **The canvas**: pan and zoom (pointer, trackpad, touch and keyboard), a sensible fitted view at every stage, a minimap or breadcrumb when zoomed in. Four bands, left to right: the funder's words (verbatim, never paraphrased or truncated with different words), threat models, the steps of each argument, funding options. Links carry meaning: weight for fit, and a clear visual distinction between a path through options that pass the quality gate and one that does not. Anything the tool inferred is labelled "Tool inference" and drawn differently from what the funder said.
- **The conversation on the map**: the question appears docked to the canvas, not on a separate chat page. Each answer visibly lands on the map as a node in the funder's words, and the map responds: a threat model lights up, steps unfold. Building the map is the conversation.
- **Pushback as a fork**: at a crux, the map shows the standard view and the funder's view as two routes, with who argues the standard view and the link. Their choice redraws what is downstream. Let them flip a crux later and watch the map re-flow, using the portfolio's existing crux-flip analysis.
- **The first read** is asked before any option appears on the canvas, and is visibly sealed. When the options arrive, the funder's first read is marked on the map against the tool's.
- **Options as places**: an option node shows at a glance whether it passes the gate, how strongly it fits and how much of what it claims is verified. Opening one brings up a side sheet without leaving the map: gate result first with every check and reason, then fit with its paths highlighted on the canvas, then each claim with its status and source link, research, reliability, and the decision controls. Gate and fit are never merged into one mark.
- **The fallback**: when nothing that fits passes the gate, the closest fits appear with the warning kept prominent.
- **Lenses**: the same canvas viewed by money (node size by ask, the proposed allocation flowing along the paths against the budget), by evidence (how much is verified against merely claimed), by gaps (steps in the funder's argument where no good option exists, shown as visibly empty ground with the gap plan and suggested people, labelled as suggestions), and by decisions (what has been funded, passed or parked).
- **A list is still needed**: a ranked shortlist drawer synchronised with the canvas in both directions, so nothing is reachable only by hunting around a map. It is also the main way in on a phone, where the canvas becomes a guided, vertical version of the same structure.
- **Data and connections, decision log, evaluation**: reachable from a quiet rail, finished to the same standard, each tied back to the map where it can be (for example, private uploads appear on the canvas with the "your data · local" badge).

## Engineering notes

- SVG is the default for the canvas so text stays crisp, selectable and accessible; at a few hundred nodes it performs well if you transform one group for pan and zoom and avoid re-rendering on every frame. Lay the graph out deterministically, with stable positions, so the map does not jump when data arrives. Animate changes so the eye can follow what moved and why.
- Every node is reachable and operable by keyboard, with a visible focus ring and a text equivalent.
- Get the fitted, non-interactive rendering right before adding pan and zoom. A beautiful still map with simple interaction beats an ambitious canvas that feels fragile.

## Feel

Cartographic. A quiet ground, fine lines, a small and deliberate palette in which colour encodes something (threat model, status), and typography that would suit an atlas: a characterful face for the funder's words, a precise sans for labels. The dark theme should feel like a night map, not an inverted page.

## The three moments to land

1. The first answer landing on the canvas in the funder's own words, and the map beginning to grow from it.
2. A crux fork: the standard view against theirs, with the source, and the map redrawing when they choose.
3. The reveal after the first read is sealed: real, open funding options arriving at the end of the paths, with the gate result visible on each.
