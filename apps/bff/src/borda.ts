import { createHash, timingSafeEqual } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";

export const CABECALHOS_DE_SEGURANCA: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

export const seguranca: MiddlewareHandler = async (c, next) => {
  await next();
  for (const [nome, valor] of Object.entries(CABECALHOS_DE_SEGURANCA)) c.res.headers.set(nome, valor);
};

const METODOS_CORS = "GET, HEAD";
const CABECALHOS_EXPOSTOS = "ETag, Retry-After, X-Request-Id";
const CABECALHOS_PERMITIDOS = new Set(["if-none-match", "x-request-id"]);

export function lerOrigens(valor: string | undefined): string[] {
  return (valor ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => o.length > 0);
}

export function cors(origens: readonly string[]): MiddlewareHandler {
  const permitidas = new Set(origens);
  const juntarVary = (vary: string | null) => {
    const itens = (vary ?? "").split(",").map((v) => v.trim()).filter(Boolean);
    return itens.some((v) => v.toLowerCase() === "origin") ? itens.join(", ") : [...itens, "Origin"].join(", ");
  };

  return async (c, next) => {
    if (permitidas.size === 0) return next();
    const origem = c.req.header("origin");
    const permitida = origem !== undefined && permitidas.has(origem);
    const metodoPedido = c.req.header("access-control-request-method");

    if (c.req.method === "OPTIONS" && metodoPedido !== undefined) {
      const cabecalhosPedidos = (c.req.header("access-control-request-headers") ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
      const aceito = permitida && METODOS_CORS.split(", ").includes(metodoPedido.toUpperCase()) && cabecalhosPedidos.every((h) => CABECALHOS_PERMITIDOS.has(h));
      const res = c.body(null, 204);
      res.headers.set("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
      res.headers.set("Cache-Control", "no-store");
      if (aceito && origem) {
        res.headers.set("Access-Control-Allow-Origin", origem);
        res.headers.set("Access-Control-Allow-Methods", METODOS_CORS);
        if (cabecalhosPedidos.length > 0) res.headers.set("Access-Control-Allow-Headers", cabecalhosPedidos.join(", "));
        res.headers.set("Access-Control-Max-Age", "86400");
      }
      return res;
    }

    await next();
    c.res.headers.set("Vary", juntarVary(c.res.headers.get("Vary")));
    if (permitida && origem) {
      c.res.headers.set("Access-Control-Allow-Origin", origem);
      c.res.headers.set("Access-Control-Expose-Headers", CABECALHOS_EXPOSTOS);
    }
  };
}

export type ModoDoIp = { tipo: "conexao" } | { tipo: "cloudflare" } | { tipo: "x-forwarded-for"; proxies: number };

export function modoDoIp(env: { CONFIAR_CF_CONNECTING_IP?: string; CONFIAR_X_FORWARDED_FOR?: string }): ModoDoIp {
  if (env.CONFIAR_CF_CONNECTING_IP === "1") return { tipo: "cloudflare" };
  const proxies = Number(env.CONFIAR_X_FORWARDED_FOR ?? 0);
  if (Number.isInteger(proxies) && proxies > 0) return { tipo: "x-forwarded-for", proxies };
  return { tipo: "conexao" };
}

export function criarIpDoCliente(modo: ModoDoIp, daConexao: (c: Context) => string | undefined) {
  return (c: Context): string | undefined => {
    if (modo.tipo === "cloudflare") return c.req.header("cf-connecting-ip");
    if (modo.tipo === "x-forwarded-for") {
      const cadeia = (c.req.header("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
      return cadeia[cadeia.length - modo.proxies] ?? daConexao(c);
    }
    return daConexao(c);
  };
}

export type AcessoAsMetricas = "aberto" | "desligado" | { token: string };

export function acessoAsMetricas(env: { METRICS_TOKEN?: string; NODE_ENV?: string }): AcessoAsMetricas {
  const token = env.METRICS_TOKEN?.trim();
  if (token) return { token };
  return env.NODE_ENV === "production" ? "desligado" : "aberto";
}

const resumo = (texto: string) => createHash("sha256").update(texto).digest();

export function tokenConfere(cabecalho: string | undefined, token: string) {
  const enviado = /^Bearer\s+(.+)$/i.exec(cabecalho ?? "")?.[1]?.trim();
  return enviado !== undefined && timingSafeEqual(resumo(enviado), resumo(token));
}
