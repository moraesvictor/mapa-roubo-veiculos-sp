# Auditoria WCAG 2.2 AA

Feita em 16/12/2026 sobre o build de produção com a base real. Cobre todos os critérios de nível A e AA da WCAG 2.2 (o 4.1.1 foi removido na 2.2 e não entra).

## Como foi feita

- **Varredura automática**: `pnpm a11y` (axe-core 4.14.1 com as regras `wcag2a` a `wcag22aa` e `best-practice`, mais verificações próprias de foco encoberto, reflow em 320 px e espaçamento de texto). Resultado por tela e estado em [varredura.md](varredura.md).
- **Teclado no Chrome**: Tab, Shift+Tab, Enter, Esc e setas no Chrome 154 (desktop 1280 × 800 e celular 390 × 844 emulado), conferindo ordem, foco visível, link "Pular para o conteúdo", diálogo de filtros, combobox do modelo, busca de lugar e navegação do mapa.
- **Cores**: contraste e daltonismo seguem o que está em [cores.md](cores.md), que já tem teste automatizado em `packages/core`.
- **Componentes**: `pnpm test` roda o axe em cada história do Storybook e nos testes de página.

### Telas e estados cobertos

| Tela | Estados |
|---|---|
| Início `/` | pronto, carregando |
| Lugar `/lugar` | mapa, carregando, erro, área aberta, filtros abertos, mapa com foco de teclado, localização negada |
| Busca `/lugar/busca` | vazio, sugestões, nada encontrado, localização negada |
| Tabela `/lugar/tabela` | cidade, área, erro |
| Meu veículo `/meu-veiculo` | vazio, sugestões, não encontrado, erro |
| Resultado do modelo `/meu-veiculo/:tipo/:modelo` | pronto, como tabela, sem registros, carregando |
| Ranking `/ranking` | pronto, seu modelo marcado, erro |
| Sobre `/sobre` | pronto |
| Página não encontrada | pronto |

Cada combinação roda no celular (390 × 844, toque), no desktop (1280 × 800) e, nas telas principais, em 320 × 640 para reflow. Todas com `prefers-reduced-motion: reduce`.

## Resumo

| Status | Critérios |
|---|---|
| Atende | 43 |
| Não atende | 2 |
| N/A | 10 |
| **Total** | **55** |

`pnpm a11y` ainda sai com código 1 por causa da pendência 1 (foco encoberto). Os dois que não atendem dependem de `MapaDeZonas.tsx`, que está sendo mexido em outra frente (carregamento sob demanda do mapa); ficaram como pendência.

## Critérios

### 1. Perceptível

