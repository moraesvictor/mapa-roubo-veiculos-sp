import { RespostaArea, RespostaCep, RespostaErro, RespostaGeometria, RespostaModelo, RespostaModelos, RespostaRanking, RespostaRua, RespostaSobre, RespostaZonas } from "@mapa/core";
import { latLngToCell } from "h3-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarApp, type App } from "./app.ts";
import { criarObservabilidade } from "./observabilidade.ts";
import { atuais, CENTRO, cepFalso, montarBase, VAZIA } from "./teste/fixture.ts";

let app: App;
let descartar: () => Promise<void>;

beforeAll(async () => {
  const montada = await montarBase();
  descartar = montada.descartar;
  app = criarApp(montada.base, cepFalso, criarObservabilidade({ registrar: () => undefined }));
});

afterAll(() => descartar());

const get = (caminho: string, headers: Record<string, string> = {}) => app.request(caminho, { headers });

describe("BFF", () => {
  it("health", async () => {
    expect(await (await get("/health")).json()).toEqual({ status: "ok" });
  });

  it("zonas: contrato válido, centro é zona, lotes fora, k respeitado", async () => {
    const res = await get("/v1/zonas");
    expect(res.status).toBe(200);
    const corpo = RespostaZonas.parse(await res.json());
    expect(corpo.total).toBe(atuais.length - 40);
    expect(corpo.celulas.find(([h3]) => h3 === CENTRO)).toEqual([CENTRO, 163, true]);
    expect(corpo.celulas.every(([, n]) => n >= 5)).toBe(true);
  });

  it("zonas: filtro com poucos registros não tem zonas", async () => {
    const corpo = RespostaZonas.parse(await (await get("/v1/zonas?veiculo=carro")).json());
    expect(corpo.poucosRegistros).toBe(true);
    expect(corpo.celulas.some(([, , zona]) => zona)).toBe(false);
  });

  it("zonas: mesma resposta em qualquer ordem dos valores, com ETag e 304", async () => {
    const a = await get("/v1/zonas?periodo=noite,madrugada");
    const b = await get("/v1/zonas?periodo=madrugada,noite");
    expect(await a.json()).toEqual(await b.json());
    expect(a.headers.get("cache-control")).toContain("max-age=300");
    expect(a.headers.get("etag")).toBe(b.headers.get("etag"));
    const etag = a.headers.get("etag") ?? "";
    expect((await get("/v1/zonas?periodo=noite,madrugada", { "if-none-match": etag })).status).toBe(304);
  });

  it("zonas: valor inválido dá 400 com o campo", async () => {
    const res = await get("/v1/zonas?veiculo=bicicleta");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ erro: "parâmetro inválido", campos: ["veiculo"] });
  });

  it("geometria: um polígono por célula do filtro completo, cache longo", async () => {
    const res = await get("/v1/geometria");
    const corpo = (await res.json()) as { features: { id: string; geometry: { coordinates: number[][][] } }[] };
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");
    const zonas = RespostaZonas.parse(await (await get("/v1/zonas")).json());
    expect(corpo.features.map((f) => f.id).sort()).toEqual(zonas.celulas.map(([h3]) => h3).sort());
    expect(corpo.features[0]?.geometry.coordinates[0]?.length).toBe(7);
  });

  it("área: total, períodos (sem o filtro de período), tipo de local, arredores e k", async () => {
    const corpo = RespostaArea.parse(await (await get(`/v1/area/${CENTRO}?periodo=noite`)).json());
    expect(corpo.total).toBe(152);
    expect(corpo.zona).toBe(true);
    expect(corpo.porPeriodo).toEqual({ madrugada: 8, manha: null, tarde: null, noite: 152, "hora-incerta": null });
    expect(corpo.porTipoDeLocal).toEqual({ "via-publica": 152, estacionamento: null, outros: null });
    expect(corpo.arredores.find((a) => a.direcao === "norte")?.total).toBeGreaterThanOrEqual(12);
  });

  it("área: célula inválida ou de outra resolução dá 400", async () => {
    expect((await get("/v1/area/nao-e-h3")).status).toBe(400);
    expect((await get(`/v1/area/${latLngToCell(-23.56, -46.65, 9)}`)).status).toBe(400);
  });

  it("rua: total com filtros, sem lote, e menos de 5 vira null", async () => {
    const paulista = RespostaRua.parse(await (await get("/v1/rua?nome=Avenida%20Paulista&veiculo=moto")).json());
    expect(paulista.total).toBe(150 + 8 + 3 + 12);
    expect(RespostaRua.parse(await (await get("/v1/rua?nome=Praça%20do%20Lote")).json()).total).toBeNull();
    expect(RespostaRua.parse(await (await get("/v1/rua?nome=Rua%20Rara")).json()).total).toBeNull();
    expect((await get("/v1/rua?nome=ab")).status).toBe(400);
  });

  it("rua: com as células do trecho, conta só ali e no entorno", async () => {
    const longe = RespostaRua.parse(await (await get(`/v1/rua?nome=Rua%20Augusta&celulas=${latLngToCell(-23.7, -46.75, 8)}`)).json());
    expect(longe.total).toBeNull();
    const perto = RespostaRua.parse(await (await get(`/v1/rua?nome=Rua%20Augusta&celulas=${CENTRO}`)).json());
    expect(perto.total).toBeGreaterThanOrEqual(5);
    expect((await get("/v1/rua?nome=Rua%20Augusta&celulas=xyz")).status).toBe(400);
  });

  it("cep: rua e bairro, se é em SP, 404 e 502", async () => {
    expect(RespostaCep.parse(await (await get("/v1/cep/01310200")).json())).toEqual({ cep: "01310200", logradouro: "Avenida Paulista", bairro: "Bela Vista", emSaoPaulo: true });
    expect(RespostaCep.parse(await (await get("/v1/cep/13010000")).json()).emSaoPaulo).toBe(false);
    expect((await get("/v1/cep/99999999")).status).toBe(404);
    expect((await get("/v1/cep/12345678")).status).toBe(502);
    expect((await get("/v1/cep/0131")).status).toBe(400);
  });

  it("zonas por modelo: calculadas na hora, k respeitado, sem zonas", async () => {
    const corpo = RespostaZonas.parse(await (await get("/v1/zonas?veiculo=moto&modelo=HONDA%20CG%20160")).json());
    expect(corpo.modelo).toBe("HONDA CG 160");
    expect(corpo.celulas.every(([, n, zona]) => n >= 5 && !zona)).toBe(true);
    expect(corpo.celulas.find(([h3]) => h3 === CENTRO)?.[1]).toBe(150 + 8 + 3 + 2);
    expect(RespostaZonas.parse(await (await get("/v1/zonas?modelo=SUZUKI%20RARA%20125")).json()).celulas).toEqual([]);
    expect((await get("/v1/zonas?modelo=drop%20table")).status).toBe(400);
  });

  it("área por modelo", async () => {
    const corpo = RespostaArea.parse(await (await get(`/v1/area/${CENTRO}?modelo=HONDA%20CG%20160`)).json());
    expect(corpo.total).toBe(150 + 8 + 3 + 2);
    expect(corpo.zona).toBe(false);
  });

  it("modelos: famílias identificadas com 5 ou mais e raras sem contagem", async () => {
    const corpo = RespostaModelos.parse(await (await get("/v1/modelos?veiculo=moto")).json());
    expect(corpo.modelos.map((m) => m.nome)).toEqual(["Honda CG 160"]);
    expect(corpo.raros).toEqual([{ familia: "SUZUKI RARA 125", nome: "Suzuki Rara 125" }]);
    expect((await get("/v1/modelos?veiculo=bicicleta")).status).toBe(400);
  });

  it("ranking: inclui lotes (D24), variação vs. 12 meses anteriores, outros e não identificado", async () => {
    const corpo = RespostaRanking.parse(await (await get("/v1/ranking?veiculo=moto")).json());
    const cg = atuais.filter((o) => o.veiculo === "moto" && o.familia === "HONDA CG 160").length;
    expect(corpo.itens).toEqual([{ posicao: 1, familia: "HONDA CG 160", nome: "Honda CG 160", total: cg, variacao: Math.round((cg / 100 - 1) * 1000) / 1000 }]);
    expect(corpo.outros).toEqual({ modelos: 1, ocorrencias: 3 });
    expect(corpo.naoIdentificado).toBe(6);
  });

  it("modelo: total, posição, períodos, 12 meses e 404", async () => {
    const corpo = RespostaModelo.parse(await (await get("/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160")).json());
    expect(corpo.posicao).toBe(1);
    expect(corpo.mensal.map((m) => m.mes)).toEqual(["2025-06", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);
    expect(corpo.mensal.at(-1)).toEqual({ mes: "2026-06", total: corpo.total });
    expect(corpo.porPeriodo.madrugada).toBe(8);
    expect(corpo.porPeriodo.manha).toBeNull();
    expect((await get("/v1/modelo?veiculo=moto&familia=NAO%20EXISTE")).status).toBe(404);
  });

  it("sobre: metadados da release", async () => {
    const corpo = RespostaSobre.parse(await (await get("/v1/sobre")).json());
    expect(corpo.foraDoMapa.lotes).toBe(40);
    expect(corpo.foraDoMapa.pontoGenerico).toBe(0);
    expect(corpo.fonte).toBe("teste");
  });

  it("publica o OpenAPI gerado do contrato", async () => {
    const doc = (await (await get("/openapi.json")).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths).sort()).toEqual(["/v1/area/{h3}", "/v1/cep/{cep}", "/v1/geometria", "/v1/modelo", "/v1/modelos", "/v1/ranking", "/v1/rua", "/v1/sobre", "/v1/zonas"]);
  });

  it("404 em JSON", async () => {
    const res = await get("/nada");
    expect(res.status).toBe(404);
    expect(RespostaErro.parse(await res.json()).erro).toBe("não encontrado");
  });

  it("geometria: contrato válido e 304 com o ETag", async () => {
    const res = await get("/v1/geometria");
    RespostaGeometria.parse(await res.json());
    expect((await get("/v1/geometria", { "if-none-match": res.headers.get("etag") ?? "" })).status).toBe(304);
  });

  it("área sem dados: tudo abaixo do k, sem zona", async () => {
    const res = await get(`/v1/area/${VAZIA}`);
    expect(res.status).toBe(200);
    const corpo = RespostaArea.parse(await res.json());
    expect(corpo.total).toBeNull();
    expect(corpo.zona).toBe(false);
    expect(Object.values(corpo.porPeriodo).every((n) => n === null)).toBe(true);
    expect(Object.values(corpo.porTipoDeLocal).every((n) => n === null)).toBe(true);
    expect(corpo.arredores.every((a) => a.total === null)).toBe(true);
  });

  it("zonas: modelo sem registros devolve lista vazia, não erro", async () => {
    const corpo = RespostaZonas.parse(await (await get("/v1/zonas?modelo=MODELO%20QUE%20NAO%20EXISTE")).json());
    expect(corpo.total).toBe(0);
    expect(corpo.celulas).toEqual([]);
  });

  it.each([
    ["/v1/zonas?periodo=noite,", ["periodo"]],
    [`/v1/area/${CENTRO}?tipo=assalto`, ["tipo"]],
    ["/v1/rua?nome=Avenida%20Paulista&dia=feriado", ["dia"]],
    ["/v1/rua", ["nome"]],
    ["/v1/modelos", ["veiculo"]],
    ["/v1/ranking?veiculo=moto&limite=0", ["limite"]],
    ["/v1/ranking?veiculo=moto&limite=51", ["limite"]],
    ["/v1/ranking?veiculo=moto&tipo=assalto", ["tipo"]],
    ["/v1/modelo?veiculo=moto", ["familia"]],
    ["/v1/modelo?veiculo=aviao&familia=HONDA%20CG%20160", ["veiculo"]],
  ])("filtro inválido dá 400 com o campo: %s", async (caminho, campos) => {
    const res = await get(caminho);
    expect(res.status).toBe(400);
    expect(RespostaErro.parse(await res.json())).toEqual({ erro: "parâmetro inválido", campos });
  });

  it("ranking: respeita o limite", async () => {
    const corpo = RespostaRanking.parse(await (await get("/v1/ranking?veiculo=moto&limite=1&tipo=furto")).json());
    expect(corpo.itens).toHaveLength(1);
  });

  it("ETag muda com a consulta e 304 vale pra todas as rotas com cache", async () => {
    const a = await get("/v1/rua?nome=Avenida%20Paulista");
    const b = await get("/v1/rua?nome=Rua%20Augusta");
    expect(a.headers.get("etag")).not.toBe(b.headers.get("etag"));
    for (const caminho of ["/v1/sobre", `/v1/area/${CENTRO}`, "/v1/rua?nome=Avenida%20Paulista", "/v1/modelos?veiculo=moto", "/v1/ranking?veiculo=moto", "/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160"]) {
      const res = await get(caminho);
      expect(res.headers.get("cache-control")).toContain("max-age=300");
      expect((await get(caminho, { "if-none-match": res.headers.get("etag") ?? "" })).status).toBe(304);
    }
  });

  it("cep: cache só no navegador e sem ETag (não depende da release)", async () => {
    const res = await get("/v1/cep/01310200");
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(res.headers.get("etag")).toBeNull();
  });
});
