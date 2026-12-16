import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarApp, type OpcoesDoApp } from "./app.ts";
import { acessoAsMetricas, CABECALHOS_DE_SEGURANCA, criarIpDoCliente, lerOrigens, modoDoIp } from "./borda.ts";
import { criarObservabilidade } from "./observabilidade.ts";
import { cepFalso, montarBase } from "./teste/fixture.ts";

let base: Awaited<ReturnType<typeof montarBase>>;

beforeAll(async () => {
  base = await montarBase();
});

afterAll(() => base.descartar());

const FRONT = "https://mapa.exemplo.workers.dev";

function montar(opcoes: OpcoesDoApp = {}) {
  const linhas: string[] = [];
  const app = criarApp(base.base, cepFalso, criarObservabilidade({ registrar: (l) => linhas.push(l) }), opcoes);
  const pedir = (caminho: string, init: RequestInit = {}) => app.request(caminho, init);
  return { pedir, linhas };
}

describe("CORS", () => {
  it("sem origens configuradas não manda cabeçalho de CORS", async () => {
    const res = await montar().pedir("/v1/sobre", { headers: { origin: FRONT } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("libera só a origem configurada, expõe o ETag e varia por Origin sem perder Accept-Encoding", async () => {
    const { pedir } = montar({ origensPermitidas: lerOrigens(`${FRONT}/ , https://outro.exemplo`) });
    const res = await pedir("/v1/sobre", { headers: { origin: FRONT } });
    expect(res.headers.get("access-control-allow-origin")).toBe(FRONT);
    expect(res.headers.get("access-control-expose-headers")).toContain("ETag");
    expect(res.headers.get("etag")).not.toBeNull();
    expect(res.headers.get("vary")).toBe("Accept-Encoding, Origin");
    const estranha = await pedir("/v1/sobre", { headers: { origin: "https://atacante.workers.dev" } });
    expect(estranha.status).toBe(200);
    expect(estranha.headers.get("access-control-allow-origin")).toBeNull();
    expect(estranha.headers.get("vary")).toContain("Origin");
  });

  it("preflight aceita só GET e HEAD da origem configurada", async () => {
    const { pedir } = montar({ origensPermitidas: [FRONT] });
    const preflight = (origem: string, metodo: string, cabecalhos?: string) =>
      pedir("/v1/zonas", { method: "OPTIONS", headers: { origin: origem, "access-control-request-method": metodo, ...(cabecalhos ? { "access-control-request-headers": cabecalhos } : {}) } });
    const ok = await preflight(FRONT, "GET", "if-none-match");
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe(FRONT);
    expect(ok.headers.get("access-control-allow-methods")).toBe("GET, HEAD");
    expect(ok.headers.get("access-control-allow-headers")).toBe("if-none-match");
    for (const negado of [await preflight(FRONT, "POST"), await preflight("https://atacante.workers.dev", "GET"), await preflight(FRONT, "GET", "authorization")]) {
      expect(negado.status).toBe(204);
      expect(negado.headers.get("access-control-allow-origin")).toBeNull();
      expect(negado.headers.get("access-control-allow-methods")).toBeNull();
    }
  });

  it("respostas de erro também levam o CORS, pro front ler o 429 e o Retry-After", async () => {
    const { pedir } = montar({ origensPermitidas: [FRONT], ipDoCliente: () => "203.0.113.9", limitePorMinuto: { dados: 1, cep: 1 } });
    await pedir("/v1/sobre", { headers: { origin: FRONT } });
    const bloqueada = await pedir("/v1/sobre", { headers: { origin: FRONT } });
    expect(bloqueada.status).toBe(429);
    expect(bloqueada.headers.get("access-control-allow-origin")).toBe(FRONT);
    expect(bloqueada.headers.get("access-control-expose-headers")).toContain("Retry-After");
  });
});

describe("/metrics", () => {
  it("sem token e fora de produção fica aberto; em produção sem token fica desligado", () => {
    expect(acessoAsMetricas({})).toBe("aberto");
    expect(acessoAsMetricas({ NODE_ENV: "production" })).toBe("desligado");
    expect(acessoAsMetricas({ NODE_ENV: "production", METRICS_TOKEN: " segredo " })).toEqual({ token: "segredo" });
  });

  it("desligado responde 404", async () => {
    const res = await montar({ metricas: "desligado" }).pedir("/metrics");
    expect(res.status).toBe(404);
  });

  it("com token exige Bearer certo", async () => {
    const { pedir } = montar({ metricas: { token: "token-de-teste" } });
    for (const authorization of [undefined, "Bearer errado", "Basic token-de-teste", "Bearer token-de-teste-e-mais"]) {
      const res = await pedir("/metrics", { headers: authorization ? { authorization } : {} });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.text()).not.toContain("http_requests_total");
    }
    const ok = await pedir("/metrics", { headers: { authorization: "Bearer token-de-teste" } });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("http_requests_total");
  });
});

describe("IP do cliente", () => {
  const ipNa = async (env: Parameters<typeof modoDoIp>[0], headers: Record<string, string>) => {
    const ip = criarIpDoCliente(modoDoIp(env), () => "10.0.0.1");
    const app = new Hono().get("/", (c) => c.text(ip(c) ?? "nenhum"));
    return (await app.request("/", { headers })).text();
  };

  it("por padrão usa a conexão e ignora os cabeçalhos", async () => {
    expect(await ipNa({}, { "x-forwarded-for": "198.51.100.1", "cf-connecting-ip": "198.51.100.2" })).toBe("10.0.0.1");
  });

  it("atrás de um proxy usa o último endereço do X-Forwarded-For, que o cliente não consegue forjar", async () => {
    expect(await ipNa({ CONFIAR_X_FORWARDED_FOR: "1" }, { "x-forwarded-for": "6.6.6.6, 198.51.100.1" })).toBe("198.51.100.1");
    expect(await ipNa({ CONFIAR_X_FORWARDED_FOR: "1" }, { "x-forwarded-for": "198.51.100.1" })).toBe("198.51.100.1");
  });

  it("com dois proxies confiáveis pula o último salto", async () => {
    expect(await ipNa({ CONFIAR_X_FORWARDED_FOR: "2" }, { "x-forwarded-for": "6.6.6.6, 198.51.100.1, 172.16.0.9" })).toBe("198.51.100.1");
  });

  it("sem o cabeçalho cai pra conexão; valor inválido desliga", async () => {
    expect(await ipNa({ CONFIAR_X_FORWARDED_FOR: "1" }, {})).toBe("10.0.0.1");
    expect(await ipNa({ CONFIAR_X_FORWARDED_FOR: "sim" }, { "x-forwarded-for": "198.51.100.1" })).toBe("10.0.0.1");
  });

  it("CONFIAR_CF_CONNECTING_IP continua valendo", async () => {
    expect(await ipNa({ CONFIAR_CF_CONNECTING_IP: "1" }, { "cf-connecting-ip": "198.51.100.2" })).toBe("198.51.100.2");
  });

  it("limita por cliente atrás do proxy sem registrar o IP", async () => {
    const ip = criarIpDoCliente(modoDoIp({ CONFIAR_X_FORWARDED_FOR: "1" }), () => "10.0.0.1");
    const { pedir, linhas } = montar({ ipDoCliente: ip, limitePorMinuto: { dados: 1, cep: 1 } });
    const de = (cliente: string) => pedir("/v1/sobre", { headers: { "x-forwarded-for": `6.6.6.6, ${cliente}` } });
    expect((await de("198.51.100.1")).status).toBe(200);
    expect((await de("198.51.100.1")).status).toBe(429);
    expect((await de("198.51.100.3")).status).toBe(200);
    expect(linhas.join("\n")).not.toMatch(/198\.51\.100|6\.6\.6\.6/);
  });
});

describe("cabeçalhos de segurança", () => {
  it("vão em respostas de dados, de erro e no health", async () => {
    const { pedir } = montar();
    for (const caminho of ["/v1/sobre", "/v1/zonas?veiculo=bicicleta", "/nao-existe", "/healthz"]) {
      const res = await pedir(caminho);
      for (const [nome, valor] of Object.entries(CABECALHOS_DE_SEGURANCA)) expect(res.headers.get(nome)).toBe(valor);
    }
  });
});
