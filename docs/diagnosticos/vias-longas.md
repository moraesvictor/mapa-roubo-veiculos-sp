# Rodovias e marginais na contagem por área

O diagnóstico de casamento de ruas ([casamento-ruas.md](casamento-ruas.md)) mostrou que rodovias e marginais casavam pelo nome, mas só metade dos registros caía nas células H3 do trecho, que é o que a busca "e a minha rua?" (`GET /v1/rua`) conta. A suspeita era o índice guardar só o centro de cada via do OSM. Medindo, o problema tinha duas causas diferentes, e só uma delas tem conserto sem inventar localização.

## O que estava errado

1. **O índice não juntava as pistas.** No OSM, a Marginal Tietê está quase toda como `Marginal Tietê (Expressa)` e `Marginal Tietê (Central)`; o nome que a SSP usa, `Marginal Tietê`, aparece em poucos trechos (5 células). A Anhanguera dentro da capital está como `Rodovia Comunicador Silvio Santos - Pista Lateral`, com `alt_name` `Rodovia Anhanguera`; o nome exato `Rodovia Anhanguera` tinha 2 células. A pista local da Marginal Pinheiros é `Avenida das Nações Unidas` com `alt_name` `Marginal Pinheiros - Pista Local`. O registro casava pelo nome com o trechinho certo e caía fora dele.
2. **A SSP põe registros diferentes no mesmo ponto.** Na Anhanguera, 43 registros têm exatamente a mesma coordenada, com números de 1 a 15000 (km 1, km 17, km 25…). Na Fernão Dias, 40 registros num ponto só, do km 10 ao km 89. Esse ponto representa a via inteira, não o lugar do fato. Isso também acontece em avenidas e estradas longas (tabela abaixo).

O centro por via do OSM não era o problema principal: as vias do OSM já vêm picadas em trechos curtos, e usar o traçado inteiro mudou pouco (tabela abaixo).

## Regras

### Índice de ruas (`apps/pipeline/src/lugares.ts`)

- Cada via do OSM entra com todas as células H3 (resolução 8) por onde passa o traçado, não só a do centro. O `osm:baixar` passa a pedir `out tags geom`. Sem traçado no arquivo (arquivo antigo), usa o centro como antes.
- Em via expressa (nome começando com `Rodovia`, `Marginal`, `Avenida Marginal`, `Via Marginal`, ou com `SP-`/`BR-` e número), o sufixo de pista sai do nome: `(Expressa)`, `(Central)`, `(Local)`, `(Pista …)` e `- Pista …`. As pistas viram um trecho só com o nome da via; o nome da pista fica como apelido, para a busca continuar achando.
- Se um nome alternativo da via (`alt_name`, `official_name`, `short_name`, `old_name`), sem o sufixo de pista, é de via expressa, o traçado também entra no trecho desse nome. Assim `Avenida das Nações Unidas` continua existindo e também cobre `Marginal Pinheiros`; a pista lateral da Silvio Santos cobre `Rodovia Anhanguera`.
- Rua comum não muda de nome nem ganha células de apelido.

### Ponto genérico (`apps/pipeline/src/transformar.ts`, `detectarPontosGenericos`)

- Agrupa os registros pela rua (já ajustada ao OSM) e pela coordenada exata da SSP.
- O número do endereço vira metros. Em via expressa, número menor que 1000 é km (17 → 17 000 m); o resto é metro. Zero, vazio e "S/N" não entram na conta.
- Se, no mesmo ponto, o menor e o maior número ficam a mais de 2 km um do outro (`EXTENSAO_MAXIMA_DO_PONTO_M`), o ponto é genérico. Todos os registros dele ficam sem célula H3.
- **Não inventamos coordenada.** Não interpolamos km ao longo do traçado nem movemos o registro para outro lugar: sem localização confiável, o registro sai do mapa, das zonas de concentração e da contagem por trecho de rua. Continua no total de ocorrências, no ranking de modelos e na rua (`rua` não muda).
- O número e a coordenada só são usados durante a extração; nenhum dos dois vai para a base.
- `metadados.json` ganha `pontosGenericos: { pontos, registros }`, e `GET /v1/sobre` ganha `foraDoMapa.pontoGenerico` (0 em base antiga).

