# BFF: HTTP cache, CDN and resilience

The data behind the BFF only changes when the monthly pipeline runs (D24). Every response that comes from `mapa.duckdb` is therefore a pure function of three things: the data version, the route and the (normalised) query. The cache strategy builds on that.

Code: `apps/bff/src/cache.ts`, `apps/bff/src/resiliencia.ts`, `apps/bff/src/fonte.ts`, `apps/bff/src/app.ts`. Tests: `apps/bff/src/cache.test.ts` and the atomic replacement test in `apps/pipeline/src/zonas.test.ts`.

## Data version

`versao` is a short hash of the `release` table (`processado_em` + `versao_do_pipeline`), which the pipeline writes together with the metadata on every run. A new pipeline run always produces a new version, even with the same SSP-SP spreadsheets.

The BFF watches the database file (`DADOS`, default `data/tmp/pipeline/mapa.duckdb`) every `RECARREGAR_S` seconds (default 60) and on `SIGHUP`. It only reopens the file when its inode, size or modification time change, and only swaps when the version is different. The old connection is closed 30 s later so in-flight queries finish.

The pipeline replaces the file atomically (`apps/pipeline/src/carregar.ts`): it writes `mapa.duckdb.tmp-<pid>` in the same folder, runs `CHECKPOINT` and closes DuckDB (it fails if a `.wal` is left behind), removes any stale `mapa.duckdb.wal` and `rename`s the temporary file over `mapa.duckdb`. A reload therefore sees either the old file or the complete new one, never a half-written file. A BFF connection that is already open keeps reading the old inode until it is retired. If the load fails, the temporary files are removed and the current `mapa.duckdb` is left untouched.

## ETag

- Strong ETag: `"<version>-<sha1(path + normalised query) first 16 hex>"`.
- Normalised query: the four filter lists (`veiculo`, `tipo`, `dia`, `periodo`) become the canonical filter key from `@mapa/core` (`chaveDoFiltro`), so `periodo=noite,madrugada`, `periodo=madrugada,noite` and the full filter vs. no filter give the same ETag. `celulas` is sorted and de-duplicated. Every other parameter is kept as sent (after zod validation and defaults), sorted by name. `nome` is kept as sent because the response echoes it.
- Compression: responses above 1 KB are gzip/deflate-compressed by the BFF. A compressed representation gets the encoding as a suffix (`"…-gzip"`), so the ETag stays strong and still identifies exact bytes.
- `If-None-Match` uses weak comparison (RFC 9110): `W/` prefixes, encoding suffixes, lists and `*` are accepted. A match returns `304` with the same `ETag`, `Cache-Control` and `Vary`, before any DuckDB query runs.
- A version change changes every ETag, so a client or CDN revalidating after a release always gets `200` with the new body.
- Error responses (4xx/5xx) never carry an ETag.

## Strategy by route

| Route | Cache-Control | ETag / 304 | Vary | In-memory cache on the server |
|---|---|---|---|---|
| `/v1/zonas`, `/v1/area/:h3`, `/v1/rua`, `/v1/modelos`, `/v1/ranking`, `/v1/modelo` | `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=604800` | yes | `Accept-Encoding` | yes, LRU of query results (200 entries), cleared on version change |
| `/v1/geometria`, `/v1/sobre` | same as above | yes | `Accept-Encoding` | not needed: built once when the database opens |
| `/v1/cep/:cep` (200 and 404) | `private, max-age=86400` | no (does not depend on the release) | `Accept-Encoding` | yes, LRU (5000 entries, 24 h TTL), keyed by a SHA-256 of the ZIP code |
| `/v1/cep/:cep` 502, any 4xx/5xx, 429, 503 | `no-store` | no | – | – |
| `/health`, `/healthz`, `/metrics`, `/openapi.json`, unknown paths, CORS preflight | `no-store` | no | – | – |

Why these numbers:

- `max-age=300` in the browser: after a release, users see new data within minutes; after that, revalidation is a cheap `304`.
- `s-maxage=3600` for shared caches: the CDN asks the BFF at most once an hour per URL, and a release shows up within an hour without purging.
- `stale-while-revalidate=86400`: revalidation happens in the background, so nobody waits for the BFF on a cache hit.
- `stale-if-error=604800`: if the BFF is down, a cache that supports it may keep serving the last good answer for up to a week. The data is monthly, so a week-old answer is still the current release in most cases.
- All data routes share one policy so the map, the geometry and the release info never drift apart by more than the same window.
- ZIP code lookups are `private`: a shared cache must not store them, and they never reach the CDN logs as cacheable objects. The server-side cache keeps the address only in memory and only under a hash of the ZIP code; neither the ZIP code nor the hash is logged.

The server-side query cache stores the promise, so concurrent identical requests share one DuckDB query. A failed query is removed from the cache.

## Behind a CDN (for example Cloudflare)

Not configured in this repository. This is how a CDN in front of the BFF is expected to behave with the headers above; check the CDN's documentation for the directives it honours when it is set up.

