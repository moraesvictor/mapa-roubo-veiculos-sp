# Front no Cloudflare (Workers static assets)

O front (build do Vite) e a [cópia estática](copia-estatica.md) são publicados como **static assets de um Worker sem código**. No plano grátis, pedido a arquivo estático é grátis e ilimitado e não conta na cota de 100.000 pedidos por dia, que só vale quando um Worker roda. Por isso a configuração não tem `main` nem `run_worker_first`.

## O que está no repositório

| Arquivo | O que faz |
|---|---|
| `apps/web/wrangler.jsonc` | Nome do Worker, data de compatibilidade e a pasta `./dist` como assets. `not_found_handling: "single-page-application"`: qualquer caminho que não é arquivo (`/lugar`, `/ranking`…) recebe o `index.html` com 200 e o React Router resolve. |
| `apps/web/cloudflare/_headers` | Cabeçalhos de segurança pra tudo e cache por pasta. O build copia pra `dist/_headers`, trocando `%ORIGEM_DA_API%` pela origem de `VITE_API`. |
| `apps/web/cloudflare/robots.txt` | Libera o site e tira `/copia/` e `/busca/` dos buscadores. |
| `apps/web/vite.config.ts` | Plugin `cloudflare` que gera `dist/_headers` e `dist/robots.txt`. |

### Cabeçalhos

- **CSP**: só o próprio site, mais `https://tiles.openfreemap.org` (estilo, tiles vetoriais, sprites, fontes do mapa e o relevo `natural_earth`; conferido no estilo `positron` em 16/12/2026) e a origem do BFF. O contador de visitas (Cloudflare Web Analytics) usa `https://static.cloudflareinsights.com` em `script-src` e `https://cloudflareinsights.com` em `connect-src`; ele entra no `index.html` só no build, não usa cookies e não envia o que vem depois do `?` no endereço. `worker-src 'self' blob:` pro worker do MapLibre (servido de `assets/`), `img-src data: blob:` pras imagens que o MapLibre monta. Sem `unsafe-inline` nem `unsafe-eval`. O console mostra um aviso "CSP blocks the use of eval": é o zod testando se pode usar `Function`; ele cai pro modo sem `eval` e segue normal.
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (só geolocalização, e só no próprio site), `Cross-Origin-Opener-Policy: same-origin`.
- **Cache**: `assets/*` têm hash no nome, então `max-age=31536000, immutable`. `copia/*`: `max-age=300, stale-while-revalidate=86400`, igual ao `max-age` do BFF, pra um release novo aparecer em minutos. `busca/*`: 1 h. O resto (o `index.html`) fica com o padrão do Cloudflare, `public, max-age=0, must-revalidate`, que revalida sempre.

## Rodar localmente

```bash
pnpm copia                                   # precisa de data/tmp/pipeline/mapa.duckdb
VITE_API=http://127.0.0.1:3999 pnpm build    # porta sem nada: simula o BFF dormindo
pnpm --filter @mapa/web cloudflare:local     # wrangler dev em http://127.0.0.1:8787, sem login
```

`wrangler dev` aplica o `_headers` e o fallback de SPA como em produção.

## Publicação automática

O workflow [`web-cloudflare.yml`](../../.github/workflows/web-cloudflare.yml) roda a cada push na `main` que mexe em `apps/web`, `packages/core`, `scripts/copia-estatica` ou no lockfile, e também à mão (*Actions* → *Front no Cloudflare* → *Run workflow*), que é o caminho depois de um release novo de dados.

1. Baixa `mapa.duckdb` e `busca.tar.gz` do release mais recente do repo privado `moraesvictor/mapa-dados`.
2. Gera a cópia estática (`pnpm copia`) e faz o build com `VITE_API` (variável do repositório; sem ela, `https://mapa-bff.onrender.com`).
3. Falha se aparecer `.duckdb`, planilha, sourcemap ou `.env` no `dist`.
4. Publica com `wrangler deploy`.

Um release novo de dados precisa levar os dois arquivos: `mapa.duckdb` e `busca.tar.gz` (o conteúdo de `data/tmp/pipeline/publico/busca`, gerado com `tar -czf busca.tar.gz -C data/tmp/pipeline/publico busca`).

### Segredos (*Settings* → *Secrets and variables* → *Actions*)

| Segredo | O que é |
|---|---|
| `DADOS_TOKEN` | Token fine-grained do GitHub, só o repo `mapa-dados`, *Contents: Read-only*. Pode ser o mesmo do secret file do Render. |
| `CLOUDFLARE_API_TOKEN` | Token do Cloudflare com o modelo **Edit Cloudflare Workers**, só a sua conta e nenhuma zona. Sem filtro de IP (os IPs do Actions mudam). |
| `CLOUDFLARE_ACCOUNT_ID` | ID da conta (painel do Cloudflare ou `pnpm --filter @mapa/web exec wrangler whoami`). |

Sem algum deles o workflow para no primeiro passo e diz qual falta. Nenhum token vai pro repositório nem pro log.

### Publicar da máquina

Continua valendo, com login pelo navegador (`wrangler login`) e a base em `data/tmp/pipeline/`:

```bash
pnpm copia
VITE_API=https://mapa-bff.onrender.com pnpm --filter @mapa/web build
pnpm --filter @mapa/web cloudflare:publicar
```

## Limites que importam

| Limite (plano Free) | Valor | Hoje |
|---|---|---|
| Arquivos por versão | 20.000 | 3.588 |
| Tamanho por arquivo | 25 MiB | maior: 583 KiB |
| Regras no `_headers` | 100 | 4 |
| Pedidos de Worker por dia | 100.000 | 0 (sem Worker rodando) |

## Documentação usada

- Static assets: <https://developers.cloudflare.com/workers/static-assets/>
- SPA e `not_found_handling`: <https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/>
- `_headers`: <https://developers.cloudflare.com/workers/static-assets/headers/>
- Cobrança e `run_worker_first`: <https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/>
- Limites: <https://developers.cloudflare.com/workers/platform/limits/>
- Configuração do Wrangler (`assets`, `main` opcional, `workers_dev`, `preview_urls`): <https://developers.cloudflare.com/workers/wrangler/configuration/>
- Token de API: <https://developers.cloudflare.com/fundamentals/api/get-started/create-token/>
- GitHub Actions: <https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/>
