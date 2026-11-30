# Vendored assets

Everything here is served same-origin so the app works offline and behind HTTP Basic auth. No CDN.

| Asset | Files | Source | Licence |
|---|---|---|---|
| Inter Variable (interface typeface) | `fonts/inter-{latin,latin-ext,vietnamese}-wght-normal.woff2` | `npm pack @fontsource-variable/inter@5.3.0` | SIL Open Font License 1.1 (`fonts/LICENSE-inter.txt`) |
| JetBrains Mono Variable (code, API examples) | `fonts/jetbrains-mono-{latin,latin-ext}-wght-normal.woff2` | `npm pack @fontsource-variable/jetbrains-mono@5.3.0` | SIL Open Font License 1.1 (`fonts/LICENSE-jetbrains-mono.txt`) |
| Source Serif 4 Variable, italic (the funder's own words) | `fonts/source-serif-4-{latin,latin-ext,vietnamese}-wght-italic.woff2` | `npm pack @fontsource-variable/source-serif-4@5.3.1` | SIL Open Font License 1.1 (`fonts/LICENSE-source-serif-4.txt`) |

`fonts.css` holds the `@font-face` rules, copied from each package's CSS with the file paths rewritten.
