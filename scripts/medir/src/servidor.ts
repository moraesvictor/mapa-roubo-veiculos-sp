import { readFile, stat } from "node:fs/promises";
import { createServer, request, type Server } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".webmanifest": "application/manifest+json",
};

const COMPRIMIVEIS = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".webmanifest"]);

interface Comprimido {
  bruto: Buffer;
  br?: Buffer;
  gzip?: Buffer;
}

export async function servirEstatico({ raiz, porta, portaDaApi }: { raiz: string; porta: number; portaDaApi: number }): Promise<Server> {
  const cache = new Map<string, Comprimido>();

  const carregar = async (arquivo: string) => {
    const pronto = cache.get(arquivo);
    if (pronto) return pronto;
    const bruto = await readFile(arquivo);
    const entrada: Comprimido = COMPRIMIVEIS.has(extname(arquivo))
      ? { bruto, br: brotliCompressSync(bruto, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }), gzip: gzipSync(bruto, { level: 9 }) }
      : { bruto };
    cache.set(arquivo, entrada);
    return entrada;
  };

  const existe = async (arquivo: string) => (await stat(arquivo).catch(() => null))?.isFile() ?? false;

  const servidor = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const proxy = request(
        { host: "127.0.0.1", port: portaDaApi, method: req.method, path: url.pathname.slice(4) + url.search || "/", headers: req.headers },
        (resposta) => {
          res.writeHead(resposta.statusCode ?? 502, resposta.headers);
          resposta.pipe(res);
        },
      );
      proxy.on("error", () => {
        res.writeHead(502).end();
      });
      req.pipe(proxy);
      return;
    }

    void (async () => {
      const caminho = normalize(decodeURIComponent(url.pathname));
      const candidato = join(raiz, caminho);
      if (!candidato.startsWith(raiz + sep) && candidato !== raiz) return res.writeHead(403).end();
      const arquivo = (await existe(candidato)) ? candidato : extname(caminho) ? null : join(raiz, "index.html");
      if (!arquivo) return res.writeHead(404).end();
      const conteudo = await carregar(arquivo);
      const aceita = String(req.headers["accept-encoding"] ?? "");
      const [corpo, codificacao] = conteudo.br && aceita.includes("br") ? [conteudo.br, "br"] : conteudo.gzip && aceita.includes("gzip") ? [conteudo.gzip, "gzip"] : [conteudo.bruto, undefined];
      res.writeHead(200, {
        "Content-Type": TIPOS[extname(arquivo)] ?? "application/octet-stream",
        "Content-Length": corpo.length,
        "Cache-Control": arquivo.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
        ...(codificacao ? { "Content-Encoding": codificacao, Vary: "Accept-Encoding" } : {}),
      });
      res.end(req.method === "HEAD" ? undefined : corpo);
    })().catch(() => res.writeHead(500).end());
  });

  await new Promise<void>((resolver, rejeitar) => {
    servidor.once("error", rejeitar);
    servidor.listen(porta, "127.0.0.1", resolver);
  });
  return servidor;
}