- JSON is not cached by Cloudflare by default; a cache rule ("eligible for cache", respecting origin `Cache-Control`) is needed for `/v1/*`. With it, `s-maxage` drives the edge TTL and `max-age` the browser TTL.
- `private` and `no-store` responses (ZIP code, errors, health, metrics) are passed through and not stored.
- The query string is part of the cache key. Two orders of the same filter are two edge objects, but both revalidate to `304` at the origin because they share an ETag. The web app already builds canonical queries (`consultaDosFiltros`), so in practice there is one URL per filter.
- When the CDN compresses again or changes the body, it may turn the ETag into a weak one (`W/"…"`). The BFF still answers `304` to it.
- `Vary: Accept-Encoding` is the only `Vary` unless `ORIGENS_PERMITIDAS` is set. With it, the BFF answers CORS for those exact origins only (`GET`/`HEAD`, exposes `ETag`, `Retry-After` and `X-Request-Id`) and adds `Origin` to `Vary` on every response.
- After a pipeline run, purging the zone is optional: without a purge, the edge keeps the old release for at most `s-maxage` (1 h) plus the background revalidation.
- The per-client limit uses the TCP peer address. Behind Cloudflare every request comes from a Cloudflare address, so set `CONFIAR_CF_CONNECTING_IP=1` to use the `CF-Connecting-IP` header instead. Only do that when the BFF is reachable exclusively through Cloudflare; otherwise anyone can forge the header. Behind a proxy that appends to `X-Forwarded-For` (Render), set `CONFIAR_X_FORWARDED_FOR` to the number of trusted proxies (`1` on Render): the BFF takes that entry counted from the right, which the client cannot forge. The address is only used for the in-memory limit and is never logged.

## Failure modes

| Failure | What the BFF does | What the user sees |
|---|---|---|
| Database file missing at start | Starts anyway, logs `data unavailable` (`missing`), keeps checking every `RECARREGAR_S` | Data routes: `503 {"erro":"dados indisponíveis"}`, `Retry-After: 60`, `no-store`. `/healthz` 503. ZIP code lookup still works. The web app says the data is loading, retries on its own up to 3 times (after 2, 4 and 8 s) and keeps a "Tentar de novo" button |
| Database file appears or is replaced by the pipeline | Opens it, logs `data loaded` with the version, clears the query cache, new ETags | New data on the next request (or after the CDN/browser TTL) |
| New file cannot be opened (corrupt, or written by hand without the atomic rename) | Logs `data unavailable` (`open failed`), keeps serving the previous version | Nothing changes |
| Database file removed while running | Keeps the open connection and the current version | Nothing changes |
| DuckDB query throws | The failed result is dropped from the cache, Hono returns 500 (`no-store`) | Error state in the web app; a CDN with `stale-if-error` may serve the last good answer |
| ViaCEP slow | Request aborted after 3 s | `502 {"erro":"serviço de CEP indisponível"}` (existing message) |
| ViaCEP down (5 consecutive failures) | Circuit opens for 30 s: no calls to ViaCEP, immediate 502 with `Retry-After`. After 30 s one probe request goes through; success closes the circuit, failure reopens it | Same 502 message, answered instantly instead of after a timeout. ZIP codes already in the in-memory cache keep working |
| Too many requests from one client | Fixed window per minute: 600 for data routes, 30 for ZIP codes. The client key is an HMAC of the IP with a random per-process secret, kept only in memory for the current minute and never logged | `429 {"erro":"muitas requisições"}` with `Retry-After`. The web app explains there were too many requests in a row and keeps "Tentar de novo" disabled with a visible countdown until `Retry-After` (60 s if missing) |
| BFF down | – | CDN serves cached answers (`stale-if-error`) where it supports it; otherwise the web app's error state |

## Security headers

Every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (`apps/bff/src/borda.ts`). The BFF only serves JSON and text, so nothing should load, frame or sniff its responses.

## Health checks

- `/health`: liveness. The process is up. Always 200.
- `/healthz`: readiness. 200 `{"status":"ok","versao":…,"atualizadoAte":…}` only when the database is open and answers a trivial query; otherwise 503 `{"status":"indisponivel"}`. Use it for the load balancer / CDN origin health check.

## Metrics

Added to `/metrics`, next to the existing request counter and latency histogram:

- `http_not_modified_total{route}`: requests answered with `304`, by route pattern (also visible as `http_requests_total{status="304"}`).
- `bff_cache_lookups_total{cache,result}`: in-memory cache lookups, `cache` = `consultas` (DuckDB results) or `cep` (ViaCEP answers), `result` = `hit` or `miss`.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `DADOS` | `data/tmp/pipeline/mapa.duckdb` | Database file |
| `RECARREGAR_S` | `60` | How often to check the database file for a new release |
| `CONFIAR_CF_CONNECTING_IP` | unset | `1` to take the client address for the rate limit from `CF-Connecting-IP` |
| `CONFIAR_X_FORWARDED_FOR` | unset | Number of trusted proxies in front of the BFF; the client address is that entry from the right of `X-Forwarded-For` |
| `ORIGENS_PERMITIDAS` | unset | Comma-separated origins allowed by CORS (exact match, for example `https://mapa.example.workers.dev`). Unset: no CORS |
| `METRICS_TOKEN` | unset | When set, `/metrics` requires `Authorization: Bearer <token>`. Unset: `/metrics` is open outside production and off (404) when `NODE_ENV=production` |
| `NODE_ENV` | unset | `production` turns `/metrics` off unless `METRICS_TOKEN` is set |
| `PORT` | `3001` | HTTP port |
