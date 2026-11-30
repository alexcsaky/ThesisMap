# Vendored assets

Everything the front end needs is served from this server, so the app works behind HTTP Basic auth and offline. No CDN, no remote fonts.

| Asset | Files | Source | Licence |
|---|---|---|---|
| Inter (variable, weights 100 to 900) | `fonts/inter-latin-wght-normal.woff2`, `fonts/inter-latin-ext-wght-normal.woff2` | `npm pack @fontsource-variable/inter@5.3.0` | SIL Open Font License 1.1, `fonts/LICENSE-Inter.txt` |
| Newsreader (variable, optical size and weight, upright and italic) | `fonts/newsreader-latin{,-ext}-opsz-{normal,italic}.woff2` | `npm pack @fontsource-variable/newsreader@5.3.0` | SIL Open Font License 1.1, `fonts/LICENSE-Newsreader.txt` |

Newsreader sets the funder's own words; Inter sets every label, number and control. The `@font-face` rules are at the top of `public/styles.css`. Files under `/vendor/` are served with a one-day cache header.
