# Mapa de roubo e furto de veículos — São Paulo

[English](README.md)

Mapa interativo de roubos e furtos de carros e motos na cidade de São Paulo, feito a partir dos dados abertos da Secretaria da Segurança Pública de São Paulo (SSP-SP).

**Demo no ar: https://mapa-roubo-veiculos-sp.moraesvictorgk.workers.dev**

> A API roda num plano grátis que dorme depois de 15 minutos sem visita. Quem chega primeiro vê o mapa por uma cópia estática, com um aviso, enquanto a API acorda (cerca de 1 minuto).

![Mapa de São Paulo com as zonas de concentração significativa destacadas](docs/img/map.png)

## O problema

A SSP-SP publica todo roubo e furto de veículo registrado no estado em planilhas grandes (centenas de milhares de linhas por ano). O dado é público, mas difícil de ler: não tem mapa, a mesma ocorrência aparece mais de uma vez, o modelo do carro é texto livre cheio de erro de digitação, e os arquivos trazem dados pessoais como placa e número da casa.

O projeto transforma essas planilhas em três respostas para quem mora ou circula em São Paulo:

1. **Onde e quando** há mais registros? Um mapa de zonas de concentração estatisticamente significativa, com filtro por veículo, roubo ou furto, período do dia e dia útil ou fim de semana.
2. **Meu modelo é visado?** Busca de modelo e ranking das famílias de modelo mais registradas.
3. **Está melhorando ou piorando?** O resultado do modelo e o ranking são comparados com os 12 meses anteriores.

### Honesto sobre o dado

O app diz, em toda tela, o que os números dizem e o que não dizem:

- Muito furto não chega à polícia, então os números ficam abaixo da realidade.
- Lugares com mais movimento e modelos mais comuns têm mais registros. Número alto não quer dizer, sozinho, mais risco.
- O local é aproximado: cada registro cai numa área de cerca de 1 km, nunca num ponto exato.
- Qualquer coisa com menos de 5 registros aparece como "menos de 5", nunca com o número exato.

| Detalhe da área | Tabela acessível | Meu veículo |
|---|---|---|
| ![Painel de detalhe da área com contagem por período do dia](docs/img/area-detail.png) | ![Tabela alternativa ao mapa](docs/img/table.png) | ![Resultado da busca de modelo com a variação no ano](docs/img/my-vehicle.png) |

![Navegação por teclado no mapa](docs/img/keyboard-navigation.gif)

## Principais decisões técnicas

Cada decisão foi testada num spike antes de ser adotada. Os spikes, com código e medições, estão em [`spikes/`](spikes).