## Antes e depois (2026-12-16)

Fontes: `VeiculosSubtraidos_2024/2025/2026.xlsx` (110 005 registros da capital) e OSM baixado em 2026-12-16 com traçado. As quatro colunas usam o mesmo arquivo do OSM; "antes" refaz o índice como o `main` faz (um centro por via, sem juntar pistas). "Contado no trecho" = o nome casa e a célula do registro está no trecho ou no anel em volta, que é o que a tela soma.

| Tipo | Registros | Com coordenada | Contado no trecho, antes | Juntando pistas | + traçado | + ponto genérico | Saem do mapa (ponto genérico) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Via expressa (rodovia, marginal, SP/BR) | 635 | 551 | 265 | 391 | 391 | 178 | 293 |
| Rodovia | 417 | 343 | 207 | 280 | 280 | 104 | 213 |
| Marginal | 85 | 83 | 16 | 55 | 55 | 35 | 43 |
| Avenida | 17 147 | 15 776 | 15 060 | 15 074 | 15 096 | 12 646 | 2 490 |
| Estrada | 1 926 | 1 774 | 1 547 | 1 547 | 1 556 | 1 069 | 536 |
| Rua | 80 909 | 77 018 | 72 486 | 72 486 | 72 520 | 71 628 | 934 |
| Todos com logradouro | 104 649 | 98 754 | 92 163 | 92 289 | 92 354 | 88 267 | 4 358 |

- Das 551 ocorrências de via expressa com coordenada, as que caem no trecho certo passam de 265 (48%) para 391 (71%). Dessas 391, 213 estão num ponto genérico; ficam 178 com localização confiável.
- No mapa inteiro, os registros com célula H3 passam de 98 754 para 94 396 (−4 358, 704 pontos genéricos).
- O índice de busca fica 4% maior (1,20 MB → 1,24 MB em brotli, somando as fatias; mediana da fatia de 810 para 826 bytes). O trecho com mais células tem 41 (o limite da API é 200).

### Vias com mais registros

| Via (SSP) | Registros | Com coordenada | Antes | Juntando pistas + traçado | + ponto genérico | Células do trecho, antes → depois |
|---|---:|---:|---:|---:|---:|---|
| Rodovia Fernão Dias | 102 | 70 | 58 | 58 | 14 | 1 trecho → 22 células |
| Rodovia Anhanguera | 79 | 79 | 6 | 79 | 32 | 2 trechos de 1 → 24 |
| Rodovia Raposo Tavares | 62 | 38 | 37 | 37 | 16 | 1 trecho → 16 |
| Rodovia dos Imigrantes | 57 | 45 | 37 | 37 | 15 | 1 trecho → 11 |
| Marginal Pinheiros | 39 | 37 | 6 | 31 | 18 | 2 trechos → 31 |
| Marginal Tietê | 24 | 24 | 10 | 24 | 17 | 3 trechos → 39 |

## O que continua fora

- Registros sem coordenada (Fernão Dias: 32 de 102; Raposo: 24 de 62) não têm como entrar em área nenhuma.
- Nomes que a SSP escreve e o OSM não tem: `MARGINAL RODOVIA AYRTON SENNA` (20), `VIA ANHANGUERA` (28), `SP-070` (16), `RODOVIA BR 381` (9). O `ref` do OSM (`SP-070`, `SP-330;BR-050`) poderia virar apelido, mas o mesmo `ref` cobre vias diferentes (`SP-015` é a Tietê e a Pinheiros), então ficou de fora.
- A regra do ponto genérico vale para qualquer via, não só rodovia: 2 490 dos 4 358 registros são de avenida.

## Como medir de novo

```bash
pnpm --filter @mapa/pipeline osm:baixar ruas
pnpm --filter @mapa/pipeline busca
pnpm --filter @mapa/pipeline diagnostico:ruas
pnpm --filter @mapa/pipeline extrair
```

O `diagnostico:ruas` dá a coluna "+ ponto genérico" por tipo de via (a extração já tira a célula dos pontos genéricos); o `extrair` mostra `pontosGenericos` no resumo. A tabela de antes foi medida com um script avulso que refaz o índice com o `lugares.ts` do `main`.
