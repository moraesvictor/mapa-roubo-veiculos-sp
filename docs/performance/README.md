# Performance baseline

Measured on 2026-12-15 (commit `7e40fb4`) **before any performance work**, so later changes can be compared against it with the same script. Raw numbers: [`baseline.json`](baseline.json).

## Map loading and main-thread work (2026-12-16)

Card "Lazy load do mapa e code splitting por rota". Both sides measured the same day with `pnpm medir` (same method and machine as below): "before" is `main` at `44be573` ([`before-lazy-load.json`](before-lazy-load.json)), "after" is this change ([`after-lazy-load.json`](after-lazy-load.json)). The baseline below (`7e40fb4`, 2026-12-15) is kept as is.

What changed:

- The selection and keyboard-cursor outlines (four line layers) used to run over all 1,186 hexagons with feature-state opacity, so every outline was tessellated and drawn four extra times at opacity 0. They now read a small geojson source that only holds the selected and focused areas.
- The MapLibre chunk starts downloading right after the map page first renders, in parallel with the API calls, instead of after the geometry response. The shell (search, filters, summary, legend, "Ver como tabela") is on screen while the map code is still downloading; the map was already a separate chunk.
- Route-level code splitting of the small pages was tried and dropped: it saved 4.6 KiB (Brotli) of initial JS and cost about 0.8 s of LCP on every lazy page (`/lugar/tabela`, `/meu-veiculo`, `/ranking`, `/sobre` went from 1.56 s to 2.35 s, Performance 99 → 97) because of the extra request after the entry chunk.

| `/lugar` | Before (`44be573`) | After (`6c933f9`) |
| --- | --- | --- |
| Performance | 70 (69–72) | 73 (64–73) |
| TBT | 4100 ms (1702 ms–5610 ms) | 1554 ms (1518 ms–1563 ms) |
| LCP | 1.58 s (0.76 s–1.66 s) | 1.57 s (1.56 s–2.72 s) |
| FCP | 1.58 s (0.76 s–1.66 s) | 1.57 s (1.56 s–2.72 s) |
| Speed Index | 2.69 s (2.29 s–3.25 s) | 2.29 s (2.27 s–4.29 s) |
| Map ready (applied slow 4G + 4× CPU) | 10.52 s (10.49 s–10.59 s) | 9.82 s (9.78 s–9.87 s) |
| JS, initial (Brotli) | 124.0 KiB | 124.0 KiB |

Other pages (before → after):

| Page | Performance | LCP | TBT |
| --- | --- | --- | --- |
| `/` | 100 (99–100) → 99 (99–100) | 0.76 s (0.75 s–1.58 s) → 1.56 s (0.75 s–1.57 s) | 0 ms (0 ms–12 ms) → 2 ms (0 ms–16 ms) |
| `/lugar/tabela` | 99 (99–100) → 99 (99–100) | 1.56 s (0.75 s–1.57 s) → 1.56 s (0.75 s–1.57 s) | 5 ms (0 ms–9 ms) → 4 ms (0 ms–10 ms) |
| `/meu-veiculo` | 99 (99–100) → 99 (99–99) | 1.55 s (0.75 s–1.57 s) → 1.56 s (1.55 s–1.57 s) | 0 ms (0 ms–8 ms) → 7 ms (0 ms–10 ms) |
| `/ranking` | 99 (99–100) → 99 (99–100) | 1.56 s (0.75 s–1.56 s) → 1.55 s (0.75 s–1.56 s) | 6 ms (0 ms–6 ms) → 0 ms (0 ms–5 ms) |
| `/sobre` | 99 (99–99) → 99 (99–99) | 1.95 s (1.95 s–1.95 s) → 1.95 s (1.95 s–1.95 s) | 7 ms (0 ms–20 ms) → 0 ms (0 ms–11 ms) |

The `/lugar` TBT before is bimodal (samples 1.7–5.6 s); after it is stable around 1.55 s. The remaining long tasks are MapLibre's first render of the base map and zones, which in headless Chrome runs on software WebGL. LCP/FCP values of 0.75 s vs 1.56 s on the other pages are Lantern switching between two estimates from run to run, not a change.

## How to reproduce

```bash
pnpm medir
```

It builds every package, serves the production build of the web app on port 4280 with `/api` proxied to the real BFF on port 3280 (full `data/tmp/pipeline/mapa.duckdb`), runs Lighthouse 5 times per page and the map-ready measurement 5 times, stops every server and writes `docs/performance/<label>.json`. Only the `baseline` label rewrites this page. HTML reports go to `data/tmp/performance/<label>-<timestamp>/` (git-ignored).

