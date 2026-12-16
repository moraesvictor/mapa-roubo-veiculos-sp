# Varredura automática de acessibilidade

Gerado por `pnpm a11y` (`scripts/a11y`). Não edite à mão: rode o script de novo. O checklist manual que usa esta varredura como evidência está em [auditoria-wcag-2.2.md](auditoria-wcag-2.2.md).

Rodado em 2026-12-16 no commit `60e96ee`, Chrome/154.0.8037.97, axe-core 4.14.1.

## Como rodar

```bash
pnpm a11y
```

Faz o build de produção, sobe o BFF com a base real em modo leitura (`DADOS`, padrão `data/tmp/pipeline/mapa.duckdb`) e o build do web num servidor estático com `/api` apontando pro BFF, abre um Chrome headless com perfil temporário, percorre os cenários abaixo e derruba tudo no fim. Sai com código 1 se achar qualquer problema. O detalhe completo fica em `data/tmp/a11y/varredura.json` (fora do git).

| Variável | Padrão | O que faz |
|---|---|---|
| `A11Y_PORTA_WEB` / `A11Y_PORTA_BFF` | `4600` / `4601` | Portas |
| `DADOS` | `data/tmp/pipeline/mapa.duckdb` | Base do BFF (aberta só pra leitura) |
| `A11Y_CENARIO` | todos | Roda só os cenários cujo nome contém o texto, sem reescrever esta página |
| `CHROME_PATH` | `/usr/bin/google-chrome` | Binário do Chrome |

`pnpm a11y -- --sem-build` reaproveita um build existente.

## O que é verificado

- **axe-core** com as regras `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice` na página inteira, já no estado do cenário (inclui `target-size`, 2.5.8).
- **Foco encoberto (2.4.11)**: aperta Tab até dar a volta na página e, em cada parada, testa com `elementFromPoint` o centro e os quatro cantos do elemento focado. Nenhum ponto visível = falha; parte visível = anotado como parcial (permitido no AA).
- **Reflow (1.4.10)**: na tela de 320 × 640 px (equivale a 1280 px com zoom de 400%), procura rolagem horizontal da página e elementos que passam da largura sem estar num contêiner com rolagem própria.
- **Espaçamento de texto (1.4.12)**: injeta altura de linha 1,5, espaço entre letras 0,12 em, entre palavras 0,16 em e entre parágrafos 2 em, e procura texto cortado por `overflow`/reticências, texto saindo de botões e links, ou rolagem horizontal.
- **Movimento reduzido**: todos os cenários rodam com `prefers-reduced-motion: reduce`.
- **Estados**: carregando (respostas da API seguradas), erro (API devolvendo 500), vazio/nada encontrado, localização negada (geolocalização simulada devolvendo `PERMISSION_DENIED`).

Telas: celular 390 × 844 (DPR 2, toque), desktop 1280 × 800, 320 × 640 para reflow. Foco e espaçamento só rodam no estado inicial de cada cenário (sem ação) e fora da tela de reflow; reflow só na tela de 320 px.

## Resultado