| Decisão | Por quê |
|---|---|
| **Hexágonos H3 na resolução 8** (células de cerca de 1 km) | Grosso o bastante para nunca revelar um endereço exato e para a regra do k = 5 esconder só 1,8% dos registros; fino o bastante para separar bairros. A resolução 9 (cerca de 350 m) escondia 32% dos registros; na 7 as células têm cerca de 2,5 km. Zona é a célula significativa pelo Gi\* de Getis-Ord depois da correção FDR de Benjamini–Hochberg (q = 0,05). ([spike](spikes/hotspot/README.md)) |
| **k-anonimato, k = 5: "menos de 5"** | Célula, modelo ou período com menos de 5 registros aparece como "menos de 5" em vez de um número, para que uma ocorrência sozinha nunca possa ser identificada. A regra mora em `packages/core` (`K_MINIMO`) e vale igual no pipeline e no BFF. |
| **DuckDB dentro do BFF** | O pipeline gera um único arquivo `mapa.duckdb`, só leitura, que vai junto com o BFF. Sem servidor de banco para manter ou pagar; as consultas do app respondem em poucos milissegundos na mediana. Parquet fica como exportação aberta. ([spike](spikes/storage/README.md)) |
| **Um contrato zod em `packages/core`** | Os schemas de requisição e resposta são escritos uma vez em zod. O BFF valida com eles e gera o documento OpenAPI 3.1 a partir deles (Hono + `@hono/zod-openapi`); o front valida as respostas com os mesmos schemas. Uma mudança incompatível quebra o typecheck dos dois lados. ([spike](spikes/bff-stack/README.md)) |
| **Pipeline mensal em lote** | A SSP-SP atualiza o dado todo mês, então lote resolve: baixar, extrair, pré-calcular as zonas das 837 combinações de filtro e publicar uma nova versão do DuckDB. O BFF só lê. O pipeline é Node + TypeScript lendo o XLSX em streaming (`yauzl` + `saxes`): o mais rápido dos três leitores testados (6,6 s para um ano de dados, contra 11,6 s do `exceljs` e 16,6 s do Python). ([spike](spikes/pipeline-runtime/README.md)) |
| **Geocodificação local + ViaCEP** | A busca de rua e bairro roda no navegador, sobre um índice estático feito com o OpenStreetMap, então o endereço digitado não sai do aparelho. Para CEP, o BFF pergunta ao ViaCEP o nome da rua e não registra nem guarda o CEP. Os geocodificadores públicos proíbem autocompletar ou mandam o endereço para terceiros. ([spike](spikes/geocoding/README.md)) |
| **Privacidade por lista de permissão** | O pipeline guarda só uma lista fechada de campos e descarta placa, número da casa, CEP, número do boletim e coordenada exata antes de gravar qualquer coisa. As planilhas brutas nunca vão para o git. |
| **Cache HTTP com ETag forte** | O dado só muda quando o pipeline mensal roda, então toda resposta é função pura da versão do dado, da rota e da consulta normalizada. ETag forte, `304` antes de qualquer consulta ao DuckDB, `s-maxage` e `stale-if-error` deixam uma CDN segurar o tráfego e sobreviver a uma queda do BFF. ([detalhes](docs/bff/cache-e-resiliencia.md)) |
| **Contraste e daltonismo testados na CI** | Todo par de cores é checado contra o contraste da WCAG 2.2, e a escala do mapa é simulada com protanopia, deuteranopia, tritanopia e acromatopsia (cada degrau a pelo menos ΔE00 5 do vizinho). As checagens rodam no `pnpm test` e quebram o build. ([relatório](docs/acessibilidade/cores.md)) |
| **Só MapLibre GL** | Hexágonos como camada GeoJSON de preenchimento. O deck.gl trazia 69% mais JavaScript e caía para 2,6 FPS com GPU por software (aproximação de celular fraco), contra 13,7 do MapLibre sozinho. ([spike](spikes/map-library/README.md)) |

### Acessibilidade é requisito, não acabamento

- **Tabela alternativa ao mapa**: toda área do mapa também aparece numa tabela (`/lugar/tabela`), então o mapa nunca é o único jeito de chegar no dado.
- **Navegação por teclado no mapa**: as setas movem um cursor entre as áreas com dado, Enter seleciona, Esc volta para o resumo. Detalhes abaixo.
- **axe em cada história do Storybook**: um teste renderiza todas as histórias do catálogo de componentes e falha com qualquer violação do axe; os testes de página também rodam o axe.
- O ESLint roda o `jsx-a11y` no modo estrito.
- Contraste e segurança para daltônicos da paleta são checados em toda rodada de testes ([relatório](docs/acessibilidade/cores.md)).
- Nota de acessibilidade do Lighthouse: 100 em todas as páginas ([medição de base](docs/performance/README.md)).

![Catálogo de componentes com o painel de acessibilidade](docs/img/storybook-a11y.png)

## Arquitetura

