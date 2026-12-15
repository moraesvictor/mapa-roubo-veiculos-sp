import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarApp, type App } from "./app.ts";
import type { Dados } from "./dados.ts";
import { BALDES_DE_LATENCIA, criarObservabilidade, ROTA_DESCONHECIDA, type Requisicao } from "./observabilidade.ts";
import { CENTRO, cepFalso, montarBase } from "./teste/fixture.ts";

let base: Dados;
let descartar: () => Promise<void>;
let linhas: string[];
let relogio: number;
let app: App;

const novoApp = (dados: Dados = base) =>
  criarApp(
    dados,
    cepFalso,
    criarObservabilidade({
      registrar: (linha) => linhas.push(linha),
      agora: () => {
        relogio += 7;
        return relogio;
      },
    }),
  );

beforeAll(async () => {
  ({ base, descartar } = await montarBase());
});

afterAll(() => descartar());

beforeEach(() => {
  linhas = [];
  relogio = 0;
  app = novoApp();
});

const registros = () => linhas.map((l) => JSON.parse(l) as Requisicao);
const metricas = async () => (await app.request("/metrics")).text();

describe("logs estruturados", () => {
  it("uma linha JSON por requisição, com a rota-padrão em vez da URL", async () => {
    await app.request(`/v1/area/${CENTRO}?periodo=noite&veiculo=moto`);
    expect(linhas).toHaveLength(1);
    const [registro] = registros();
    expect(registro).toEqual({
      time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      level: "info",
      msg: "request",
      request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      method: "GET",
      route: "/v1/area/:h3",
      status: 200,
      duration_ms: 7,
    });
  });

  it("nunca registra rua, CEP, query, IP nem user-agent", async () => {
    const cabecalhos = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Navegador/123.4", "x-forwarded-for": "203.0.113.77, 10.0.0.1", "x-real-ip": "203.0.113.77", cookie: "sessao=segredo", referer: "https://exemplo.com/?cep=01310200" };
    await app.request("/v1/rua?nome=Avenida%20Paulista&celulas=" + CENTRO, { headers: cabecalhos });
    await app.request("/v1/cep/01310200", { headers: cabecalhos });
    await app.request("/v1/cep/12345678", { headers: cabecalhos });
    await app.request("/v1/zonas?modelo=HONDA%20CG%20160", { headers: cabecalhos });
    const tudo = linhas.join("\n");
    for (const proibido of ["Paulista", "PAULISTA", "01310200", "12345678", CENTRO, "HONDA", "?", "203.0.113", "10.0.0.1", "Mozilla", "Navegador", "segredo", "exemplo.com"]) expect(tudo).not.toContain(proibido);
    expect(registros().map((r) => [r.route, r.status])).toEqual([
      ["/v1/rua", 200],
      ["/v1/cep/:cep", 200],
      ["/v1/cep/:cep", 502],
      ["/v1/zonas", 200],
    ]);
    for (const r of registros()) expect(Object.keys(r).sort()).toEqual(["duration_ms", "level", "method", "msg", "request_id", "route", "status", "time"]);
  });

  it("rota inexistente vira um rótulo fixo, sem o caminho pedido", async () => {
    await app.request("/admin/01310200/senha");
    const [registro] = registros();
    expect(registro?.route).toBe(ROTA_DESCONHECIDA);
    expect(registro?.status).toBe(404);
    expect(registro?.level).toBe("warn");
    expect(linhas.join()).not.toContain("01310200");
  });

  it("400 sai como warn e 500 como error, sem a mensagem do erro", async () => {
    app = novoApp({ ...base, zonas: async () => Promise.reject(new Error("falha com Rua Secreta 123")) });
    await app.request("/v1/zonas?veiculo=bicicleta");
    await app.request("/v1/zonas");
    expect(registros().map((r) => [r.status, r.level])).toEqual([
      [400, "warn"],
      [500, "error"],
    ]);
    expect(linhas.join()).not.toContain("Secreta");
  });

  it("aceita X-Request-Id seguro do cliente, troca o que não for e devolve no cabeçalho", async () => {
    const aceito = await app.request("/health", { headers: { "x-request-id": "abc-123_XYZ" } });
    const trocado = await app.request("/health", { headers: { "x-request-id": "Rua Augusta, 500 {\"x\":1}" } });
    expect(aceito.headers.get("x-request-id")).toBe("abc-123_XYZ");
    expect(trocado.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(registros().map((r) => r.request_id)).toEqual(["abc-123_XYZ", trocado.headers.get("x-request-id")]);
    expect(linhas).toHaveLength(2);
  });
});

describe("métricas Prometheus", () => {
  it("contador por rota-padrão e status, histograma de latência e /metrics fora da conta", async () => {
    await app.request(`/v1/area/${CENTRO}`);
    await app.request(`/v1/area/${CENTRO}?periodo=noite`);
    await app.request("/v1/area/nao-e-h3");
    await app.request("/nada");
    await app.request("/metrics");
    const res = await app.request("/metrics");
    expect(res.headers.get("content-type")).toBe("text/plain; version=0.0.4; charset=utf-8");
    const texto = await res.text();
    expect(texto).toContain('http_requests_total{method="GET",route="/v1/area/:h3",status="200"} 2');
    expect(texto).toContain('http_requests_total{method="GET",route="/v1/area/:h3",status="400"} 1');
    expect(texto).toContain(`http_requests_total{method="GET",route="${ROTA_DESCONHECIDA}",status="404"} 1`);
    expect(texto).not.toContain('route="/metrics"');
    expect(texto).not.toContain(CENTRO);
    expect(texto).toContain('http_request_duration_seconds_bucket{method="GET",route="/v1/area/:h3",le="0.005"} 0');
    expect(texto).toContain('http_request_duration_seconds_bucket{method="GET",route="/v1/area/:h3",le="0.01"} 3');
    expect(texto).toContain('http_request_duration_seconds_bucket{method="GET",route="/v1/area/:h3",le="+Inf"} 3');
    expect(texto).toContain('http_request_duration_seconds_count{method="GET",route="/v1/area/:h3"} 3');
    expect(texto).toMatch(/http_request_duration_seconds_sum\{method="GET",route="\/v1\/area\/:h3"\} 0\.021/);
    expect(linhas).toHaveLength(4);
  });

  it("formato de exposição válido: HELP/TYPE, baldes acumulados e em ordem", async () => {
    await app.request("/health");
    const texto = await metricas();
    expect(texto.endsWith("\n")).toBe(true);
    expect(texto).toContain("# TYPE http_requests_total counter");
    expect(texto).toContain("# TYPE http_request_duration_seconds histogram");
    const baldes = texto.split("\n").filter((l) => l.startsWith('http_request_duration_seconds_bucket{method="GET",route="/health"'));
    expect(baldes.map((l) => /le="([^"]+)"/.exec(l)?.[1])).toEqual([...BALDES_DE_LATENCIA.map(String), "+Inf"]);
    const valores = baldes.map((l) => Number(l.split(" ").at(-1)));
    expect(valores).toEqual([...valores].sort((a, b) => a - b));
    for (const linha of texto.split("\n").filter((l) => l && !l.startsWith("#"))) expect(linha).toMatch(/^[a-z_]+\{[^}]*\} [0-9.e+-]+$/);
  });

  it("/metrics não aparece no OpenAPI do contrato", async () => {
    const doc = (await (await app.request("/openapi.json")).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).not.toContain("/metrics");
  });
});