| Cenário | Tela | URL | axe | Reflow | Espaçamento | Foco encoberto | Foco parcial | Paradas de Tab |
|---|---|---|---|---|---|---|---|---|
| Início | celular | `/` | 0 | – | 0 | 0 | 0 | 9 |
| Início | desktop | `/` | 0 | – | 0 | 0 | 0 | 10 |
| Início | 320 px | `/` | 0 | 0 | – | – | – | – |
| Início · carregando | celular | `/` | 0 | – | 0 | 0 | 0 | 9 |
| Início · carregando | desktop | `/` | 0 | – | 0 | 0 | 0 | 10 |
| Lugar · mapa | celular | `/lugar` | 0 | – | 0 | **4** | **2** | 19 |
| Lugar · mapa | desktop | `/lugar` | 0 | – | 0 | 0 | **1** | 29 |
| Lugar · mapa | 320 px | `/lugar` | 0 | 0 | – | – | – | – |
| Lugar · carregando | celular | `/lugar` | 0 | – | 0 | 0 | **1** | 11 |
| Lugar · carregando | desktop | `/lugar` | 0 | – | 0 | 0 | 0 | 21 |
| Lugar · erro | celular | `/lugar` | 0 | – | 0 | 0 | **2** | 12 |
| Lugar · erro | desktop | `/lugar` | 0 | – | 0 | 0 | 0 | 22 |
| Lugar · área aberta | celular | `/lugar?area=…` | 0 | – | 0 | **4** | **2** | 21 |
| Lugar · área aberta | desktop | `/lugar?area=…` | 0 | – | 0 | 0 | **1** | 31 |
| Lugar · área aberta | 320 px | `/lugar?area=…` | 0 | 0 | – | – | – | – |
| Lugar · filtros abertos | celular | `/lugar` | 0 | – | 0 | – | – | – |
| Lugar · filtros abertos | desktop | `/lugar` | 0 | – | 0 | – | – | – |
| Lugar · filtros abertos | 320 px | `/lugar` | 0 | 0 | – | – | – | – |
| Lugar · mapa com foco de teclado | celular | `/lugar` | 0 | – | 0 | – | – | – |
| Lugar · mapa com foco de teclado | desktop | `/lugar` | 0 | – | 0 | – | – | – |
| Lugar · localização negada | celular | `/lugar` | 0 | – | 0 | – | – | – |
| Lugar · localização negada | desktop | `/lugar` | 0 | – | 0 | – | – | – |
| Tabela · cidade | celular | `/lugar/tabela` | 0 | – | 0 | 0 | 0 | 9 |
| Tabela · cidade | desktop | `/lugar/tabela` | 0 | – | 0 | 0 | 0 | 10 |
| Tabela · cidade | 320 px | `/lugar/tabela` | 0 | 0 | – | – | – | – |
| Tabela · área | celular | `/lugar/tabela?area=…` | 0 | – | 0 | 0 | 0 | 9 |
| Tabela · área | desktop | `/lugar/tabela?area=…` | 0 | – | 0 | 0 | 0 | 10 |
| Tabela · área | 320 px | `/lugar/tabela?area=…` | 0 | 0 | – | – | – | – |
| Tabela · erro | celular | `/lugar/tabela?area=…` | 0 | – | 0 | 0 | 0 | 9 |
| Tabela · erro | desktop | `/lugar/tabela?area=…` | 0 | – | 0 | 0 | 0 | 10 |
| Busca | celular | `/lugar/busca` | 0 | – | 0 | 0 | 0 | 8 |
| Busca | desktop | `/lugar/busca` | 0 | – | 0 | 0 | 0 | 9 |
| Busca | 320 px | `/lugar/busca` | 0 | 0 | – | – | – | – |
| Busca · sugestões | celular | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Busca · sugestões | desktop | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Busca · sugestões | 320 px | `/lugar/busca` | 0 | 0 | – | – | – | – |
| Busca · nada encontrado | celular | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Busca · nada encontrado | desktop | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Busca · localização negada | celular | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Busca · localização negada | desktop | `/lugar/busca` | 0 | – | 0 | – | – | – |
| Meu veículo | celular | `/meu-veiculo` | 0 | – | 0 | 0 | 0 | 9 |
| Meu veículo | desktop | `/meu-veiculo` | 0 | – | 0 | 0 | 0 | 10 |
| Meu veículo | 320 px | `/meu-veiculo` | 0 | 0 | – | – | – | – |
| Meu veículo · sugestões | celular | `/meu-veiculo` | 0 | – | 0 | – | – | – |
| Meu veículo · sugestões | desktop | `/meu-veiculo` | 0 | – | 0 | – | – | – |
| Meu veículo · sugestões | 320 px | `/meu-veiculo` | 0 | 0 | – | – | – | – |
| Meu veículo · não encontrado | celular | `/meu-veiculo` | 0 | – | 0 | – | – | – |
| Meu veículo · não encontrado | desktop | `/meu-veiculo` | 0 | – | 0 | – | – | – |
| Meu veículo · erro | celular | `/meu-veiculo` | 0 | – | 0 | 0 | 0 | 10 |
| Meu veículo · erro | desktop | `/meu-veiculo` | 0 | – | 0 | 0 | 0 | 11 |
| Resultado do modelo | celular | `/meu-veiculo/moto/…` | 0 | – | 0 | 0 | 0 | 11 |
| Resultado do modelo | desktop | `/meu-veiculo/moto/…` | 0 | – | 0 | 0 | 0 | 12 |
| Resultado do modelo | 320 px | `/meu-veiculo/moto/…` | 0 | 0 | – | – | – | – |
| Resultado do modelo · como tabela | celular | `/meu-veiculo/moto/…` | 0 | – | 0 | – | – | – |
| Resultado do modelo · como tabela | desktop | `/meu-veiculo/moto/…` | 0 | – | 0 | – | – | – |
| Resultado do modelo · sem registros | celular | `/meu-veiculo/moto/MODELO-QUE-NAO-EXISTE` | 0 | – | 0 | 0 | 0 | 6 |
| Resultado do modelo · sem registros | desktop | `/meu-veiculo/moto/MODELO-QUE-NAO-EXISTE` | 0 | – | 0 | 0 | 0 | 7 |
| Resultado do modelo · carregando | celular | `/meu-veiculo/moto/…` | 0 | – | 0 | 0 | 0 | 6 |
| Resultado do modelo · carregando | desktop | `/meu-veiculo/moto/…` | 0 | – | 0 | 0 | 0 | 7 |
| Ranking | celular | `/ranking` | 0 | – | 0 | 0 | **2** | 21 |
| Ranking | desktop | `/ranking` | 0 | – | 0 | 0 | 0 | 22 |
| Ranking | 320 px | `/ranking` | 0 | 0 | – | – | – | – |
| Ranking · seu modelo | celular | `/ranking?veiculo=moto&seu=HONDA%20CG%20160` | 0 | – | 0 | 0 | **2** | 21 |
| Ranking · seu modelo | desktop | `/ranking?veiculo=moto&seu=HONDA%20CG%20160` | 0 | – | 0 | 0 | 0 | 22 |
| Ranking · erro | celular | `/ranking` | 0 | – | 0 | 0 | 0 | 11 |
| Ranking · erro | desktop | `/ranking` | 0 | – | 0 | 0 | 0 | 12 |
| Sobre | celular | `/sobre` | 0 | – | 0 | 0 | 0 | 6 |
| Sobre | desktop | `/sobre` | 0 | – | 0 | 0 | 0 | 7 |
| Sobre | 320 px | `/sobre` | 0 | 0 | – | – | – | – |
| Página não encontrada | celular | `/nao-existe` | 0 | – | 0 | 0 | 0 | 5 |
| Página não encontrada | desktop | `/nao-existe` | 0 | – | 0 | 0 | 0 | 6 |