| Variable | Default | What it does |
|---|---|---|
| `MEDIR_ROTULO` | `baseline` | Label of the output file, e.g. `MEDIR_ROTULO=after-lazy-load pnpm medir` |
| `MEDIR_EXECUCOES` | `5` | Runs per page |
| `MEDIR_RELATORIOS` | `data/tmp/performance` | Where the HTML reports go |
| `MEDIR_PORTA_WEB` / `MEDIR_PORTA_BFF` | `4280` / `3280` | Ports |
| `CHROME_PATH` | detected | Chrome binary |

Pass `--sem-build` (`pnpm medir -- --sem-build`) to reuse an existing build.

## Method

- **Build and server.** Production build (`pnpm build`), served by a small static server in `scripts/medir` that sends Brotli (quality 11) or gzip, `Cache-Control: immutable` for hashed assets and falls back to `index.html` for client routes. This mimics a CDN with precompressed assets; the BFF compresses its own JSON.
- **Browser.** Chrome headless (`Chrome/154.0.8037.97`) with a throwaway profile created for the run and deleted afterwards. Lighthouse 13.8.0 as a pinned dev dependency.
- **Profile.** Lighthouse's default mobile config: Moto G Power screen (412×823, DPR 1.75), slow 4G (150 ms RTT, 1.6 Mbps down, 675 kbps up) and 4× CPU slowdown, with Lighthouse's default **simulated** throttling (Lantern).
- **Runs.** 5 cold runs per page (Lighthouse clears cache and storage before each run). Tables show the median and, in parentheses, min–max.
- **Why TBT instead of INP.** INP measures the delay of real user interactions (tap, click, key press), so it only exists in field data. A Lighthouse navigation has no interactions, so it reports Total Blocking Time: the sum of the main-thread time beyond 50 ms in every long task between First Contentful Paint and Time to Interactive. Long tasks are what delay the response to an input, so TBT is the lab proxy that moves with INP; the real INP will need field data (RUM) once the site is public.
- **Map ready.** The app records `performance.measure("mapa-pronto")` from navigation start to the first MapLibre `idle` event after the zone colours are applied on the first load (`apps/web/src/mapa/MapaDeZonas.tsx`; no visual effect). Simulated throttling only rewrites Lighthouse's own metrics, so the user timing it captures is unthrottled. The script therefore loads the map page 5 more times with Puppeteer in a fresh browser context, with the same profile **applied** (DevTools network throttling with the adjusted latency/throughput Lighthouse uses for this mode, 4× CPU) and reads the measure. The unthrottled value seen by Lighthouse is kept in the JSON as `mapaProntoLighthouseMs`.
- **Bundle.** Every `.js`/`.css` in `apps/web/dist/assets`, raw, gzip (level 9) and Brotli (quality 11). "Initial" means referenced by `index.html`; the rest is loaded on demand (route chunks, the MapLibre chunk and its worker).

## Machine

| | |
|---|---|
| CPU | Intel(R) Core(TM) Ultra 7 268V (8 threads) |
| RAM | 31 GB |
| OS | Ubuntu 24.04.5 LTS (kernel 7.0.0-38-generic) |
| Node | v22.23.2 |
| Chrome | Chrome/154.0.8037.97 |
| Lighthouse | 13.8.0 |

## Results by page

Median (min–max) of 5 runs. Scores 0–100.

| Page | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS | FCP | Speed Index |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 99 (98–99) | 100 (100–100) | 100 (96–100) | 100 (100–100) | 1.63 s (1.56 s–1.66 s) | 26 ms (2 ms–123 ms) | 0.000 (0.000–0.000) | 1.63 s (1.56 s–1.66 s) | 1.63 s (1.56 s–2.46 s) |
| `/lugar` | 69 (67–69) | 100 (100–100) | 100 (100–100) | 100 (100–100) | 1.69 s (1.63 s–1.72 s) | 4112 ms (3837 ms–4568 ms) | 0.011 (0.011–0.011) | 1.69 s (1.63 s–1.72 s) | 2.78 s (2.57 s–4.34 s) |
| `/lugar/tabela` | 99 (98–99) | 100 (100–100) | 100 (100–100) | 100 (100–100) | 1.61 s (1.60 s–1.69 s) | 41 ms (2 ms–118 ms) | 0.010 (0.010–0.010) | 1.61 s (1.60 s–1.69 s) | 1.61 s (1.60 s–1.69 s) |
| `/meu-veiculo` | 99 (96–99) | 100 (100–100) | 100 (100–100) | 100 (100–100) | 1.63 s (1.57 s–1.81 s) | 67 ms (8 ms–162 ms) | 0.000 (0.000–0.000) | 1.63 s (1.57 s–1.81 s) | 1.63 s (1.57 s–1.81 s) |
| `/ranking` | 99 (91–99) | 100 (100–100) | 100 (100–100) | 100 (100–100) | 1.63 s (1.56 s–1.85 s) | 53 ms (2 ms–340 ms) | 0.003 (0.003–0.003) | 1.63 s (1.56 s–1.85 s) | 1.63 s (1.56 s–1.85 s) |
| `/sobre` | 98 (97–99) | 100 (100–100) | 100 (100–100) | 100 (100–100) | 2.02 s (1.97 s–2.07 s) | 70 ms (1 ms–138 ms) | 0.000 (0.000–0.000) | 1.64 s (1.59 s–1.68 s) | 1.64 s (1.59 s–1.68 s) |

