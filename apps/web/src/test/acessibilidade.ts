import axe from "axe-core";

export const REGRAS_DO_AXE = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export async function violacoesDeAcessibilidade(container: Element, opcoes: axe.RunOptions = {}) {
  const { violations } = await axe.run(container, { ...opcoes, runOnly: { type: "tag", values: REGRAS_DO_AXE } });
  return violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} elemento(s))`);
}
