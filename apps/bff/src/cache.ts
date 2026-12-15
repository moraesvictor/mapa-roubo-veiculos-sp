import { createHash } from "node:crypto";
import { chaveDoFiltro, filtrosDaConsulta, type ConsultaDeFiltros } from "@mapa/core";

export const CACHE_DADOS = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=604800";
export const CACHE_CEP = "private, max-age=86400";
export const SEM_CACHE = "no-store";
export const VARY = "Accept-Encoding";

export function criarLru<V>(limite: number) {
  const itens = new Map<string, V>();
  return {
    obter(chave: string): V | undefined {
      const valor = itens.get(chave);
      if (valor === undefined) return undefined;
      itens.delete(chave);
      itens.set(chave, valor);
      return valor;
    },
    guardar(chave: string, valor: V) {
      itens.delete(chave);
      itens.set(chave, valor);
      while (itens.size > limite) {
        const maisAntiga = itens.keys().next();
        if (maisAntiga.done) break;
        itens.delete(maisAntiga.value);
      }
    },
    remover: (chave: string) => itens.delete(chave),
    limpar: () => itens.clear(),
    tamanho: () => itens.size,
  };
}

export type Lru<V> = ReturnType<typeof criarLru<V>>;

const LISTAS_DO_FILTRO = ["veiculo", "tipo", "dia", "periodo"] as const;

export function consultaNormalizada(consulta: Record<string, unknown>): string {
  const filtro = Object.fromEntries(LISTAS_DO_FILTRO.map((nome) => [nome, consulta[nome]]).filter(([, v]) => typeof v === "string")) as ConsultaDeFiltros;
  const resto = Object.entries(consulta)
    .filter(([nome, valor]) => !(LISTAS_DO_FILTRO as readonly string[]).includes(nome) && valor !== undefined)
    .map(([nome, valor]): [string, string] => [nome, nome === "celulas" ? [...new Set(String(valor).split(","))].sort().join(",") : String(valor)]);
  const partes: [string, string][] = [["filtro", chaveDoFiltro(filtrosDaConsulta(filtro))], ...resto];
  return new URLSearchParams(partes.sort(([a], [b]) => a.localeCompare(b))).toString();
}

export const etagDe = (versao: string, chave: string) => `"${versao}-${createHash("sha1").update(chave).digest("hex").slice(0, 16)}"`;

const opaco = (tag: string) =>
  tag
    .trim()
    .replace(/^W\//, "")
    .replace(/^"|"$/g, "")
    .replace(/-(gzip|deflate|br|zstd)$/, "");

export function etagQueCasa(ifNoneMatch: string | undefined, etag: string): string | null {
  if (!ifNoneMatch) return null;
  if (ifNoneMatch.trim() === "*") return etag;
  const alvo = opaco(etag);
  return ifNoneMatch.split(",").find((tag) => opaco(tag) === alvo)?.trim() ?? null;
}

export function etagDaCodificacao(etag: string | null, codificacao: string | null): string | null {
  if (!etag || !codificacao || !etag.startsWith("W/")) return etag;
  const forte = etag.slice(2);
  return forte.endsWith(`-${codificacao}"`) ? forte : `${forte.slice(0, -1)}-${codificacao}"`;
}