`–` = verificação não se aplica àquela combinação.

## Detalhe

### Lugar · mapa · celular

- foco: `summary.maplibregl-ctrl-attrib-button "Toggle attribution"` foco totalmente encoberto ou fora da tela
- foco: `a "OpenFreeMap"` foco totalmente encoberto ou fora da tela
- foco: `a "© OpenMapTiles"` foco totalmente encoberto ou fora da tela
- foco: `a "OpenStreetMap"` foco totalmente encoberto ou fora da tela
- foco parcial (permitido no AA): `button._botaoFiltros_1ly3q_113 "Abrir filtros"` 3/5 pontos visíveis
- foco parcial (permitido no AA): `div._tela_fyp5v_7 "Mapa de São Paulo com as áreas de cerca de 1 km coloridas pela quantidade de ocorrências registradas. Os mesmos números estão na tabela."` 3/5 pontos visíveis

### Lugar · mapa · desktop

- foco parcial (permitido no AA): `summary.maplibregl-ctrl-attrib-button "Toggle attribution"` 4/5 pontos visíveis

### Lugar · carregando · celular

- foco parcial (permitido no AA): `button._botaoFiltros_1ly3q_113 "Abrir filtros"` 3/5 pontos visíveis

### Lugar · erro · celular

- foco parcial (permitido no AA): `button._botaoFiltros_1ly3q_113 "Abrir filtros"` 3/5 pontos visíveis
- foco parcial (permitido no AA): `button._botao_p2coy_1 "Tentar de novo"` 3/5 pontos visíveis

### Lugar · área aberta · celular

- foco: `summary.maplibregl-ctrl-attrib-button "Toggle attribution"` foco totalmente encoberto ou fora da tela
- foco: `a "OpenFreeMap"` foco totalmente encoberto ou fora da tela
- foco: `a "© OpenMapTiles"` foco totalmente encoberto ou fora da tela
- foco: `a "OpenStreetMap"` foco totalmente encoberto ou fora da tela
- foco parcial (permitido no AA): `button._botaoFiltros_1ly3q_113 "Abrir filtros"` 3/5 pontos visíveis
- foco parcial (permitido no AA): `div._tela_fyp5v_7 "Mapa de São Paulo com as áreas de cerca de 1 km coloridas pela quantidade de ocorrências registradas. Os mesmos números estão na tabela."` 2/5 pontos visíveis

### Lugar · área aberta · desktop

- foco parcial (permitido no AA): `summary.maplibregl-ctrl-attrib-button "Toggle attribution"` 4/5 pontos visíveis

### Ranking · celular

- foco parcial (permitido no AA): `a._itemDoRanking_1sbyg_335 "6Honda PCX 150↓ caiu 28% vs. 12 meses anteriores34"` 2/5 pontos visíveis
- foco parcial (permitido no AA): `a._itemDoRanking_1sbyg_335 "7Honda CG 150↓ caiu 29% vs. 12 meses anteriores325"` 2/5 pontos visíveis

### Ranking · seu modelo · celular

- foco parcial (permitido no AA): `a._itemDoRanking_1sbyg_335 "5Honda XRE 300↓ caiu 20% vs. 12 meses anteriores35"` 3/5 pontos visíveis
- foco parcial (permitido no AA): `a._itemDoRanking_1sbyg_335 "6Honda PCX 150↓ caiu 28% vs. 12 meses anteriores34"` 2/5 pontos visíveis