```mermaid
flowchart LR
  ssp[("Dados abertos SSP-SP<br/>XLSX, mensal")]
  osm[("OpenStreetMap<br/>Overpass")]
  viacep[("ViaCEP")]

  subgraph pipeline["apps/pipeline (lote mensal)"]
    baixar["baixar<br/>baixa as planilhas"]
    extrair["extrair<br/>lista de permissão, deduplicação, H3,<br/>famílias de modelo, zonas Gi*"]
    busca["busca<br/>índice de ruas"]
  end

  duckdb[("mapa.duckdb<br/>versão só leitura")]
  shards[("arquivos estáticos da busca")]

  subgraph bff["apps/bff (Hono)"]
    api["API tipada<br/>OpenAPI 3.1, /metrics"]
  end

  subgraph web["apps/web (Vite + React)"]
    ui["mapa, tabela, busca de modelo,<br/>busca de rua no navegador"]
  end

  core["packages/core<br/>regras do domínio, k = 5, contrato zod"]

  ssp --> baixar --> extrair --> duckdb --> api
  osm --> busca --> shards --> ui
  osm --> extrair
  ui -- "/api" --> api
  api -- "só o CEP" --> viacep
  core -.-> pipeline
  core -.-> bff
  core -.-> web
```

## Hospedagem

Tudo roda em plano grátis:

| Parte | Onde | Como chega lá |
|---|---|---|
| Front + cópia estática das respostas do mapa | Cloudflare Workers (static assets) | [`web-cloudflare.yml`](.github/workflows/web-cloudflare.yml) a cada push na `main` que mexe no front ([doc](docs/deploy/front-cloudflare.md)) |
| BFF | Web service grátis do Render (Docker), `https://mapa-bff.onrender.com` | Blueprint [`render.yaml`](render.yaml), deploy automático depois do CI passar ([doc](docs/deploy/bff-render.md)) |
| `mapa.duckdb` e o índice de busca de ruas | Release de um repositório privado de dados | Baixados no build com um token só de leitura; nunca servidos como arquivo |

A base fica privada porque o app promete esconder contagens abaixo de 5: só saem dela as respostas agregadas da API.

## Como rodar localmente

Requisitos: Node 22 (veja `.nvmrc`) e pnpm pelo Corepack.

```bash
nvm use
corepack enable
pnpm install
```

O app precisa do dado gerado pelo pipeline. Rode uma vez (os downloads somam algumas centenas de MB e vão para `data/`, que o git ignora):

```bash
pnpm --filter @mapa/pipeline baixar       # planilhas da SSP-SP dos últimos 3 anos em data/raw/
pnpm --filter @mapa/pipeline osm:baixar   # ruas e bairros de SP do OpenStreetMap em data/tmp/osm/
pnpm --filter @mapa/pipeline busca        # índice da busca de ruas em data/tmp/pipeline/publico/busca/
pnpm --filter @mapa/pipeline extrair      # registros, zonas e mapa.duckdb em data/tmp/pipeline/
```

Depois suba o front e o BFF:

```bash
pnpm dev
```

- Front: http://localhost:5173
- Prontidão do BFF: http://localhost:3001/healthz (fica pronto quando `data/tmp/pipeline/mapa.duckdb` abre; use `DADOS` para apontar outro arquivo. Até lá as rotas de dados respondem 503 e o arquivo é conferido a cada minuto)
- Documentação da API (OpenAPI 3.1): http://localhost:3001/openapi.json
- Métricas (formato texto do Prometheus): http://localhost:3001/metrics (desligado em produção, a não ser que `METRICS_TOKEN` esteja definido; veja [docs/deploy/bff-render.md](docs/deploy/bff-render.md))

### Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | Roda o front e o BFF em modo watch (`pnpm dev:web` / `pnpm dev:bff` para um só) |
| `pnpm lint` | ESLint com as regras de TypeScript, React Hooks e jsx-a11y (estrito) |
| `pnpm typecheck` | Checa os tipos de todos os pacotes |
| `pnpm test` | Roda os testes de todos os pacotes, incluindo o axe no front e em cada história do catálogo |
| `pnpm build` | Faz o build de todos os pacotes |
| `pnpm --filter @mapa/core contraste` | Checa o contraste WCAG 2.2 de todo par de cores em uso e a escala do mapa com protanopia, deuteranopia, tritanopia e acromatopsia; grava [docs/acessibilidade/cores.md](docs/acessibilidade/cores.md) e sai com 1 em qualquer falha (as mesmas checagens rodam no `pnpm test`) |
| `pnpm medir` | Faz o build, serve o build de produção com o BFF real nas portas 4280/3280, roda o Lighthouse mobile 5× por página e a medição de mapa pronto, e grava [`docs/performance/`](docs/performance/README.md) (precisa do Chrome e de `data/tmp/pipeline/mapa.duckdb`) |
| `pnpm --filter @mapa/web catalogo` | Catálogo de componentes (Storybook) em http://localhost:6006, com o painel do axe em cada história |
| `pnpm --filter @mapa/web catalogo:build` | Gera o catálogo estático em `apps/web/storybook-static/` |
| `pnpm --filter @mapa/pipeline baixar` | Baixa as planilhas da SSP-SP dos últimos 3 anos do índice oficial para `data/raw/` (pula arquivo sem mudança pelo ETag) |
| `pnpm --filter @mapa/pipeline osm:baixar` | Baixa ruas e bairros de SP do OpenStreetMap (Overpass) para `data/tmp/osm/` |
| `pnpm --filter @mapa/pipeline busca` | Gera o índice de busca de ruas e bairros (arquivos estáticos, ODbL) em `data/tmp/pipeline/publico/busca/`, servido pelo front |
| `pnpm --filter @mapa/pipeline extrair` | Lê `data/raw/*.xlsx` e grava registros da lista de permissão, metadados e `mapa.duckdb` (registros, zonas pré-calculadas dos 837 filtros, dados da versão) em `data/tmp/pipeline/`. Quando existe `data/tmp/osm/`, os nomes de rua são ajustados ao índice do OSM |
| `pnpm --filter @mapa/pipeline diagnostico:ruas` | Mede quantos nomes de rua da SSP-SP casam com o índice de ruas do OSM ([relatório](docs/diagnosticos/casamento-ruas.md)); `MAPA_DADOS` aponta outra pasta `data/` |
| `pnpm --filter @mapa/pipeline diagnostico:modelos` | Lista famílias de modelo raras (menos de 5 registros) a distância de edição 1–2 de uma família frequente (50 ou mais) da mesma marca, com os textos originais da SSP-SP, para revisar a lista de erros de digitação; não grava nada |

## Testes e qualidade

- **Vitest** em todos os pacotes: regras do domínio e contrato zod em `packages/core`, extração, famílias de modelo e zonas no pipeline, componentes e páginas no front.
- **Testes de integração do BFF** montam um `mapa.duckdb` sintético pequeno com o carregador real do pipeline (`apps/bff/src/teste/fixture.ts`), então a CI nunca precisa do dado da SSP-SP.
- **Acessibilidade**: axe em cada história do Storybook e nos testes de página; `jsx-a11y` estrito no lint.
- **Performance**: `pnpm medir` roda o Lighthouse (mobile, 4G lento, CPU 4×) 5 vezes por página contra o build de produção. Medição de base: performance 98–99 em todas as páginas menos a do mapa, `/lugar` (69, segurada pelo trabalho na thread principal enquanto o mapa carrega), acessibilidade 100 em todas ([relatório](docs/performance/README.md)).
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) roda lint, typecheck, testes, build e o build do catálogo em todo pull request.
- **Qualidade do dado**: a taxa de casamento dos nomes de rua com o OpenStreetMap é medida e publicada ([relatório](docs/diagnosticos/casamento-ruas.md)); dado errado pode ser reportado por um [modelo de issue](.github/ISSUE_TEMPLATE/problema-no-dado.yml) que não pede dado pessoal.

### Navegação por teclado no mapa

O mapa é um único widget focável (`role="application"`) que vem depois da busca, dos filtros e do resumo na ordem do Tab, e antes do link da tabela.