| Critério | Nível | Status | Evidência |
|---|---|---|---|
| 1.1.1 Conteúdo não textual | A | Atende | Ícones são `aria-hidden` ao lado de texto; botões só com ícone têm `aria-label` (Aproximar, Afastar, Limpar busca, Fechar). O mapa tem nome acessível que aponta pra tabela, e o gráfico de linha do modelo tem a versão em tabela. axe sem `image-alt`/`svg-img-alt` em nenhuma tela. |
| 1.2.1 Só áudio e só vídeo (gravado) | A | N/A | Não há áudio nem vídeo. |
| 1.2.2 Legendas (gravado) | A | N/A | Não há vídeo. |
| 1.2.3 Audiodescrição ou mídia alternativa | A | N/A | Não há vídeo. |
| 1.2.4 Legendas (ao vivo) | AA | N/A | Não há transmissão ao vivo. |
| 1.2.5 Audiodescrição (gravado) | AA | N/A | Não há vídeo. |
| 1.3.1 Informações e relações | A | Atende | Cabeçalhos em ordem com um `h1` por tela, landmarks (`banner`, `nav`, `main`, `aside`), filtros em `fieldset`/`legend`, tabelas com `caption` e `th scope`, listas de ranking em `ol`. Os estados carregando e sem registros do resultado do modelo não tinham `h1`: corrigido nesta auditoria. |
| 1.3.2 Sequência com significado | A | Atende | Ordem do DOM igual à ordem visual em todas as telas (conferido com Tab no desktop e no celular). |
| 1.3.3 Características sensoriais | A | Atende | Instruções não dependem de forma, posição ou cor ("Use as setas pra escolher", "Os mesmos números estão na tabela"). |
| 1.3.4 Orientação | AA | Atende | Nenhuma tela trava retrato ou paisagem. |
| 1.3.5 Identificar o propósito da entrada | AA | N/A | Não há campo que peça dado da própria pessoa (nome, e-mail, endereço dela). A busca de lugar é de qualquer endereço e fica com `autocomplete="off"`. |
| 1.4.1 Uso de cor | A | Atende | Escala do mapa com rótulos "Menos"/"Mais" e contorno escuro (não só cor) nas concentrações; chips selecionados têm ícone de check; aba ativa tem sublinhado e `aria-current`; variação no ranking tem seta e texto. Ver [cores.md](cores.md). |
| 1.4.2 Controle de áudio | A | N/A | Não há áudio. |
| 1.4.3 Contraste (mínimo) | AA | Atende | axe `color-contrast` sem violação em nenhuma tela e estado; tokens conferidos em [cores.md](cores.md). |
| 1.4.4 Redimensionar texto | AA | Atende | Com zoom de 200% do navegador o conteúdo continua legível e sem corte (coberto também pelo reflow em 320 px, que equivale a 400%). Os tokens de texto são em `px`, então o ajuste só de "tamanho da fonte" do navegador não aumenta o texto; isso não é exigido pelo critério, ver pendência 6. |
| 1.4.5 Imagens de texto | AA | Atende | Nenhum texto em imagem; os nomes de cidade no mapa vêm do mapa-base vetorial. |
| 1.4.10 Reflow | AA | Atende | Em 320 px nenhuma tela rola na horizontal. Antes desta auditoria, Busca com sugestões (374 px) e Meu veículo (326 px) rolavam: o campo de texto impunha largura mínima. Corrigido com `min-width: 0` na caixa do campo e quebra de linha nas sugestões longas. O mapa é exceção permitida (conteúdo bidimensional). |
| 1.4.11 Contraste não textual | AA | Atende | Bordas de chips e campos com `borda-controle` (3,28:1 ou mais), anel de foco escuro com halo branco, degraus do mapa com 3:1 sobre o mapa-base. Os botões de zoom e de localização não têm borda, mas o ícone (`+`, `−`, alvo) tem contraste alto e identifica o controle; ver "A decidir". |
| 1.4.12 Espaçamento de texto | AA | Atende | Com altura de linha 1,5, letras 0,12 em, palavras 0,16 em e parágrafos 2 em, nenhum texto cortado nem rolagem horizontal (varredura, coluna "Espaçamento"). |
| 1.4.13 Conteúdo em foco ou hover | AA | Atende | Não há tooltip nem conteúdo que apareça só no hover. As listas de sugestões abrem pelo que se digita e fecham com Esc. |

### 2. Operável

