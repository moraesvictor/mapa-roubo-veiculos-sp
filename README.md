# Vehicle theft map — São Paulo

Interactive map of car and motorcycle robberies and thefts in the city of São Paulo, built from the public SSP-SP open data. It answers three questions: where and when do more incidents get reported, is my vehicle model targeted, and is it getting better or worse.

> Work in progress. Product decisions live in the project's Notion (Briefing, Discovery and decision log D1–D13).

## Structure

| Path | What it is |
|---|---|
| `apps/web` | Front-end: Vite + React + TypeScript (D9) |
| `apps/bff` | Backend for frontend: typed API consumed only by the web app (D11) |
| `apps/pipeline` | Monthly batch: reads the SSP-SP spreadsheets and writes allow-listed records (D5, D14) |
| `packages/core` | Shared domain types, filters and rules (D10) |
| `scripts/medir` | Reproducible performance measurement (Lighthouse + map-ready timing) |

## Getting started

```bash
nvm use
corepack enable
pnpm install
pnpm dev
```

- Web: http://localhost:5173
- BFF: http://localhost:3001/healthz (ready once `data/tmp/pipeline/mapa.duckdb` is open; run the pipeline first or set `DADOS`. Until then data routes answer 503 and the file is checked again every minute)
- API docs (OpenAPI 3.1): http://localhost:3001/openapi.json
- Metrics (Prometheus text format): http://localhost:3001/metrics

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Runs web and BFF in watch mode |
| `pnpm lint` | ESLint with TypeScript, React Hooks and jsx-a11y (strict) rules |
| `pnpm test` | Runs every package's tests, including axe accessibility checks on the web app and on every catalog story |
| `pnpm typecheck` | Type-checks every package |
| `pnpm build` | Builds every package |
| `pnpm --filter @mapa/core contraste` | Checks WCAG 2.2 contrast of every colour pair in use and the map scale under protanopia, deuteranopia, tritanopia and achromatopsia; writes [docs/acessibilidade/cores.md](docs/acessibilidade/cores.md) and exits 1 on any failure (the same checks run in `pnpm test`) |
| `pnpm medir` | Builds, serves the production build with the real BFF on ports 4280/3280, runs Lighthouse mobile 5× per page plus the map-ready timing, and writes [`docs/performance/`](docs/performance/README.md) (needs Chrome and `data/tmp/pipeline/mapa.duckdb`) |
| `pnpm --filter @mapa/web catalogo` | Component catalog (Storybook) at http://localhost:6006, with the accessibility panel (axe) on every story |
| `pnpm --filter @mapa/web catalogo:build` | Builds the static catalog into `apps/web/storybook-static/` |
| `pnpm --filter @mapa/pipeline baixar` | Downloads the last 3 years of SSP-SP spreadsheets from the official index into `data/raw/` (skips unchanged files by ETag) |
| `pnpm --filter @mapa/pipeline osm:baixar` | Downloads SP streets and neighbourhoods from OpenStreetMap (Overpass) into `data/tmp/osm/` |
| `pnpm --filter @mapa/pipeline busca` | Builds the street/neighbourhood search index (300 static shards, ODbL) into `data/tmp/pipeline/publico/busca/`, served by the web app |
| `pnpm --filter @mapa/pipeline extrair` | Reads `data/raw/*.xlsx` and writes `data/tmp/pipeline/`: allow-listed records, metadata and `mapa.duckdb` (records, precomputed zones for the 837 filters, release info). When `data/tmp/osm/` exists, street names are adjusted to the OSM index ([match rate](docs/diagnosticos/casamento-ruas.md)) |
| `pnpm --filter @mapa/pipeline diagnostico:ruas` | Measures how many SSP-SP street names match the OSM street index, by street type and probable cause, before and after the adjustment; writes `data/tmp/diagnosticos/casamento-ruas.json` (`MAPA_DADOS` points to another `data/` folder) |

## Map keyboard navigation

The map is a single focusable widget (`role="application"`, announced as "mapa") that comes after the search, filters and summary in the tab order and before the table link.

| Key | What it does |
|---|---|
| Arrows | Move a cursor between areas with data. Each arrow picks the area whose centre lies closest to that screen direction (up = north, right = east), within 67.5° of it and at the smallest hexagon ring, skipping empty areas up to 6 rings away. Hexagons have 6 neighbours, so when two are equally close to the arrow the clockwise one wins; this keeps opposite arrows reversible (up then down returns to the same area). |
| Enter / Space | Select the area, same as a click or tap |
| Esc | Move focus back to the summary |
| + / − | Zoom in / out |

The cursor is drawn as a dashed dark outline with a white halo (not colour alone), the map recentres when the cursor leaves the viewport, and a polite live region announces the area using only loaded data (count, concentration zone and, after an address search, its rank by distance to the address).

## BFF observability

- Logs: one JSON line per request on stdout with `time`, `level`, `msg`, `request_id`, `method`, `route` (the route pattern, e.g. `/v1/area/:h3`, never the URL), `status` and `duration_ms`. Query strings, street names, ZIP codes, IPs, user agents and error messages are never logged; unknown paths are logged as `unmatched`.
- `X-Request-Id`: echoed from the client when it is 1–64 characters of `[A-Za-z0-9_-]`, otherwise a new UUID; always returned in the response.
- Metrics: `http_requests_total{method,route,status}`, `http_request_duration_seconds{method,route}` histogram, `http_not_modified_total{route}` and `bff_cache_lookups_total{cache,result}` at `/metrics` (requests to `/metrics` are not counted).
- Cache, CDN behaviour, health checks and failure modes: [docs/bff/cache-e-resiliencia.md](docs/bff/cache-e-resiliencia.md).
- Integration tests build a small synthetic `mapa.duckdb` with the pipeline loader (`apps/bff/src/teste/fixture.ts`), so CI never needs SSP-SP data.

## Data and privacy

Raw SSP-SP spreadsheets are never committed (`data/raw/` and `*.xlsx` are git-ignored). The pipeline keeps only an allow-list of fields and drops plates, street numbers, ZIP codes, police report numbers and exact coordinates before writing anything (D5).
