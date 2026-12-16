import type { Resultado, TELAS } from "./varredura.ts";
import { REGRAS_DO_AXE } from "./verificacoes.ts";

interface Execucao {
  data: string;
  commit: string;
  chrome: string;
  axe: string;
  telas: typeof TELAS;
  resultados: Resultado[];
}

const NOME_DA_TELA = { celular: "celular", desktop: "desktop", reflow: "320 px" } as const;

const celula = (n: number, aplica: boolean) => (!aplica ? "–" : n === 0 ? "0" : `**${n}**`);

export function escreverRelatorio(e: Execucao): string {
  const linhas = [
    "# Varredura automática de acessibilidade",
    "",
    "Gerado por `pnpm a11y` (`scripts/a11y`). Não edite à mão: rode o script de novo. O checklist manual que usa esta varredura como evidência está em [auditoria-wcag-2.2.md](auditoria-wcag-2.2.md).",
    "",
    `Rodado em ${e.data.slice(0, 10)} no commit \`${e.commit}\`, ${e.chrome}, axe-core ${e.axe}.`,
    "",
    "## Como rodar",
    "",
    "```bash",
    "pnpm a11y",
    "```",
    "",
    "Faz o build de produção, sobe o BFF com a base real em modo leitura (`DADOS`, padrão `data/tmp/pipeline/mapa.duckdb`) e o build do web num servidor estático com `/api` apontando pro BFF, abre um Chrome headless com perfil temporário, percorre os cenários abaixo e derruba tudo no fim. Sai com código 1 se achar qualquer problema. O detalhe completo fica em `data/tmp/a11y/varredura.json` (fora do git).",
    "",
    "| Variável | Padrão | O que faz |",
    "|---|---|---|",
    "| `A11Y_PORTA_WEB` / `A11Y_PORTA_BFF` | `4600` / `4601` | Portas |",
    "| `DADOS` | `data/tmp/pipeline/mapa.duckdb` | Base do BFF (aberta só pra leitura) |",
    "| `A11Y_CENARIO` | todos | Roda só os cenários cujo nome contém o texto, sem reescrever esta página |",
    "| `CHROME_PATH` | `/usr/bin/google-chrome` | Binário do Chrome |",
    "",
    "`pnpm a11y -- --sem-build` reaproveita um build existente.",
    "",
    "## O que é verificado",
    "",
    `- **axe-core** com as regras \`${REGRAS_DO_AXE.join("`, `")}\` na página inteira, já no estado do cenário (inclui \`target-size\`, 2.5.8).`,
    "- **Foco encoberto (2.4.11)**: aperta Tab até dar a volta na página e, em cada parada, testa com `elementFromPoint` o centro e os quatro cantos do elemento focado. Nenhum ponto visível = falha; parte visível = anotado como parcial (permitido no AA).",
    "- **Reflow (1.4.10)**: na tela de 320 × 640 px (equivale a 1280 px com zoom de 400%), procura rolagem horizontal da página e elementos que passam da largura sem estar num contêiner com rolagem própria.",
    "- **Espaçamento de texto (1.4.12)**: injeta altura de linha 1,5, espaço entre letras 0,12 em, entre palavras 0,16 em e entre parágrafos 2 em, e procura texto cortado por `overflow`/reticências, texto saindo de botões e links, ou rolagem horizontal.",
    "- **Movimento reduzido**: todos os cenários rodam com `prefers-reduced-motion: reduce`.",
    "- **Estados**: carregando (respostas da API seguradas), erro (API devolvendo 500), vazio/nada encontrado, localização negada (geolocalização simulada devolvendo `PERMISSION_DENIED`).",
    "",
    "Telas: celular 390 × 844 (DPR 2, toque), desktop 1280 × 800, 320 × 640 para reflow. Foco e espaçamento só rodam no estado inicial de cada cenário (sem ação) e fora da tela de reflow; reflow só na tela de 320 px.",
    "",
    "## Resultado",
    "",
    "| Cenário | Tela | URL | axe | Reflow | Espaçamento | Foco encoberto | Foco parcial | Paradas de Tab |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of e.resultados) {
    const foco = r.foco.paradas > 0;
    linhas.push(
      `| ${r.cenario} | ${NOME_DA_TELA[r.tela]} | \`${r.url.replace(/area=[^&]+/, "area=…").replace(/moto\/[^?]+/, (m) => (m.includes("NAO-EXISTE") ? m : "moto/…"))}\` | ${celula(r.axe.length, true)} | ${celula(r.reflow.length, r.tela === "reflow")} | ${celula(r.espacamento.length, r.tela !== "reflow")} | ${celula(r.foco.encobertos.length, foco)} | ${celula(r.foco.parciais.length, foco)} | ${foco ? r.foco.paradas : "–"} |`,
    );
  }
  const comProblema = e.resultados.filter((r) => r.axe.length || r.reflow.length || r.espacamento.length || r.foco.encobertos.length || r.foco.parciais.length);
  linhas.push("", "`–` = verificação não se aplica àquela combinação.", "", "## Detalhe");
  if (!comProblema.length) linhas.push("", "Nenhum problema encontrado.");
  for (const r of comProblema) {
    linhas.push("", `### ${r.cenario} · ${NOME_DA_TELA[r.tela]}`, "");
    for (const v of r.axe) linhas.push(`- axe \`${v.id}\` (${v.impacto}${v.criterios.length ? `, ${v.criterios.join(", ")}` : ""}): ${v.ajuda}. Alvos: ${v.alvos.map((a) => `\`${a}\``).join(", ")}`);
    for (const p of r.reflow) linhas.push(`- reflow: \`${p.elemento}\` ${p.detalhe}`);
    for (const p of r.espacamento) linhas.push(`- espaçamento: \`${p.elemento}\` ${p.detalhe}`);
    for (const p of r.foco.encobertos) linhas.push(`- foco: \`${p.elemento}\` ${p.detalhe}`);
    for (const p of r.foco.parciais) linhas.push(`- foco parcial (permitido no AA): \`${p.elemento}\` ${p.detalhe}`);
  }
  return `${linhas.join("\n")}\n`;
}
