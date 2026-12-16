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

- **CSP**: só o próprio site, mais `https://tiles.openfreemap.org` (estilo, tiles vetoriais, sprites, fontes do mapa e o relevo `natural_earth`; conferido no estilo `positron` em 16/12/2026) e a origem do BFF. `worker-src 'self' blob:` pro worker do MapLibre (servido de `assets/`), `img-src data: blob:` pras imagens que o MapLibre monta. Sem `unsafe-inline` nem `unsafe-eval`. O console mostra um aviso "CSP blocks the use of eval": é o zod testando se pode usar `Function`; ele cai pro modo sem `eval` e segue normal.
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (só geolocalização, e só no próprio site), `Cross-Origin-Opener-Policy: same-origin`.
- **Cache**: `assets/*` têm hash no nome, então `max-age=31536000, immutable`. `copia/*`: `max-age=300, stale-while-revalidate=86400`, igual ao `max-age` do BFF, pra um release novo aparecer em minutos. `busca/*`: 1 h. O resto (o `index.html`) fica com o padrão do Cloudflare, `public, max-age=0, must-revalidate`, que revalida sempre.

## Rodar localmente

```bash
pnpm copia                                   # precisa de data/tmp/pipeline/mapa.duckdb
VITE_API=http://127.0.0.1:3999 pnpm build    # porta sem nada: simula o BFF dormindo
pnpm --filter @mapa/web cloudflare:local     # wrangler dev em http://127.0.0.1:8787, sem login
```

`wrangler dev` aplica o `_headers` e o fallback de SPA como em produção.

## O que o Victor faz

Nada disso foi feito neste PR: nenhuma conta, nenhum token, nenhuma publicação.

1. **Criar a conta** em <https://dash.cloudflare.com/sign-up> (plano Free; não precisa de cartão nem de domínio).
2. **Escolher o subdomínio `workers.dev`**: no painel, *Workers & Pages* → o subdomínio aparece na primeira vez. O site vai ficar em `https://mapa-roubo-veiculos-sp.<subdominio>.workers.dev`.
3. **Primeira publicação, da sua máquina** (login pelo navegador, sem token):
   ```bash
   pnpm --filter @mapa/pipeline extrair && pnpm --filter @mapa/pipeline busca
   pnpm copia
   VITE_API=https://<servico-do-bff>.onrender.com pnpm build
   pnpm --filter @mapa/web exec wrangler login
   pnpm --filter @mapa/web cloudflare:publicar
   ```
4. **Token de API pra automatizar** (quando houver o workflow, ver "A decidir" no PR):
   - Painel → *Manage account* → *Account API tokens* → *Create Token*.
   - Modelo **Edit Cloudflare Workers**. Em *Account Resources*, só a sua conta; em *Zone Resources*, nenhuma zona (o site usa `workers.dev`). É o modelo que a doc do Cloudflare indica pro Wrangler; não acrescente outras permissões.
   - Validade: 1 ano, com lembrete pra renovar. Se for usar só do GitHub, deixe sem filtro de IP (os IPs do Actions mudam).
   - Copie o token na hora: ele só aparece uma vez.
5. **Guardar no GitHub**: repositório → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*:
   - `CLOUDFLARE_API_TOKEN`: o token.
   - `CLOUDFLARE_ACCOUNT_ID`: o ID da conta (aparece no painel da conta e em `pnpm --filter @mapa/web exec wrangler whoami` depois do login).
   - Nunca colocar o token no repositório, em `.env` commitado ou em log.
6. **Avisar quem cuida do BFF** com a URL final do front: o BFF precisa responder com `Access-Control-Allow-Origin` pra essa origem (hoje não tem CORS, porque o front chamava `/api` na mesma origem).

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
