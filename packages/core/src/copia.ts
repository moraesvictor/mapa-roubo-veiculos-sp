import type { z } from "zod";
import { ConsultaDeFiltros, ConsultaDeModelo, ConsultaDeModelos, ConsultaDeRanking, filtrosDaConsulta } from "./contrato.ts";
import { chaveDoFiltro } from "./filtros.ts";

const LISTAS_DO_FILTRO = ["veiculo", "tipo", "dia", "periodo"] as const;

export function consultaNormalizada(consulta: Record<string, unknown>): string {
  const filtro = Object.fromEntries(LISTAS_DO_FILTRO.map((nome) => [nome, consulta[nome]]).filter(([, v]) => typeof v === "string")) as ConsultaDeFiltros;
  const resto = Object.entries(consulta)
    .filter(([nome, valor]) => !(LISTAS_DO_FILTRO as readonly string[]).includes(nome) && valor !== undefined)
    .map(([nome, valor]): [string, string] => [nome, nome === "celulas" ? [...new Set(String(valor).split(","))].sort().join(",") : String(valor)]);
  const partes: [string, string][] = [["filtro", chaveDoFiltro(filtrosDaConsulta(filtro))], ...resto];
  return new URLSearchParams(partes.sort(([a], [b]) => a.localeCompare(b))).toString();
}

export const PASTA_DA_COPIA = "/copia";
export const VERSAO_DA_COPIA = `${PASTA_DA_COPIA}/versao.json`;

const ROTAS_DA_COPIA: [RegExp, z.ZodType<Record<string, unknown>> | null][] = [
  [/^\/v1\/zonas$/, ConsultaDeFiltros],
  [/^\/v1\/area\/[0-9a-f]{15}$/, ConsultaDeFiltros],
  [/^\/v1\/geometria$/, null],
  [/^\/v1\/sobre$/, null],
  [/^\/v1\/modelos$/, ConsultaDeModelos],
  [/^\/v1\/ranking$/, ConsultaDeRanking],
  [/^\/v1\/modelo$/, ConsultaDeModelo],
];

export function resumoDoTexto(texto: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
}

export function chaveDaCopia(caminho: string): string | null {
  const url = new URL(caminho, "http://copia");
  const rota = ROTAS_DA_COPIA.find(([padrao]) => padrao.test(url.pathname));
  if (!rota) return null;
  const [, esquema] = rota;
  if (!esquema) return `${url.pathname}?${consultaNormalizada({})}`;
  const consulta = esquema.safeParse(Object.fromEntries(url.searchParams));
  return consulta.success ? `${url.pathname}?${consultaNormalizada(consulta.data)}` : null;
}

export function arquivoDaCopia(caminho: string): string | null {
  const chave = chaveDaCopia(caminho);
  if (!chave) return null;
  const rota = chave.slice(0, chave.indexOf("?"));
  return `${PASTA_DA_COPIA}${rota}/${resumoDoTexto(chave)}.json`;
}
