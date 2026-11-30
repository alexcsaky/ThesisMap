# Vendored assets

Everything the interface loads is served from this server: no CDN scripts and no remote fonts. The hosted app sits behind HTTP Basic auth and the demo may run on poor wifi.

| Asset | Files | Version | Licence | How it was obtained |
|---|---|---|---|---|
| Source Serif 4 (variable, optical sizes) | `fonts/source-serif-4-{latin,latin-ext,vietnamese}-opsz-{normal,italic}.woff2` | @fontsource-variable/source-serif-4 5.3.1 | SIL Open Font License 1.1 (`fonts/LICENSE-source-serif-4.txt`) | `npm pack @fontsource-variable/source-serif-4` |
| IBM Plex Sans (variable weight) | `fonts/ibm-plex-sans-{latin,latin-ext}-wght-{normal,italic}.woff2` | @fontsource-variable/ibm-plex-sans 5.3.0 | SIL Open Font License 1.1 (`fonts/LICENSE-ibm-plex-sans.txt`) | `npm pack @fontsource-variable/ibm-plex-sans` |
| IBM Plex Mono | `fonts/ibm-plex-mono-latin-{400,500}-normal.woff2` | @fontsource/ibm-plex-mono 5.3.0 | SIL Open Font License 1.1 (`fonts/LICENSE-ibm-plex-mono.txt`) | `npm pack @fontsource/ibm-plex-mono` |

The `@font-face` rules are in `public/css/fonts.css`. Only the Latin, Latin Extended (and, for the serif, Vietnamese) subsets are included, which covers every listing in the current data; other scripts fall back to system fonts.
