// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (arquivo: string) => readFileSync(new URL(`../${arquivo}`, import.meta.url), "utf8");
const wrangler = JSON.parse(ler("wrangler.jsonc")) as { main?: string; assets: Record<string, unknown> };
const cabecalhos = ler("cloudflare/_headers");
const regras = cabecalhos.split("\n").filter((l) => l.startsWith("/"));
const valorDe = (regra: string, nome: string) => {
  const bloco = cabecalhos.split(/\n(?=\/)/).find((b) => b.startsWith(`${regra}\n`)) ?? "";
  return bloco.split("\n").find((l) => l.trim().startsWith(`${nome}:`))?.split(": ").slice(1).join(": ");
};

describe("configuração do Cloudflare", () => {
  it("serve só arquivos estáticos, com fallback de SPA e sem rodar Worker antes", () => {
    expect(wrangler.main).toBeUndefined();
    expect(wrangler.assets).toMatchObject({ directory: "./dist", not_found_handling: "single-page-application" });
    expect(wrangler.assets).not.toHaveProperty("run_worker_first");
  });

  it("respeita os limites do _headers (100 regras, 2.000 caracteres por linha)", () => {
    expect(regras.length).toBeLessThanOrEqual(100);
    expect(Math.max(...cabecalhos.split("\n").map((l) => l.length))).toBeLessThan(2000);
  });

  it("libera no CSP o basemap que o mapa carrega", () => {
    const mapa = ler("src/mapa/MapaDeZonas.tsx");
    const estilo = /ESTILO_BASE = "([^"]+)"/.exec(mapa)?.[1] ?? "";
    const csp = valorDe("/*", "Content-Security-Policy") ?? "";
    expect(csp).toContain(`connect-src 'self' ${new URL(estilo).origin}`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
  });

  it("libera no CSP só o contador de visitas do Cloudflare, sem abrir pra outros scripts", () => {
    const contador = /src: "(https:[^"]+)"/.exec(ler("vite.config.ts"))?.[1] ?? "";
    const csp = valorDe("/*", "Content-Security-Policy") ?? "";
    expect(csp).toContain(`script-src 'self' ${new URL(contador).origin};`);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/cloudflareinsights\.com/);
  });

  it("cache longo só pros arquivos com hash e curto pra cópia estática", () => {
    expect(valorDe("/assets/*", "Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(valorDe("/copia/*", "Cache-Control")).toBe("public, max-age=300, stale-while-revalidate=86400");
    expect(valorDe("/*", "Cache-Control")).toBeUndefined();
  });
});
