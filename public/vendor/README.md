# Vendored assets

Everything the interface needs is served from this origin: no CDN, no remote fonts.

| Asset | Files | Source | Licence |
|---|---|---|---|
| Source Serif 4 (variable, optical size and weight axes), roman and italic, Latin and Latin Extended subsets | `fonts/source-serif-4-*.woff2` | `npm pack @fontsource-variable/source-serif-4@5.3.1` | SIL Open Font License 1.1, `fonts/LICENSE-source-serif-4.txt` |
| Inter (variable, optical size and weight axes), roman (Latin, Latin Extended) and italic (Latin) | `fonts/inter-*.woff2` | `npm pack @fontsource-variable/inter@5.3.0` | SIL Open Font License 1.1, `fonts/LICENSE-inter.txt` |

No JavaScript libraries are vendored: bars, meters and the mandate map are drawn with plain HTML, CSS and inline SVG in the view modules under `public/js/views/`.
