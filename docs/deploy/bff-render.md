# BFF no Render (plano grátis)

O BFF roda como web service **Free** do Render, criado pelo Blueprint `render.yaml` da raiz. O front e a cópia estática ficam no Cloudflare Workers; enquanto o BFF dorme ou acorda, o front usa a cópia estática.

## Como fica

| Peça | Onde | Observação |
|---|---|---|
| Imagem | `apps/bff/Dockerfile`, construída pelo próprio Render a cada deploy | `node:22-slim`, usuário `node` (não-root), porta pela env `PORT` (o Render define `10000`) |
| Base (`mapa.duckdb`, ~3,4 MB) | Asset `mapa.duckdb` do release mais recente do repo **privado** `moraesvictor/mapa-dados` | Privado porque a base tem uma linha por ocorrência e o app só mostra contagens de 5 ou mais. O build baixa com um token só de leitura (secret file `github_token_dados`, montado como secret do BuildKit, que não fica na imagem) e copia a base pra dentro da imagem. Sem token ou sem release, o build falha e o deploy anterior continua no ar |
| Região | `virginia` | O Render não tem região na América do Sul; Virgínia é a mais perto de São Paulo entre `oregon`, `ohio`, `virginia`, `frankfurt` e `singapore` |
| Health check | `/healthz` | Só dá 200 com a base aberta |

Limites do plano grátis (conferidos em 16/12/2026): 0,1 CPU e 512 MB, dorme depois de 15 min sem tráfego, leva ~1 min pra acordar, 750 h/mês por workspace, disco efêmero, pode reiniciar a qualquer momento.

Arranque medido localmente (`docker run` até o primeiro 200 em `/healthz`, 512 MB sem swap, 3 execuções cada): ~0,7–1,1 s com 1 CPU e **~11–12 s com 0,1 CPU** (o do plano grátis). Memória em repouso ~65 MB. O tempo de acordar do Render vem antes disso.

## Variáveis de ambiente

| Variável | Valor | Onde |
|---|---|---|
| `NODE_ENV` | `production` | `render.yaml` |
| `DADOS_REPO` | `moraesvictor/mapa-dados` | `render.yaml` (vira build arg) |
| Secret file `github_token_dados` | token *fine-grained* do GitHub, só o repo `mapa-dados`, *Contents: Read-only* | Painel do Render, *Environment > Secret Files*. Nunca no repo |
| `CONFIAR_X_FORWARDED_FOR` | `1` | `render.yaml`. O limite por cliente usa o último endereço do `X-Forwarded-For`, que o proxy do Render acrescenta. O IP não é guardado nem registrado |
| `ORIGENS_PERMITIDAS` | endereço do front, ex.: `https://mapa-roubo-veiculos-sp.<sua-conta>.workers.dev` (sem barra no fim; várias separadas por vírgula) | Painel do Render (o Blueprint pede na criação) |
| `METRICS_TOKEN` | opcional | Painel do Render, **só se** quiser ler `/metrics`. Sem ela, `/metrics` responde 404 em produção |

Nenhum segredo vai no repo. O token dos dados, `METRICS_TOKEN` e o deploy hook ficam só no painel do Render e nos secrets do GitHub.

## Passo a passo (Victor)

1. **Publicar a base no repo privado.** Depois de rodar o pipeline (`pnpm --filter @mapa/pipeline extrair`):
   ```bash
   gh release create dados-AAAA-MM data/tmp/pipeline/mapa.duckdb --repo moraesvictor/mapa-dados --title "Dados AAAA-MM" --notes "Base do mapa"
   ```
   O Render baixa o asset do release **mais recente** (`latest`) de `mapa-dados`. O primeiro (`dados-2026-12`) já existe.
   Token: GitHub > *Settings > Developer settings > Personal access tokens > Fine-grained tokens*, só o repo `mapa-dados`, *Contents: Read-only*.
2. **Criar a conta** em https://dashboard.render.com.
3. **Conectar o GitHub** ao Render e dar acesso ao repo `moraesvictor/mapa-roubo-veiculos-sp`.
4. **Criar o Blueprint:** *New > Blueprint*, escolher o repo, branch `main`, deixar *Blueprint Path* vazio (usa o `render.yaml` da raiz).
5. Na revisão, o Render pede o valor de `ORIGENS_PERMITIDAS`: colar o endereço do front no Workers. Conferir que o plano é **Free** e a região **Virginia**. *Deploy Blueprint*.
   Antes do primeiro build passar, criar em *Environment > Secret Files* o arquivo `github_token_dados` com o token. Se o primeiro build falhar por falta dele, é só criar e fazer *Manual Deploy*.
6. Esperar o deploy e abrir `https://<nome>.onrender.com/healthz`: deve responder `{"status":"ok",...}`. Depois `.../v1/sobre`.
7. Passar o endereço `https://<nome>.onrender.com` pro front (configuração do lado do Cloudflare).
8. **Atualização mensal automática (opcional):** em *Settings > Deploy Hook* do serviço, copiar a URL e salvar como secret `RENDER_DEPLOY_HOOK_BFF` no GitHub (*Settings > Secrets and variables > Actions*). Depois de publicar uma base nova, rodar o workflow `BFF no Render` (*Actions > Run workflow*), que chama esse hook. Sem o secret, é só fazer *Manual Deploy > Deploy latest commit* depois de publicar a base.

## Atualizar

- Código: merge na `main` com o CI verde dispara o deploy (`autoDeployTrigger: checksPass`), só quando muda algo do BFF (`buildFilter`).
- Base: publicar um release novo (passo 1). O hook (passo 8) ou um *Manual Deploy* reconstrói a imagem com a base nova.

## Testar a imagem localmente

```bash
docker build -f apps/bff/Dockerfile --build-context dados=data/tmp/pipeline -t mapa-bff:render .
docker run --rm --memory=512m --memory-swap=512m --cpus=0.1 -p 10000:10000 \
  -e ORIGENS_PERMITIDAS=http://localhost:5173 mapa-bff:render
curl -s localhost:10000/healthz
```

`--build-context dados=...` troca o download do release pela pasta local que tem o `mapa.duckdb`. Pra testar o download de verdade: `docker build -f apps/bff/Dockerfile --secret id=github_token_dados,src=<arquivo com o token> -t mapa-bff:render .`

## Documentação do Render usada

- Plano grátis: https://render.com/docs/free
- Blueprint (`render.yaml`): https://render.com/docs/blueprint-spec e https://render.com/docs/infrastructure-as-code
- Docker (BuildKit, envs viram build args): https://render.com/docs/docker
- Secret files no build do Docker: https://render.com/docs/docker-secrets
- Imagem pronta de registry: https://render.com/docs/deploying-an-image
- Regiões: https://render.com/docs/regions
- Web services (`PORT` padrão `10000`, bind em `0.0.0.0`): https://render.com/docs/web-services
