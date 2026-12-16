import type { Page } from "puppeteer-core";

export const REGRAS_DO_AXE = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export interface Violacao {
  id: string;
  impacto: string;
  ajuda: string;
  criterios: string[];
  alvos: string[];
}

export interface Problema {
  elemento: string;
  detalhe: string;
}

export interface Foco {
  paradas: number;
  encobertos: Problema[];
  parciais: Problema[];
}

export interface Achados {
  axe: Violacao[];
  reflow: Problema[];
  espacamento: Problema[];
  foco: Foco;
}

declare const axe: {
  run: (
    contexto: Document,
    opcoes: object,
  ) => Promise<{ violations: { id: string; impact?: string | null; help: string; tags: string[]; nodes: { target: unknown[] }[] }[] }>;
};

export async function rodarAxe(aba: Page): Promise<Violacao[]> {
  return aba.evaluate(async (regras) => {
    const { violations } = await axe.run(document, { runOnly: { type: "tag", values: regras } });
    return violations.map((v) => ({
      id: v.id,
      impacto: v.impact ?? "",
      ajuda: v.help,
      criterios: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)),
      alvos: v.nodes.slice(0, 5).map((n) => n.target.map(String).join(" ")),
    }));
  }, REGRAS_DO_AXE);
}

const DESCREVER = `(e) => {
  const rotulo = e.getAttribute("aria-label") || (e.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 50);
  const classe = typeof e.className === "string" && e.className ? "." + e.className.split(" ")[0] : "";
  return e.tagName.toLowerCase() + classe + (rotulo ? ' "' + rotulo + '"' : "");
}`;

export async function problemasDeReflow(aba: Page): Promise<Problema[]> {
  return aba.evaluate((descrever) => {
    const nome = new Function(`return ${descrever}`)() as (e: Element) => string;
    const largura = document.documentElement.clientWidth;
    const recorta = (e: Element) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (["auto", "scroll", "hidden", "clip"].includes(s.overflowX) || s.position === "fixed") return true;
      }
      return false;
    };
    const problemas: { elemento: string; detalhe: string }[] = [];
    if (document.documentElement.scrollWidth > largura + 1)
      problemas.push({ elemento: "html", detalhe: `rolagem horizontal: ${document.documentElement.scrollWidth}px de conteúdo em ${largura}px` });
    for (const e of document.querySelectorAll("body *")) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= largura + 1 || recorta(e)) continue;
      if (e.parentElement && e.parentElement.getBoundingClientRect().right > largura + 1 && !recorta(e.parentElement)) continue;
      if (e.closest(".so-leitor-de-tela, [hidden]")) continue;
      problemas.push({ elemento: nome(e), detalhe: `vai até ${Math.round(r.right)}px` });
    }
    return problemas;
  }, DESCREVER);
}

const ESPACAMENTO = "*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}";

export async function problemasDeEspacamento(aba: Page): Promise<Problema[]> {
  const estilo = await aba.addStyleTag({ content: ESPACAMENTO });
  await new Promise((r) => setTimeout(r, 300));
  const problemas = await aba.evaluate((descrever) => {
    const nome = new Function(`return ${descrever}`)() as (e: Element) => string;
    const lista: { elemento: string; detalhe: string }[] = [];
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
      lista.push({ elemento: "html", detalhe: `rolagem horizontal com espaçamento ampliado (${document.documentElement.scrollWidth}px)` });
    for (const e of document.querySelectorAll("body *")) {
      if (e.closest(".so-leitor-de-tela, [hidden], svg, .maplibregl-map")) continue;
      const temTexto = [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!temTexto) continue;
      const s = getComputedStyle(e);
      const corta = ["hidden", "clip"].includes(s.overflowX) || ["hidden", "clip"].includes(s.overflowY) || s.textOverflow === "ellipsis";
      const el = e as HTMLElement;
      const vazaY = el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0;
      const vazaX = el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0;
      if (corta && (vazaX || vazaY)) lista.push({ elemento: nome(e), detalhe: `texto cortado (${vazaX ? "largura" : "altura"})` });
      else if (vazaY && e.matches("a, button"))
        lista.push({ elemento: nome(e), detalhe: `texto sai do controle (${el.scrollHeight}px em ${el.clientHeight}px)` });
    }
    return lista;
  }, DESCREVER);
  await estilo.evaluate((e) => e.remove());
  return problemas;
}

export async function focoEncoberto(aba: Page, limite = 80): Promise<Foco> {
  await aba.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const encobertos: Problema[] = [];
  const parciais: Problema[] = [];
  const vistos = new Set<string>();
  let paradas = 0;
  for (let i = 0; i < limite; i++) {
    await aba.keyboard.press("Tab");
    await new Promise((r) => setTimeout(r, 120));
    const estado = await aba.evaluate((descrever) => {
      const nome = new Function(`return ${descrever}`)() as (e: Element) => string;
      const alvo = document.activeElement;
      if (!alvo || alvo === document.body) return null;
      const chave = alvo.id || `${nome(alvo)}@${[...document.querySelectorAll("*")].indexOf(alvo)}`;
      const r = alvo.getBoundingClientRect();
      if (!r.width || !r.height) return { chave, nome: nome(alvo), visiveis: -1, total: 0 };
      const folga = Math.min(3, r.width / 4, r.height / 4);
      const pontos = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + folga, r.top + folga],
        [r.right - folga, r.top + folga],
        [r.left + folga, r.bottom - folga],
        [r.right - folga, r.bottom - folga],
      ];
      let visiveis = 0;
      for (const [x, y] of pontos) {
        if (x === undefined || y === undefined || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const topo = document.elementFromPoint(x, y);
        if (topo && (topo === alvo || alvo.contains(topo) || topo.contains(alvo))) visiveis++;
      }
      return { chave, nome: nome(alvo), visiveis, total: pontos.length };
    }, DESCREVER);
    if (!estado) continue;
    if (vistos.has(estado.chave)) break;
    vistos.add(estado.chave);
    paradas++;
    if (estado.visiveis === 0) encobertos.push({ elemento: estado.nome, detalhe: "foco totalmente encoberto ou fora da tela" });
    else if (estado.visiveis > 0 && estado.visiveis < estado.total) parciais.push({ elemento: estado.nome, detalhe: `${estado.visiveis}/${estado.total} pontos visíveis` });
  }
  return { paradas, encobertos, parciais };
}
