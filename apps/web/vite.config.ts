import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { variaveisCss } from "@mapa/core";

const ID_TOKENS = "virtual:tokens.css";

function tokens(): Plugin {
  return {
    name: "tokens-do-core",
    resolveId: (id) => (id === ID_TOKENS ? `\0${ID_TOKENS}` : undefined),
    load: (id) => (id === `\0${ID_TOKENS}` ? variaveisCss() : undefined),
  };
}

const lerDoCloudflare = (arquivo: string) => readFileSync(new URL(`./cloudflare/${arquivo}`, import.meta.url), "utf8");

const CONTADOR_DE_VISITAS = {
  type: "module",
  src: "https://static.cloudflareinsights.com/beacon.min.js",
  "data-cf-beacon": JSON.stringify({ token: "2ee6c3624d884c2bb67e85341aa435ff" }),
};

function origemDaApi(api: string | undefined): string | null {
  return api && /^https?:\/\//.test(api) ? new URL(api).origin : null;
}

function cloudflare(): Plugin {
  let api: string | undefined;
  return {
    name: "cloudflare",
    apply: "build",
    configResolved: (config) => {
      api = config.env["VITE_API"] as string | undefined;
    },
    transformIndexHtml: (_html, { path }) => (path === "/index.html" ? [{ tag: "script", attrs: CONTADOR_DE_VISITAS, injectTo: "body" }] : []),
    generateBundle() {
      const origem = origemDaApi(api);
      this.emitFile({ type: "asset", fileName: "_headers", source: lerDoCloudflare("_headers").replace(" %ORIGEM_DA_API%", origem ? ` ${origem}` : "") });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: lerDoCloudflare("robots.txt") });
    },
  };
}

export default defineConfig({
  plugins: [react(), tokens(), cloudflare()],
  publicDir: new URL("../../data/tmp/pipeline/publico", import.meta.url).pathname,
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        rewrite: (caminho) => caminho.replace(/^\/api/, ""),
      },
    },
  },
  test: {
    environment: "jsdom",
  },
});
