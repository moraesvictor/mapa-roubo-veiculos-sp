# Vehicle theft map — São Paulo

[Português](README.pt-BR.md)

An interactive map of car and motorcycle robberies and thefts in the city of São Paulo, built from the public open data of the São Paulo State Public Security Department (SSP-SP).

**Live demo: https://mapa-roubo-veiculos-sp.moraesvictorgk.workers.dev**

> The API runs on a free plan that sleeps after 15 minutes without visits. The first visitor sees the map from a static copy, with a notice, while the API wakes up (about 1 minute).

![Map of São Paulo with significant concentration zones highlighted](docs/img/map.png)

## The problem

SSP-SP publishes every reported vehicle robbery and theft in the state as large spreadsheets (hundreds of thousands of rows a year). The data is public, but hard to read: there is no map, the same incident shows up more than once, car models are free text full of typos, and the files carry personal details such as plates and street numbers.

This project turns those spreadsheets into three answers for someone who lives in or drives through São Paulo:

1. **Where and when** do more incidents get reported? A map of statistically significant concentration zones, filterable by vehicle, robbery or theft, time of day and weekday or weekend.
2. **Is my vehicle model targeted?** A model search and a ranking of the most reported model families.
3. **Is it getting better or worse?** Model results and the ranking are compared with the previous 12 months.

### Honest about the data

The app says what the numbers can and cannot tell you, on every screen:

- Many thefts are never reported, so counts are below reality.
- Busier places and more common models have more records. A high count is not, on its own, higher risk.
- Locations are approximate: each record falls into an area about 1 km across, never an exact point.
- Anything with fewer than 5 records is shown as "fewer than 5", never as an exact number.

| Area detail | Accessible table | My vehicle |
|---|---|---|
| ![Area detail panel with counts by time of day](docs/img/area-detail.png) | ![Table alternative to the map](docs/img/table.png) | ![Model search result with the year-over-year change](docs/img/my-vehicle.png) |

![Keyboard navigation on the map](docs/img/keyboard-navigation.gif)

## Key technical decisions

Each decision was tested in a spike before it was adopted. The spikes, with code and measurements, are in [`spikes/`](spikes).

| Decision | Why |
|---|---|
| **H3 hexagons at resolution 8** (cells about 1 km across) | Coarse enough to never reveal an exact address and to keep only 1.8% of records hidden by the k = 5 rule; fine enough to tell neighbourhoods apart. Resolution 9 (about 350 m) hid 32% of records; resolution 7 cells are about 2.5 km across. Zones are cells that are significant by Getis-Ord Gi\* after Benjamini–Hochberg FDR correction (q = 0.05). ([spike](spikes/hotspot/README.md)) |
| **k-anonymity, k = 5: "fewer than 5"** | Any cell, model or period with fewer than 5 records is reported as "fewer than 5" instead of a number, so a single incident can never be singled out. The rule lives in `packages/core` (`K_MINIMO`) and is applied by the pipeline and the BFF alike. |
| **DuckDB inside the BFF** | The pipeline writes one read-only `mapa.duckdb` file that ships with the BFF. No database server to run or pay for; the queries the app needs answer in single-digit milliseconds at the median. Parquet stays as the open export. ([spike](spikes/storage/README.md)) |
| **One zod contract in `packages/core`** | Request and response schemas are written once in zod. The BFF validates with them and generates its OpenAPI 3.1 document from them (Hono + `@hono/zod-openapi`); the web app parses responses with the same schemas. A breaking change fails typecheck on both sides. ([spike](spikes/bff-stack/README.md)) |
| **Monthly batch pipeline** | SSP-SP updates the data monthly, so a batch fits: download, extract, precompute the zones for all 837 filter combinations, and publish a new DuckDB release. The BFF only reads. The pipeline is Node + TypeScript, streaming the XLSX (`yauzl` + `saxes`): the fastest of the three readers tested (6.6 s for a year of data, against 11.6 s for `exceljs` and 16.6 s for Python). ([spike](spikes/pipeline-runtime/README.md)) |
| **Local geocoding + ViaCEP** | Street and neighbourhood search runs in the browser over a static index built from OpenStreetMap, so the typed address never leaves the device. For a ZIP code (CEP), the BFF asks ViaCEP for the street name and neither logs nor stores the CEP. Public geocoders forbid autocomplete or send the address to a third party. ([spike](spikes/geocoding/README.md)) |
| **Privacy by allow-list** | The pipeline keeps only an allow-list of fields and drops plates, street numbers, ZIP codes, police report numbers and exact coordinates before writing anything. Raw spreadsheets are never committed. |
| **HTTP cache with strong ETags** | Data only changes when the monthly pipeline runs, so every response is a pure function of data version, route and normalised query. Strong ETags, `304` before any DuckDB query, `s-maxage` and `stale-if-error` let a CDN absorb traffic and survive a BFF outage. ([details](docs/bff/cache-e-resiliencia.md)) |
| **Contrast and colour blindness tested in CI** | Every colour pair is checked against WCAG 2.2 contrast, and the map scale is simulated under protanopia, deuteranopia, tritanopia and achromatopsia (each step at least ΔE00 5 apart). The checks run in `pnpm test` and fail the build. ([report](docs/acessibilidade/cores.md)) |
| **MapLibre GL only** | Hexagons as a GeoJSON fill layer. deck.gl added 69% more JavaScript and dropped to 2.6 FPS on a software GPU (a proxy for weak phones), against 13.7 for MapLibre alone. ([spike](spikes/map-library/README.md)) |