| Critério | Nível | Status | Evidência |
|---|---|---|---|
| 2.1.1 Teclado | A | Atende | Tudo alcançável e acionável por teclado; o mapa tem navegação por setas entre áreas, Enter seleciona, `+`/`−` aproximam (PR #32). Busca e modelo funcionam com setas, Enter e Esc. |
| 2.1.2 Sem bloqueio do teclado | A | Atende | O diálogo de filtros prende o foco enquanto aberto (`<dialog>` modal), Esc fecha e devolve o foco a "Abrir filtros". No mapa, Esc leva ao resumo. |
| 2.1.4 Atalhos de teclado de caractere | A | Atende | `+`, `−` e setas só funcionam com o mapa em foco (permitido pelo critério). |
| 2.2.1 Tempo ajustável | A | Atende | Não há limite de tempo. O aviso "Link copiado" some em 3 s, mas é só confirmação e também sai pela região viva. |
| 2.2.2 Pausar, parar, ocultar | A | Atende | Nada se move sozinho por mais de 5 s; animações respeitam movimento reduzido. |
| 2.3.1 Três flashes | A | Atende | Não há conteúdo que pisque. |
| 2.4.1 Ignorar blocos | A | Atende | "Pular para o conteúdo" é a primeira parada de Tab, aparece no foco e leva ao `main` (conferido no Chrome). |
| 2.4.2 Página com título | A | Atende | Cada rota tem título próprio no formato "Tela · Ocorrências de veículos em SP", inclusive o nome do modelo e a página não encontrada. |
| 2.4.3 Ordem do foco | A | Atende | Ordem acompanha a leitura; o diálogo de filtros foca "Fechar filtros" ao abrir e devolve o foco ao fechar. |
| 2.4.4 Finalidade do link (em contexto) | A | Atende | Links com texto próprio ("Ver como tabela", "Entenda os dados", "Ver no ranking de motos"); "Reportar problema" avisa que abre o GitHub em nova aba. |
| 2.4.5 Várias formas | AA | Atende | Navegação principal, atalhos no início, busca de lugar, tabela e links cruzados entre modelo, ranking e mapa. |
| 2.4.6 Cabeçalhos e rótulos | AA | Atende | Rótulos visíveis em todos os campos ("Endereço, CEP ou região", "Modelo da moto"), cabeçalhos descrevem a seção. |
| 2.4.7 Foco visível | AA | Atende | Anel de foco (halo branco + contorno escuro, `outline` transparente para alto contraste) em todos os controles; cursor tracejado no mapa. |
| 2.4.11 Foco não encoberto (mínimo) | AA | Não atende | No celular, em `/lugar`, o botão de atribuição do MapLibre e seus três links ficam inteiros atrás do painel inferior (varredura: 4 paradas encobertas em "Lugar · mapa" e "Lugar · área aberta"). As demais paradas ficam visíveis ou parcialmente visíveis, o que é permitido. Pendência 1. |
| 2.5.1 Gestos de ponteiro | A | Atende | Pinça e dois dedos no mapa têm alternativa de um toque: botões Aproximar/Afastar e toque na área. |
| 2.5.2 Cancelamento do ponteiro | A | Atende | Ações disparam no `click` (soltar), padrão do navegador e do MapLibre. |
| 2.5.3 Rótulo no nome | A | Atende | Nome acessível contém o texto visível ("Filtros" → "Abrir filtros"); botões `+`/`−` são símbolos com nome "Aproximar"/"Afastar". |
| 2.5.4 Atuação por movimento | A | N/A | Nada é acionado por movimento do aparelho. |
| 2.5.7 Movimentos de arrastar | AA | Atende | Arrastar o mapa tem alternativa sem arrastar: buscar o endereço, tocar na área, Aproximar/Afastar e a tabela com os mesmos números. O painel inferior não é arrastável (rola normalmente). |
| 2.5.8 Tamanho do alvo (mínimo) | AA | Atende | axe `target-size` sem violação; controles usam `--alvo-de-toque` (44 px). Links de atribuição do mapa são texto em linha (exceção do critério). |

### 3. Compreensível

| Critério | Nível | Status | Evidência |
|---|---|---|---|
| 3.1.1 Idioma da página | A | Atende | `<html lang="pt-BR">`. |
| 3.1.2 Idioma das partes | AA | Não atende | O botão de atribuição do MapLibre tem o nome em inglês "Toggle attribution" sem `lang`, e um leitor de tela lê com pronúncia em português. Pendência 2. |
| 3.2.1 Em foco | A | Atende | Focar não muda contexto; o mapa só anuncia a área sob o cursor. |
| 3.2.2 Em entrada | A | Atende | Filtros atualizam o mapa (conteúdo), sem navegar nem abrir janela; escolher uma sugestão é ação explícita (Enter/toque). |
| 3.2.3 Navegação consistente | AA | Atende | Mesma navegação principal, na mesma ordem, em todas as telas (barra superior no desktop, abas inferiores no celular). |
| 3.2.4 Identificação consistente | AA | Atende | Mesmos componentes com mesmos nomes em todas as telas (Ver como tabela, Compartilhar, Reportar problema neste dado). |
| 3.2.6 Ajuda consistente | A | Atende | A ajuda ("Sobre", com dados e limitações) fica sempre no mesmo lugar da navegação; o aviso "Entenda os dados" e "Reportar problema" aparecem na mesma posição relativa em cada tela onde existem. |
| 3.3.1 Identificação do erro | A | Atende | "Nenhum modelo encontrado com …", "Nada encontrado", "Sem acesso à sua localização" e falhas de carga em texto, anunciados por `role="status"`/`role="alert"`. |
| 3.3.2 Rótulos ou instruções | A | Atende | Rótulo visível e dica ligada por `aria-describedby` ("Pode digitar sem acento…"). |
| 3.3.3 Sugestão de erro | AA | Atende | Modelo não encontrado sugere o mais parecido, o outro tipo de veículo e o ranking; busca sem resultado explica o que conferir. |
| 3.3.4 Prevenção de erros (legal, financeiro, dados) | AA | N/A | Não há transação nem envio de dados. |
| 3.3.7 Entrada redundante | A | Atende | Não há processo em etapas que peça a mesma informação de novo; filtros e área ficam na URL e se mantêm ao ir para a tabela e voltar. |
| 3.3.8 Autenticação acessível (mínima) | AA | N/A | Não há login. |

### 4. Robusto

| Critério | Nível | Status | Evidência |
|---|---|---|---|
| 4.1.2 Nome, função, valor | A | Atende | Chips com `aria-pressed`, combobox com `aria-expanded`/`aria-activedescendant`, abas com `aria-current`, diálogo modal nativo; axe sem `aria-*`, `button-name` ou `link-name` em nenhuma tela. |
| 4.1.3 Mensagens de status | AA | Atende | Total de ocorrências, quantidade de sugestões, "Link copiado" e anúncios do mapa em regiões `aria-live`/`role="status"`. |

## Corrigido nesta auditoria

| O quê | Critério | Onde |
|---|---|---|
| Rolagem horizontal em 320 px na busca de lugar com sugestões e em Meu veículo | 1.4.10 | `Busca.module.css`, `Veiculo.module.css` |
| Sugestões com nome longo de rua passavam da largura | 1.4.10 | `Busca.module.css` |
| Resultado do modelo sem `h1` enquanto carrega e quando não há registros | 1.3.1, boa prática | `ResultadoDoModelo.tsx` (título só para leitor de tela, com o nome do modelo da URL) |

## Pendências

1. **Atribuição do mapa encoberta no celular (2.4.11).** O controle de atribuição do MapLibre fica em `bottom-right`, atrás do painel inferior. Opções: mover o controle para cima do painel ou incluir a atribuição no próprio painel. Depende de `MapaDeZonas.tsx`, que está sendo mexido na frente de carregamento sob demanda; fazer depois que ela entrar.
2. **"Toggle attribution" em inglês (3.1.2).** Passar `locale: { "AttributionControl.ToggleAttribution": "Mostrar créditos do mapa" }` na criação do mapa em `MapaDeZonas.tsx`. Mesma dependência da pendência 1.
3. **Água fora da verificação de contraste.** Sobre represas, o degrau mais claro fica perto do mapa-base em tritanopia e acromatopsia ([cores.md](cores.md), "Known limitations"). Hoje é só informado, não reprova o teste.
4. **Teste real com leitor de tela (NVDA e VoiceOver).** Precisa de uma pessoa; vira card separado. Esta auditoria conferiu nomes, funções e regiões vivas pela árvore de acessibilidade, não a experiência falada.
5. **"Toque numa área do mapa"** aparece também no desktop, onde o certo seria "clique" ou um verbo neutro ("Escolha uma área…"). Não reprova critério, mas confunde quem usa mouse ou teclado.
6. **Tokens de texto em `px`.** Quem aumenta só o tamanho da fonte nas configurações do navegador (sem zoom) não vê diferença. Passar os tokens de texto para `rem` resolve; mexe na geração dos tokens.

## A decidir (design)

- **Borda nos botões de zoom e de localização.** Hoje são brancos sem borda sobre o mapa (contraste da forma ≈ 1,1:1). Atende 1.4.11 porque o ícone identifica o botão, mas uma borda `borda-controle` deixaria o limite do alvo claro, como já foi feito nos chips.
- **Texto da dica do mapa no desktop** (pendência 5): trocar por verbo neutro.
- **Posição da atribuição no celular** (pendência 1): acima do painel ou dentro dele.