| Tecla | O que faz |
|---|---|
| Setas | Movem um cursor entre as áreas com dado. Cada seta escolhe a área cujo centro fica mais perto daquela direção da tela (cima = norte), dentro de 67,5°, pulando áreas vazias até 6 anéis de distância. No empate vale o sentido horário, então setas opostas se desfazem. |
| Enter / Espaço | Seleciona a área, igual a um clique ou toque |
| Esc | Devolve o foco para o resumo |
| + / − | Aproxima / afasta |

O cursor é um contorno escuro tracejado com halo branco (não só cor), o mapa recentraliza quando o cursor sai da tela e uma região viva educada anuncia a área.

### Observabilidade do BFF

- Uma linha de log JSON por requisição com `request_id`, método, padrão da rota (nunca a URL), status e duração. Query string, nome de rua, CEP, IP e user agent nunca vão para o log.
- `X-Request-Id` é devolvido quando válido; senão um novo é gerado, e sempre volta na resposta.
- `http_requests_total{method,route,status}`, `http_request_duration_seconds{method,route}`, `http_not_modified_total{route}` e `bff_cache_lookups_total{cache,result}` em `/metrics`.
- Cache, comportamento com CDN, health checks e modos de falha: [docs/bff/cache-e-resiliencia.md](docs/bff/cache-e-resiliencia.md).

## Estrutura de pastas

| Caminho | O que é |
|---|---|
| `apps/web` | Front: Vite + React + TypeScript, MapLibre GL, catálogo no Storybook |
| `apps/bff` | Backend for frontend: Hono + DuckDB, API tipada usada só pelo front |
| `apps/pipeline` | Lote mensal: baixa e lê as planilhas da SSP-SP, grava os registros da lista de permissão, as zonas e a versão do DuckDB |
| `packages/core` | Tipos e regras do domínio compartilhados (k = 5, resolução H3), filtros, contrato zod e tokens de design |
| `scripts/medir` | Medição de performance reproduzível (Lighthouse + tempo até o mapa ficar pronto) |
| `spikes/` | Experimentos com prazo fechado por trás de cada decisão técnica, com código e resultados |
| `docs/` | Diagnósticos e relatórios: [casamento de ruas](docs/diagnosticos/casamento-ruas.md), [cache e resiliência do BFF](docs/bff/cache-e-resiliencia.md), [performance](docs/performance/README.md), [acessibilidade das cores](docs/acessibilidade/cores.md) |
| `data/` | Dado local, ignorado pelo git (`raw/` planilhas, `tmp/` saída do pipeline) |

## Limitações do dado

- **Subnotificação**: só entra o que foi registrado na polícia, e muito furto não é registrado.
- **Exposição desconhecida**: não há dado de quantos veículos de cada modelo circulam nem de quanto movimento cada área tem. Os números são registros, não risco.
- **Local aproximado**: cerca de 5% dos registros têm o local vedado pela SSP-SP ("VEDAÇÃO DA DIVULGAÇÃO") e outros vêm sem coordenada; esses não podem ser postos no mapa.
- **Modelo em texto livre**: os modelos são agrupados em famílias a partir de texto livre; erros de digitação e nomes cortados ainda criam algumas famílias raras.
- **Duplicados**: as planilhas repetem linhas do mesmo boletim e veículo; o pipeline guarda uma linha por boletim e veículo.
- **Cobertura**: só a cidade de São Paulo, roubos e furtos de carros e motos, das planilhas dos últimos 3 anos.

## Roadmap

- Rodar o pipeline todo mês de forma agendada, em vez de manual.
- Continuar melhorando o agrupamento de famílias de modelo e o casamento de ruas, medidos pelos diagnósticos.

## Fonte do dado e licenças

- Ocorrências: SSP-SP, "Veículos subtraídos" (https://www.ssp.sp.gov.br/estatistica/consultas).
- Ruas e bairros: © contribuidores do OpenStreetMap, ODbL.
- Consulta de CEP: ViaCEP.

## Créditos

- Desenvolvimento: [@moraesvictor](https://github.com/moraesvictor)
- Design e pesquisa: a anunciar