### Accessibility is a requirement, not a polish step

- **A table alternative to the map**: every area on the map is also listed in a table (`/lugar/tabela`), so the map is never the only way to get the data.
- **Keyboard navigation on the map**: arrows move a cursor between areas with data, Enter selects, Esc returns to the summary. Details below.
- **axe on every Storybook story**: a test renders every story of the component catalog and fails on any axe violation; page tests run axe too.
- ESLint runs `jsx-a11y` in strict mode.
- Colour contrast and colour-blind safety of the palette are checked on every test run ([report](docs/acessibilidade/cores.md)).
- Lighthouse accessibility score: 100 on every page ([performance baseline](docs/performance/README.md)).

![Component catalog with the accessibility panel](docs/img/storybook-a11y.png)

## Architecture

```mermaid
flowchart LR
  ssp[("SSP-SP open data<br/>XLSX, monthly")]
  osm[("OpenStreetMap<br/>Overpass")]
  viacep[("ViaCEP")]

  subgraph pipeline["apps/pipeline (monthly batch)"]
    baixar["baixar<br/>download spreadsheets"]
    extrair["extrair<br/>allow-list, dedupe, H3,<br/>model families, Gi* zones"]
    busca["busca<br/>street search index"]
  end

  duckdb[("mapa.duckdb<br/>read-only release")]
  shards[("static search shards")]

  subgraph bff["apps/bff (Hono)"]
    api["typed API<br/>OpenAPI 3.1, /metrics"]
  end

  subgraph web["apps/web (Vite + React)"]
    ui["map, table, model search,<br/>in-browser street search"]
  end

  core["packages/core<br/>domain rules, k = 5, zod contract"]

  ssp --> baixar --> extrair --> duckdb --> api
  osm --> busca --> shards --> ui
  osm --> extrair
  ui -- "/api" --> api
  api -- "CEP only" --> viacep
  core -.-> pipeline
  core -.-> bff
  core -.-> web
```

## Hosting

Everything runs on free plans:

| Part | Where | How it gets there |
|---|---|---|
| Web app + static copy of the map responses | Cloudflare Workers static assets | [`web-cloudflare.yml`](.github/workflows/web-cloudflare.yml) on every push to `main` that touches the front ([docs](docs/deploy/front-cloudflare.md)) |
| BFF | Render free web service (Docker), `https://mapa-bff.onrender.com` | [`render.yaml`](render.yaml) Blueprint, auto-deploy after CI passes ([docs](docs/deploy/bff-render.md)) |
| `mapa.duckdb` and the street search index | Release of a private data repository | Downloaded at build time with a read-only token; never served as a file |

The database stays private because the app promises to hide counts below 5: only aggregated API responses leave it.

## Running locally

Requirements: Node 22 (see `.nvmrc`) and pnpm through Corepack.

```bash
nvm use
corepack enable
pnpm install
```

The app needs data produced by the pipeline. Run it once (downloads are a few hundred MB and land in the git-ignored `data/`):

