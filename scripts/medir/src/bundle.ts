import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export interface Tamanho {
  bruto: number;
  gzip: number;
  brotli: number;
}

export interface Chunk extends Tamanho {
  arquivo: string;
  tipo: "js" | "css";
  inicial: boolean;
}

export interface Bundle {
  chunks: Chunk[];
  total: Record<"js" | "css", Tamanho>;
  inicial: Record<"js" | "css", Tamanho>;
}

const somar = (lista: Tamanho[]): Tamanho => lista.reduce((a, c) => ({ bruto: a.bruto + c.bruto, gzip: a.gzip + c.gzip, brotli: a.brotli + c.brotli }), { bruto: 0, gzip: 0, brotli: 0 });

export async function medirBundle(dist: string): Promise<Bundle> {
  const html = await readFile(join(dist, "index.html"), "utf8");
  const referenciados = new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((m) => m[1]));
  const arquivos = (await readdir(join(dist, "assets"))).filter((a) => [".js", ".mjs", ".css"].includes(extname(a))).sort();
  const chunks: Chunk[] = [];
  for (const arquivo of arquivos) {
    const conteudo = await readFile(join(dist, "assets", arquivo));
    chunks.push({
      arquivo: `assets/${arquivo}`,
      tipo: extname(arquivo) === ".css" ? "css" : "js",
      inicial: referenciados.has(`assets/${arquivo}`),
      bruto: conteudo.length,
      gzip: gzipSync(conteudo, { level: 9 }).length,
      brotli: brotliCompressSync(conteudo, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    });
  }
  chunks.sort((a, b) => b.bruto - a.bruto);
  const de = (tipo: "js" | "css", soInicial: boolean) => somar(chunks.filter((c) => c.tipo === tipo && (!soInicial || c.inicial)));
  return { chunks, total: { js: de("js", false), css: de("css", false) }, inicial: { js: de("js", true), css: de("css", true) } };
}
