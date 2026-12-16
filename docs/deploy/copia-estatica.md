# Cópia estática das respostas do BFF

Em produção o BFF roda no plano grátis do Render, que dorme depois de 15 minutos sem uso e leva cerca de 1 minuto pra acordar. Pra o site continuar útil nesse meio-tempo, o front publica junto com ele, no Cloudflare, uma cópia estática das respostas do BFF que têm combinações finitas. O front pergunta primeiro ao BFF; se ele não responde a tempo, lê a cópia.

## O que entra na cópia

Levantamento feito em 16/12/2026 com a base `hYtGag-RAE` (dados de 01/10/2025 a 30/09/2026). Tamanhos somando todos os arquivos da rota; "gzip" é a mesma soma comprimida com gzip nível 9, perto do que o navegador baixa.

| Rota | Quem chama no front | Na cópia? | Arquivos | Tamanho (bruto / gzip) |
|---|---|---|---|---|
| `/v1/sobre` | Início, Sobre | sim | 1 | 0,4 KiB / 0,3 KiB |
| `/v1/geometria` | Mapa, localização | sim | 1 | 319 KiB / 41 KiB |
| `/v1/zonas` sem modelo | Mapa, prévia dos filtros, tabela da cidade | sim, as 837 combinações de filtro (3 × 3 × 3 × 31) | 837 | 6,3 MiB / 949 KiB |
| `/v1/zonas` com modelo | "Ver no mapa" a partir do resultado do modelo | só `veiculo` + `modelo`, com os outros filtros completos, pros modelos com 5 ou mais ocorrências (o link que o app gera) | 366 | 60 KiB / 50 KiB |
| `/v1/zonas` com modelo e outros filtros | Mapa depois de mexer nos filtros com um modelo escolhido | não: seria modelos × 837 (~306 mil arquivos) | – | – |
| `/v1/area/:h3` sem filtro | Detalhe da área no mapa e na tabela | sim, uma por área do mapa | 1.166 | 448 KiB / 281 KiB |
| `/v1/area/:h3` com filtro | Detalhe da área com filtro | não: 1.166 × 837 ≈ 976 mil arquivos, muito acima do limite de 20.000 | – | – |
| `/v1/modelos` | Meu veículo | sim (carro, moto) | 2 | 50 KiB / 11 KiB |
| `/v1/ranking` | Ranking | sim: 2 veículos × 3 tipos (todos, roubo, furto), `limite=10` como o app pede | 6 | 6 KiB / 3 KiB |
| `/v1/modelo` | Resultado do modelo | sim, todas as famílias que aparecem em `/v1/modelos` (comuns e raras) | 892 | 549 KiB / 219 KiB |
| `/v1/rua` | Total da rua escolhida na busca | não: nome de rua livre + lista de células | – | – |
| `/v1/cep/:cep` | Busca por CEP | não: CEP livre, consultado no ViaCEP na hora | – | – |
| `/copia/versao.json` | – (registro) | versão e data da base, contagem por rota | 1 | 1 KiB |
| **Total da cópia** | | | **3.272** | **7,7 MiB / 1,5 MiB** |

Junto com o app (12 arquivos em `assets/`, `index.html`, `_headers`, `robots.txt`) e o índice de ruas e bairros que já era estático (`busca/`, 301 arquivos, 8,8 MiB), a publicação tem **3.588 arquivos e 18,8 MiB**: 18% do limite de 20.000 arquivos do plano grátis. O maior arquivo é um pedaço do índice de busca (583 KiB), longe do limite de 25 MiB por arquivo.

O que fica de fora mostra a mensagem "O serviço está acordando", com "Tentar de novo".

## Como a cópia é gerada

```bash
pnpm copia
```

O script fica em `scripts/copia-estatica` e não no pipeline porque ele **não recalcula nada**: abre `data/tmp/pipeline/mapa.duckdb`, monta o próprio app do BFF em memória (`criarApp` de `apps/bff`) e grava o corpo de cada resposta como veio. Assim o arquivo é, byte a byte, o que o BFF responderia. O pipeline não pode depender do BFF (o BFF já usa o pipeline nos testes), por isso um pacote à parte.

- Cada resposta é validada com o esquema do `@mapa/core` antes de ser gravada.
- O nome do arquivo sai da mesma chave que o BFF usa no ETag: caminho + consulta normalizada (`consultaNormalizada`, que saiu de `apps/bff/src/cache.ts` e foi pro `@mapa/core`). Filtros equivalentes (`periodo=noite,madrugada` e `periodo=madrugada,noite`, ou filtro completo e sem filtro) caem no mesmo arquivo. O nome é um resumo de 16 dígitos hexadecimais dessa chave: `/copia/v1/zonas/<resumo>.json`, `/copia/v1/area/<h3>/<resumo>.json`. O gerador para com erro se duas chaves diferentes caírem no mesmo arquivo.
- A cópia é escrita numa pasta temporária e só troca de lugar no fim. Se o BFF falhar no meio, a cópia anterior fica intacta.
- `copia/versao.json` registra a versão da base (a mesma de `/healthz`), as datas e quantos arquivos e bytes cada rota gerou.
- Destino padrão: `data/tmp/pipeline/publico/copia`, que é a pasta pública do Vite. O `pnpm build` copia tudo pra `apps/web/dist/copia`. `DADOS` e `COPIA` mudam a origem e o destino.
- Leva uns 45 s na base completa.

`scripts/copia-estatica/src/gerar.test.ts` gera a cópia a partir da base de teste do BFF e compara o arquivo com a resposta do BFF pra 17 consultas (cada rota, filtros em outra ordem, filtro completo, modelo), confere que área com filtro, CEP e rua ficam de fora e que uma falha não deixa a pasta pela metade.

## Como o front usa

`apps/web/src/dados/api.ts`:

1. Rota na cópia: pergunta ao BFF com limite de **4 s**. Rota fora da cópia: espera até 20 s, porque não há plano B.
2. Erro de rede, tempo esgotado, resposta 5xx (503, 502 do Render acordando) ou corpo que não é o JSON esperado: lê `/copia/...`. 4xx (400, 404, 429) não cai pra cópia.
3. Depois de cair pra cópia uma vez, durante 30 s as rotas da cópia vão direto nela, sem esperar os 4 s de novo. Passado isso, tenta o BFF outra vez; quando ele responde, o aviso some.
4. Arquivo que não existe na cópia: no Cloudflare, com o fallback de SPA, ele volta como o `index.html` com 200. O front só aceita a cópia se o JSON passar no esquema; senão mostra "O serviço está acordando".
5. Enquanto houver dados vindos da cópia, aparece um aviso flutuante, com `role="status"`, ícone e texto ("Mostrando a última versão publicada. Algumas buscas podem demorar."), que pode ser fechado. Ele não empurra o conteúdo, pra não causar mudança de layout (CLS).

## Quando gerar de novo

Sempre que a base mudar (rodada mensal do pipeline), antes do build do front: `pnpm --filter @mapa/pipeline extrair` → `pnpm copia` → `pnpm build` → publicar. Se o BFF ganhar uma base nova e o front não for publicado, a cópia fica com a release anterior até a próxima publicação.