```bash
pnpm --filter @mapa/pipeline baixar       # last 3 years of SSP-SP spreadsheets into data/raw/
pnpm --filter @mapa/pipeline osm:baixar   # SP streets and neighbourhoods from OpenStreetMap into data/tmp/osm/
pnpm --filter @mapa/pipeline busca        # street search index into data/tmp/pipeline/publico/busca/
pnpm --filter @mapa/pipeline extrair      # records, zones and mapa.duckdb into data/tmp/pipeline/
```

Then start the web app and the BFF:

```bash
pnpm dev
```

- Web: http://localhost:5173
- BFF readiness: http://localhost:3001/healthz (ready once `data/tmp/pipeline/mapa.duckdb` is open; set `DADOS` to use another file. Until then data routes answer 503 and the file is checked again every minute)
- API docs (OpenAPI 3.1): http://localhost:3001/openapi.json
- Metrics (Prometheus text format): http://localhost:3001/metrics (off in production unless `METRICS_TOKEN` is set; see [docs/bff/cache-e-resiliencia.md](docs/bff/cache-e-resiliencia.md))

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the web app and the BFF in watch mode (`pnpm dev:web` / `pnpm dev:bff` for one of them) |
| `pnpm lint` | ESLint with TypeScript, React Hooks and jsx-a11y (strict) rules |
| `pnpm typecheck` | Type-checks every package |
| `pnpm test` | Runs every package's tests, including axe checks on the web app and on every catalog story |
| `pnpm build` | Builds every package |
| `pnpm --filter @mapa/core contraste` | Checks WCAG 2.2 contrast of every colour pair in use and the map scale under protanopia, deuteranopia, tritanopia and achromatopsia; writes [docs/acessibilidade/cores.md](docs/acessibilidade/cores.md) and exits 1 on any failure (the same checks run in `pnpm test`) |
| `pnpm medir` | Builds, serves the production build with the real BFF on ports 4280/3280, runs Lighthouse mobile 5× per page plus the map-ready timing, and writes [`docs/performance/`](docs/performance/README.md) (needs Chrome and `data/tmp/pipeline/mapa.duckdb`) |
| `pnpm --filter @mapa/web catalogo` | Component catalog (Storybook) at http://localhost:6006, with the axe panel on every story |
| `pnpm --filter @mapa/web catalogo:build` | Builds the static catalog into `apps/web/storybook-static/` |
| `pnpm --filter @mapa/pipeline baixar` | Downloads the last 3 years of SSP-SP spreadsheets from the official index into `data/raw/` (skips unchanged files by ETag) |
| `pnpm --filter @mapa/pipeline osm:baixar` | Downloads SP streets and neighbourhoods from OpenStreetMap (Overpass) into `data/tmp/osm/` |
| `pnpm --filter @mapa/pipeline busca` | Builds the street/neighbourhood search index (static shards, ODbL) into `data/tmp/pipeline/publico/busca/`, served by the web app |
| `pnpm --filter @mapa/pipeline extrair` | Reads `data/raw/*.xlsx` and writes allow-listed records, metadata and `mapa.duckdb` (records, precomputed zones for the 837 filters, release info) into `data/tmp/pipeline/`. When `data/tmp/osm/` exists, street names are adjusted to the OSM index |
| `pnpm --filter @mapa/pipeline diagnostico:ruas` | Measures how many SSP-SP street names match the OSM street index ([report](docs/diagnosticos/casamento-ruas.md)); `MAPA_DADOS` points to another `data/` folder |
| `pnpm --filter @mapa/pipeline diagnostico:modelos` | Lists rare model families (fewer than 5 records) within edit distance 1–2 of a frequent family (50 or more) of the same brand, with the original SSP-SP texts, for manual review of the typo list; writes nothing |

## Tests and quality