### Time until the map is ready

| Page | Applied slow 4G + 4× CPU (Puppeteer) | Unthrottled, inside the Lighthouse run |
| --- | --- | --- |
| `/lugar` | 11.64 s (11.53 s–11.79 s) | 2.03 s (1.87 s–4.55 s) |

## Bundle

|  | Raw | gzip | Brotli |
| --- | --- | --- | --- |
| JS, initial | 469.7 KiB | 143.0 KiB | 123.8 KiB |
| CSS, initial | 32.4 KiB | 6.1 KiB | 5.5 KiB |
| JS, total | 2046.7 KiB | 582.0 KiB | 484.3 KiB |
| CSS, total | 104.7 KiB | 16.6 KiB | 14.1 KiB |

<details>
<summary>By chunk (5)</summary>

| Chunk | Initial | Raw | gzip | Brotli |
| --- | --- | --- | --- | --- |
| `assets/MapaDeZonas-DJGQnm-x.js` | no | 1039.1 KiB | 284.7 KiB | 233.5 KiB |
| `assets/maplibre-gl-worker-BZdkatZW.mjs` | no | 537.8 KiB | 154.3 KiB | 127.0 KiB |
| `assets/index-Cn7KkJE-.js` | yes | 469.7 KiB | 143.0 KiB | 123.8 KiB |
| `assets/MapaDeZonas-BedqS_8c.css` | no | 72.3 KiB | 10.5 KiB | 8.6 KiB |
| `assets/index-DE7WC4zO.css` | yes | 32.4 KiB | 6.1 KiB | 5.5 KiB |

</details>

## Biggest opportunities by page

Lighthouse performance audits that failed (score below 0.9) in most runs, ranked by the median estimated saving (the largest of the LCP, FCP and TBT savings Lighthouse estimates), then by bytes.

### `/`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Reduce unused JavaScript (`unused-javascript`) | 300 ms | 77.1 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

### `/lugar`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Minimize main-thread work (`mainthread-work-breakdown`) | 4100 ms | – | 5/5 |
| Reduce JavaScript execution time (`bootup-time`) | 1400 ms | – | 5/5 |
| Reduce unused JavaScript (`unused-javascript`) | 300 ms | 191.5 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

### `/lugar/tabela`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Reduce unused JavaScript (`unused-javascript`) | 300 ms | 75.6 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

### `/meu-veiculo`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Reduce unused JavaScript (`unused-javascript`) | 300 ms | 75.6 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

### `/ranking`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Reduce unused JavaScript (`unused-javascript`) | 300 ms | 75.7 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

### `/sobre`

| Audit | Estimated saving | Bytes | Runs |
| --- | --- | --- | --- |
| Reduce unused JavaScript (`unused-javascript`) | 450 ms | 75.1 KiB | 5/5 |
| Render-blocking requests (`render-blocking-insight`) | 150 ms | – | 5/5 |

## What is noise

Metrics whose spread (max − min) went over 20% of the median in this run:

- `/`: SI 55%
- `/lugar`: SI 64%
- `/meu-veiculo`: TBT 231%
- `/ranking`: TBT 644%, Performance score 91–99
- `/sobre`: TBT 197%

- **Simulated throttling** estimates the slow-4G/4×-CPU timings from an unthrottled load on this machine, so other processes running at the same time shift the numbers; compare runs from the same machine, with nothing heavy running in parallel, and look at the median, not a single run.
- **Base map tiles and style** come from `tiles.openfreemap.org` over the real network. Their latency is outside the project and mostly affects the map pages and the map-ready time.
- **Score differences of a few points** and **CLS below 0.01** are within the run-to-run variation and should not be read as changes.
- **The map-ready time under applied throttling** also depends on WebGL running in software (SwiftShader) in headless Chrome, which is slower than a phone GPU; it is meant for before/after comparison on this machine, not as an absolute value.
