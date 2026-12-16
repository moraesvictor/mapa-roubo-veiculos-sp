# Street match rate: SSP-SP `LOGRADOURO` × OpenStreetMap index (D21/D22)

The "what about my street?" query (`GET /v1/rua`) counts records whose `rua` equals the normalised name of the street picked in the search, restricted to the H3 cells of that stretch and their immediate ring. A record only shows up there if its SSP-SP street name matches an OSM street name exactly. This page measures how often that happens.

Run it with:

```bash
MAPA_DADOS=/path/to/data pnpm --filter @mapa/pipeline diagnostico:ruas
```

`MAPA_DADOS` is the folder holding `raw/VeiculosSubtraidos_*.xlsx` and `tmp/osm/{ruas,lugares}.json` (defaults to the repo's `data/`). The full report goes to `data/tmp/diagnosticos/casamento-ruas.json` (git-ignored). Only public street names and counts are reported.

## Snapshot (2026-12-15)

- Source: `VeiculosSubtraidos_2024/2025/2026.xlsx`, 110,005 allow-listed records (city of São Paulo, robbery/theft, cars and motorcycles).
- OSM index (Overpass, 2026-11-23): 46,598 distinct street names, 2,882 alternative/old names.
- Records without a street name: **5,356 (4.9%)**, all of them "VEDAÇÃO DA DIVULGAÇÃO" (withheld by SSP-SP); no empty `LOGRADOURO` in the city records.

### Match rate

"Name" = `rua` equals a street name in the index. "Name + cell" = also inside the H3 cells of a stretch with that name or the ring around them, which is what the screen counts. The 5,895 records with a street name but no coordinates (5.6%) can never pass the cell check.

| | Before | After |
|---|---:|---:|
| Records with a street name | 104,649 | 104,649 |
| Matched by name | 92,957 (**88.8%**) | 98,375 (**94.0%**) |
| Matched by name + cell | 87,120 (**83.2%**) | 92,166 (**88.1%**) |
| Distinct street names | 23,206 | 22,636 |
| Distinct names matched | 19,042 (82.1%) | 20,124 (88.9%) |

Of the 5,418 records that started matching, 93.1% fall inside the stretch of the street they were mapped to, against 93.7% for records that already matched. The adjustment lands records where an exact match would.

### By street type (records)

| Type | Records | Name, before | Name, after | Name + cell, before | Name + cell, after |
|---|---:|---:|---:|---:|---:|
| Rua | 80,776 | 89.3% | 94.6% | 84.6% | 89.6% |
| Avenida | 17,273 | 91.5% | 96.1% | 83.5% | 87.8% |
| Estrada | 1,921 | 86.5% | 94.7% | 73.3% | 80.3% |
| Praça | 1,752 | 71.3% | 76.4% | 67.3% | 72.0% |
| Travessa | 781 | 74.8% | 80.3% | 68.6% | 73.4% |
| Alameda | 665 | 92.6% | 97.0% | 83.9% | 88.0% |
| Rodovia | 417 | 90.4% | 90.7% | 49.6% | 49.9% |
| Parque | 199 | 97.5% | 98.0% | 91.5% | 92.0% |
| Acesso | 192 | 7.3% | 7.3% | 4.2% | 4.2% |
| Via | 155 | 68.4% | 68.4% | 51.0% | 51.0% |
| No type prefix | 142 | 3.5% | 7.0% | 3.5% | 6.3% |
| Others (viaduto, marginal, largo, ponte, viela…) | 376 | — | — | — | — |

Highways (`RODOVIA`, `MARGINAL`) match by name but half of their records fall outside the cells, probably because the index keeps one centre point per OSM way and highway ways span kilometres. `ACESSO` and names with no type prefix are mostly ramps and descriptions that OSM does not name.

### Unmatched records by probable cause

| Cause | Before: names / records | After: names / records |
|---|---:|---:|
| Spelling (Schmidt/Schimidt, Edgar/Edgard) | 1,544 / 4,184 (4.0%) | 902 / 2,329 (2.2%) |
| Not in the OSM index | 1,294 / 2,906 (2.8%) | 1,233 / 2,731 (2.6%) |
| Missing or extra preposition ("Antonio Camardo" × "Antonio de Camardo"), apostrophe | 559 / 1,779 (1.7%) | 5 / 15 (0.0%) |
| Alternative or old name in OSM (`alt_name`, `old_name`) | 303 / 1,241 (1.2%) | 8 / 58 (0.1%) |
| Different street type (SSP "Rua", OSM "Avenida") | 325 / 1,056 (1.0%) | 317 / 1,004 (1.0%) |
| Name cut at 40 characters by SSP-SP | 61 / 300 (0.3%) | 0 / 0 |
| Highway or marginal | 40 / 137 (0.1%) | 36 / 126 (0.1%) |
| Abbreviation (DR, CEL, STA) | 27 / 78 (0.1%) | 0 / 0 |
| No street type | 11 / 11 | 11 / 11 |

Abbreviations are rare: SSP-SP already writes "RUA", "AVENIDA", "DOUTOR" in full, and `ruaSemNumero` already expanded "AV" and "R.".

### Top 30 unmatched names, before the adjustment

| Street name (SSP-SP) | Records | Probable cause | Closest OSM name |
|---|---:|---|---|
| AVENIDA ARRAIAS DO ARAGUAIA | 72 | alternative name in OSM | RUA ARRAIAS DO ARAGUAIA |
| RUA ISABEL SCHMIDT | 67 | spelling | RUA ISABEL SCHIMIDT |
| RUA ANTONIO CAMARDO | 56 | preposition | RUA ANTONIO DE CAMARDO |
| AVENIDA GENERAL EDGAR FACO | 45 | spelling | AVENIDA GENERAL EDGARD FACO |
| RUA GUALACHOS | 45 | not in OSM | — |
| PRACA HACHIRO MIYAZAKI | 43 | not in OSM | — |
| RUA MANOEL DE MORAIS | 43 | spelling | RUA MANUEL DE MORAIS |
| AVENIDA MIGUEL IGNACIO CURI | 40 | different street type | TRAVESSA MIGUEL IGNACIO CURI |
| RUA JOAQUIM LAPAS VEIGA | 37 | spelling | RUA JOAQUIM LAPAS VEIGAS |
| RUA XAVIER KRAUSS | 37 | alternative name in OSM | RUA XAVIER KRAUS |
| AVENIDA DOUTOR ADOLPHO PINTO | 35 | alternative name in OSM | RUA DOUTOR ADOLPHO PINTO |
| RUA ADOLFO ADAM | 34 | spelling | RUA ADOLFA ADAM |
| RUA MANUEL DE PAIVA | 34 | spelling | RUA MANOEL DE PAIVA |
| AVENIDA FRANCISCO DE PAULA QUINTANILHA R | 33 | cut at 40 characters | AVENIDA FRANCISCO DE PAULA QUINTANILHA RIBEIRO |
| AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA ME | 32 | cut at 40 characters | AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA MELLO |
| AVENIDA CARDEAL MOTTA | 30 | spelling | AVENIDA CARDEAL MOTA |
| AVENIDA MARIA JOSE VASCONCELOS MANKEL | 30 | different street type | RUA MARIA JOSE VASCONCELOS MANKEL |
| RUA AGOSTINO TOGNERI | 30 | spelling | RUA AGOSTINHO TOGNERI |
| RUA FREI EUSEBIO SOLEDADE | 30 | preposition | RUA FREI EUSEBIO DE SOLEDADE |
| RUA KENKITI SHIMOMOTO | 30 | spelling | AVENIDA KENKITI SIMOMOTO |
| RUA OSVALDO PUCCI | 30 | different street type | AVENIDA OSVALDO PUCCI |
| AVENIDA NOSSA SENHORA DA ASSUNCAO | 28 | preposition | AVENIDA NOSSA SENHORA DE ASSUNCAO |
| RUA LEANDRO DUPRET | 28 | alternative name in OSM | RUA LEANDRO DUPRE |
| VIA ANHANGUERA | 28 | different street type | RODOVIA ANHANGUERA |
| AVENIDA VITOR MANZINI | 27 | not in OSM | — |
| ESTRADA ITAQUERA GUAIANAZES | 27 | alternative name in OSM | ESTRADA ITAQUERA-GUAIANASES |
| RUA DOUTOR GUILHERME CRISTOFEL | 27 | alternative name in OSM | RUA DOUTOR GUILHERME CRISTOFFEL |
| RUA GUIRA | 27 | alternative name in OSM | RUA CAMBAXIRRA |
| RUA ROMAO PUIGGARI | 27 | spelling | RUA ROMAO PULGGARI |
| AVENIDA PROFESSOR FREDERICO HERMANN JUNIOR | 26 | spelling | AVENIDA PROFESSOR FREDERICO HERMAN JUNIOR |

After the adjustment, the top of the list is spelling differences the fold below does not cover (SCHMIDT/SCHIMIDT, EDGAR/EDGARD), names missing from OSM (GUALACHOS, PRACA HACHIRO MIYAZAKI, AVENIDA VITOR MANZINI) and a different street type (AVENIDA/TRAVESSA MIGUEL IGNACIO CURI, RUA/AVENIDA OSVALDO PUCCI).

## Adjustment to the OSM index

When `data/tmp/osm/ruas.json` and `lugares.json` exist, `pnpm --filter @mapa/pipeline extrair` now rewrites each record's `rua` to the OSM street name (normalised the same way the API normalises the query) using these rules, in order, and only when the target is a single OSM name:

1. Exact name: kept.
2. Same key after dropping accents, apostrophes and prepositions (`de`, `da`, `do`…) and expanding abbreviations (`DR` → `DOUTOR`, `AV` → `AVENIDA`).
3. OSM `alt_name`, `old_name`, `official_name` or `short_name`.
4. Names of 39–40 characters that are the prefix of exactly one OSM name (SSP-SP cuts the field at 40).
5. Same key after folding common spelling variants: `MANOEL`/`MANUEL`, `Z`/`S`, `Y`/`I`, `W`/`V`, `PH`/`F`, `TH`/`T`, doubled letters.

There is no edit-distance matching and the street type is never changed. Without the OSM files the pipeline warns and keeps the SSP-SP names. `metadados.json` gains `ruasAjustadasAoOsm` with the number of records adjusted. The API contract is unchanged.

## Follow-up: highways

The "one centre point per OSM way" guess for highways was wrong. The causes were OSM splitting highways into lanes with other names (`Marginal Tietê (Expressa)`, `Avenida das Nações Unidas`) and SSP-SP putting many highway records on one generic point. See [vias-longas.md](vias-longas.md) (pt-BR).