- **Vitest** in every package: domain rules and the zod contract in `packages/core`, extraction, model families and zones in the pipeline, components and pages in the web app.
- **BFF integration tests** build a small synthetic `mapa.duckdb` with the real pipeline loader (`apps/bff/src/teste/fixture.ts`), so CI never needs SSP-SP data.
- **Accessibility**: axe runs on every Storybook story and on the page tests; `jsx-a11y` strict in lint.
- **Performance**: `pnpm medir` runs Lighthouse (mobile, slow 4G, 4× CPU) 5 times per page against the production build. Baseline: performance 98–99 on every page except the map page `/lugar` (69, held back by main-thread work while the map loads), accessibility 100 everywhere ([report](docs/performance/README.md)).
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, typecheck, tests, build and the catalog build on every pull request.
- **Data quality**: the street-name match rate against OpenStreetMap is measured and published ([report](docs/diagnosticos/casamento-ruas.md)); wrong data can be reported through an [issue template](.github/ISSUE_TEMPLATE/problema-no-dado.yml) that asks for no personal data.

### Map keyboard navigation

The map is a single focusable widget (`role="application"`) that comes after the search, filters and summary in the tab order and before the table link.

| Key | What it does |
|---|---|
| Arrows | Move a cursor between areas with data. Each arrow picks the area whose centre is closest to that screen direction (up = north), within 67.5° of it, skipping empty areas up to 6 rings away. Ties go clockwise, so opposite arrows are reversible. |
| Enter / Space | Select the area, same as a click or tap |
| Esc | Move focus back to the summary |
| + / − | Zoom in / out |

The cursor is a dashed dark outline with a white halo (not colour alone), the map recentres when the cursor leaves the viewport, and a polite live region announces the area.

### BFF observability

- One JSON log line per request with `request_id`, method, route pattern (never the URL), status and duration. Query strings, street names, ZIP codes, IPs and user agents are never logged.
- `X-Request-Id` is echoed when valid, otherwise generated, and always returned.
- `http_requests_total{method,route,status}`, `http_request_duration_seconds{method,route}`, `http_not_modified_total{route}` and `bff_cache_lookups_total{cache,result}` at `/metrics`.
- Cache, CDN behaviour, health checks and failure modes: [docs/bff/cache-e-resiliencia.md](docs/bff/cache-e-resiliencia.md).

## Project structure

| Path | What it is |
|---|---|
| `apps/web` | Front-end: Vite + React + TypeScript, MapLibre GL, Storybook catalog |
| `apps/bff` | Backend for frontend: Hono + DuckDB, typed API consumed only by the web app |
| `apps/pipeline` | Monthly batch: downloads and reads the SSP-SP spreadsheets, writes allow-listed records, zones and the DuckDB release |
| `packages/core` | Shared domain types, rules (k = 5, H3 resolution), filters, zod contract and design tokens |
| `scripts/medir` | Reproducible performance measurement (Lighthouse + map-ready timing) |
| `spikes/` | Time-boxed experiments behind each technical decision, with code and results |
| `docs/` | Diagnostics and reports: [street match rate](docs/diagnosticos/casamento-ruas.md), [BFF cache and resilience](docs/bff/cache-e-resiliencia.md), [performance](docs/performance/README.md), [colour accessibility](docs/acessibilidade/cores.md) |
| `data/` | Local data, git-ignored (`raw/` spreadsheets, `tmp/` pipeline output) |

## Data limitations

- **Under-reporting**: only incidents reported to the police are in the data, and many thefts are never reported.
- **Exposure is unknown**: there is no data on how many vehicles of each model circulate, or how much traffic each area has. Counts are records, not risk.
- **Approximate location**: about 5% of records have their location withheld by SSP-SP ("VEDAÇÃO DA DIVULGAÇÃO") and others come without coordinates; those cannot be placed on the map.
- **Free-text models**: models are grouped into families from free text; typos and truncated names still create a few rare families.
- **Duplicates**: the spreadsheets repeat rows of the same police report and vehicle; the pipeline keeps one row per report and vehicle.
- **Coverage**: the city of São Paulo only, robberies and thefts of cars and motorcycles, from the spreadsheets of the last 3 years.

## Roadmap

- Run the pipeline on a monthly schedule instead of by hand.
- Keep improving model family grouping and street matching, measured by the diagnostics.

## Data source and license notes

- Incident data: SSP-SP, "Veículos subtraídos" (https://www.ssp.sp.gov.br/estatistica/consultas).
- Streets and neighbourhoods: © OpenStreetMap contributors, ODbL.
- ZIP code lookup: ViaCEP.

## Credits

- Development: [@moraesvictor](https://github.com/moraesvictor)
- Design and research: to be announced
