import { copyFile, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RespostaZonas } from "@mapa/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarApp, type ConsultarCep, type OpcoesDoApp } from "./app.ts";
import { CACHE_DADOS, criarLru } from "./cache.ts";
import type { Dados } from "./dados.ts";
import { criarFonte, type FonteDeDados } from "./fonte.ts";
import { criarObservabilidade } from "./observabilidade.ts";
import { CENTRO, cepFalso, montarBase } from "./teste/fixture.ts";

let v1: Awaited<ReturnType<typeof montarBase>>;
let v2: Awaited<ReturnType<typeof montarBase>>;

beforeAll(async () => {
  v1 = await montarBase();
  v2 = await montarBase({ processadoEm: "2026-12-23T12:00:00Z" });
});

afterAll(async () => {
  await v1.descartar();
  await v2.descartar();
});

function montar(origem: Dados | FonteDeDados = v1.base, opcoes: OpcoesDoApp = {}, consultarCep: ConsultarCep = cepFalso) {
  const linhas: string[] = [];
  const app = criarApp(origem, consultarCep, criarObservabilidade({ registrar: (l) => linhas.push(l) }), opcoes);
  const get = (caminho: string, headers: Record<string, string> = {}) => app.request(caminho, { headers });
  const metricas = async () => (await get("/metrics")).text();
  return { app, get, metricas, linhas };
}

const contador = (texto: string, serie: string) => Number(texto.split("\n").find((l) => l.startsWith(`${serie} `))?.split(" ")[1] ?? 0);

describe("ETag", () => {
  it("é forte, estável entre instâncias e igual para a mesma consulta em outra ordem ou com o filtro completo", async () => {
    const a = await montar().get("/v1/zonas?periodo=noite,madrugada&veiculo=moto");
    const b = await montar().get("/v1/zonas?veiculo=moto&periodo=madrugada,noite,noite");
    const etag = a.headers.get("etag") ?? "";
    expect(etag).toMatch(/^"[\w-]+"$/);
    expect(b.headers.get("etag")).toBe(etag);
    const vazio = await montar().get("/v1/zonas");
    const completo = await montar().get("/v1/zonas?veiculo=carro,moto&tipo=furto,roubo");
    expect(completo.headers.get("etag")).toBe(vazio.headers.get("etag"));
    expect((await montar().get(`/v1/rua?nome=Rua%20Augusta&celulas=${CENTRO},${CENTRO}`)).headers.get("etag")).toBe(
      (await montar().get(`/v1/rua?celulas=${CENTRO}&nome=Rua%20Augusta`)).headers.get("etag"),
    );
  });

  it("muda com a rota e com a consulta", async () => {
    const { get } = montar();
    const etags = await Promise.all(["/v1/zonas", "/v1/zonas?veiculo=moto", `/v1/area/${CENTRO}`, "/v1/sobre", "/v1/geometria"].map(async (c) => (await get(c)).headers.get("etag")));
    expect(new Set(etags).size).toBe(etags.length);
  });

  it("resposta comprimida continua forte, com o sufixo da codificação, e qualquer forma do ETag dá 304", async () => {
    const { get } = montar();
    const simples = (await get("/v1/geometria")).headers.get("etag") ?? "";
    const comprimida = await get("/v1/geometria", { "accept-encoding": "gzip" });
    expect(comprimida.headers.get("content-encoding")).toBe("gzip");
    const etag = comprimida.headers.get("etag") ?? "";
    expect(etag).toBe(`${simples.slice(0, -1)}-gzip"`);
    for (const enviado of [simples, etag, `W/${etag}`, `"outro", ${etag}`, "*"]) {
      const res = await get("/v1/geometria", { "if-none-match": enviado, "accept-encoding": "gzip" });
      expect(res.status).toBe(304);
      expect(await res.text()).toBe("");
    }
    expect((await get("/v1/geometria", { "if-none-match": '"outro"' })).status).toBe(200);
  });

  it("304 sai antes da consulta, com os mesmos cabeçalhos de cache, e entra na métrica", async () => {
    const { get, metricas } = montar();
    const primeira = await get(`/v1/area/${CENTRO}?veiculo=moto`);
    const segunda = await get(`/v1/area/${CENTRO}?veiculo=moto`, { "if-none-match": primeira.headers.get("etag") ?? "" });
    expect(segunda.status).toBe(304);
    expect(segunda.headers.get("etag")).toBe(primeira.headers.get("etag"));
    expect(segunda.headers.get("cache-control")).toBe(CACHE_DADOS);
    expect(segunda.headers.get("vary")).toBe("Accept-Encoding");
    const texto = await metricas();
    expect(contador(texto, 'http_not_modified_total{route="/v1/area/:h3"}')).toBe(1);
    expect(contador(texto, 'bff_cache_lookups_total{cache="consultas",result="miss"}')).toBe(1);
    expect(contador(texto, 'bff_cache_lookups_total{cache="consultas",result="hit"}')).toBe(0);
  });

  it("troca de versão da base muda o ETag, ignora o ETag antigo e esvazia o cache de consultas", async () => {
    let atual = v1.base;
    const { get, metricas } = montar({ atual: () => atual });
    const antes = await get("/v1/zonas");
    await get("/v1/zonas");
    expect(contador(await metricas(), 'bff_cache_lookups_total{cache="consultas",result="hit"}')).toBe(1);
    atual = v2.base;
    const depois = await get("/v1/zonas", { "if-none-match": antes.headers.get("etag") ?? "" });
    expect(depois.status).toBe(200);
    expect(depois.headers.get("etag")).not.toBe(antes.headers.get("etag"));
    expect(depois.headers.get("etag")).toContain(v2.base.versao);
    expect(contador(await metricas(), 'bff_cache_lookups_total{cache="consultas",result="miss"}')).toBe(2);
  });
});

describe("Cache-Control por rota", () => {
  it.each([
    ["/v1/zonas", CACHE_DADOS],
    ["/v1/geometria", CACHE_DADOS],
    [`/v1/area/${CENTRO}`, CACHE_DADOS],
    ["/v1/rua?nome=Avenida%20Paulista", CACHE_DADOS],
    ["/v1/modelos?veiculo=moto", CACHE_DADOS],
    ["/v1/ranking?veiculo=moto", CACHE_DADOS],
    ["/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160", CACHE_DADOS],
    ["/v1/sobre", CACHE_DADOS],
    ["/v1/cep/01310200", "private, max-age=86400"],
    ["/v1/cep/99999999", "no-store"],
    ["/v1/cep/12345678", "no-store"],
    ["/v1/zonas?veiculo=bicicleta", "no-store"],
    ["/v1/modelo?veiculo=moto&familia=NAO%20EXISTE", "no-store"],
    ["/health", "no-store"],
    ["/healthz", "no-store"],
    ["/metrics", "no-store"],
    ["/openapi.json", "no-store"],
    ["/nada", "no-store"],
  ])("%s → %s", async (caminho, politica) => {
    const res = await montar().get(caminho);
    expect(res.headers.get("cache-control")).toBe(politica);
    if (politica === CACHE_DADOS) {
      expect(res.headers.get("etag")).not.toBeNull();
      expect(res.headers.get("vary")).toBe("Accept-Encoding");
    } else {
      expect(res.headers.get("etag")).toBeNull();
    }
  });
});

describe("cache de consultas", () => {
  it("segunda consulta igual vem da memória e o LRU respeita o limite", async () => {
    const { get, metricas } = montar(v1.base, { itensNoCache: 1 });
    const a = await (await get("/v1/zonas?veiculo=moto")).json();
    expect(await (await get("/v1/zonas?veiculo=moto")).json()).toEqual(a);
    await get("/v1/ranking?veiculo=moto");
    await get("/v1/zonas?veiculo=moto");
    const texto = await metricas();
    expect(contador(texto, 'bff_cache_lookups_total{cache="consultas",result="hit"}')).toBe(1);
    expect(contador(texto, 'bff_cache_lookups_total{cache="consultas",result="miss"}')).toBe(3);
  });

  it("LRU descarta o menos usado", () => {
    const lru = criarLru<number>(2);
    lru.guardar("a", 1);
    lru.guardar("b", 2);
    lru.obter("a");
    lru.guardar("c", 3);
    expect([lru.obter("a"), lru.obter("b"), lru.obter("c")]).toEqual([1, undefined, 3]);
  });
});

describe("CEP", () => {
  it("guarda em memória por CEP, sem CDN, e não registra o CEP", async () => {
    const consultar = vi.fn(cepFalso);
    const { get, metricas, linhas } = montar(v1.base, {}, consultar);
    expect((await get("/v1/cep/01310200")).status).toBe(200);
    expect((await get("/v1/cep/01310200")).status).toBe(200);
    expect((await get("/v1/cep/99999999")).status).toBe(404);
    expect((await get("/v1/cep/99999999")).status).toBe(404);
    expect(consultar).toHaveBeenCalledTimes(2);
    const texto = await metricas();
    expect(contador(texto, 'bff_cache_lookups_total{cache="cep",result="hit"}')).toBe(2);
    expect(linhas.join("\n")).not.toMatch(/\b(01310200|99999999)\b/);
    expect(texto).not.toMatch(/\b(01310200|99999999)\b/);
  });

  it("ViaCEP lento estoura o timeout e devolve a mensagem de sempre", async () => {
    const lento: ConsultarCep = () => new Promise(() => undefined);
    const { get } = montar(v1.base, { cep: { timeoutMs: 30 } }, lento);
    const inicio = performance.now();
    const res = await get("/v1/cep/01310200");
    expect(performance.now() - inicio).toBeLessThan(1000);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ erro: "serviço de CEP indisponível" });
  });

  it("circuito abre depois de falhas seguidas, não chama o ViaCEP enquanto aberto e fecha depois de uma sonda boa", async () => {
    let relogio = 0;
    let fora = true;
    const consultar = vi.fn<ConsultarCep>(async (cep, sinal) => {
      if (fora) throw new Error("fora do ar");
      return cepFalso(cep, sinal);
    });
    const { get } = montar(v1.base, { agora: () => relogio, cep: { falhasParaAbrir: 2, abertoPorMs: 30_000 } }, consultar);
    expect((await get("/v1/cep/01310200")).status).toBe(502);
    expect((await get("/v1/cep/01310200")).status).toBe(502);
    const aberto = await get("/v1/cep/01310200");
    expect(aberto.status).toBe(502);
    expect(aberto.headers.get("retry-after")).toBe("30");
    expect(await aberto.json()).toEqual({ erro: "serviço de CEP indisponível" });
    expect(consultar).toHaveBeenCalledTimes(2);
    relogio = 31_000;
    fora = false;
    expect((await get("/v1/cep/01310200")).status).toBe(200);
    expect((await get("/v1/cep/13010000")).status).toBe(200);
    expect(consultar).toHaveBeenCalledTimes(4);
  });
});

describe("health check e base ausente", () => {
  it("/healthz confere a base e diz a versão", async () => {
    const res = await montar().get("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", versao: v1.base.versao, atualizadoAte: v1.base.sobre.atualizadoAte });
  });

  it("sem base: /healthz e rotas de dados dão 503 sem cache, /health e CEP seguem de pé", async () => {
    const { get } = montar({ atual: () => null });
    const saude = await get("/healthz");
    expect(saude.status).toBe(503);
    expect(saude.headers.get("retry-after")).toBe("60");
    const zonas = await get("/v1/zonas");
    expect(zonas.status).toBe(503);
    expect(await zonas.json()).toEqual({ erro: "dados indisponíveis" });
    expect(zonas.headers.get("cache-control")).toBe("no-store");
    expect(zonas.headers.get("etag")).toBeNull();
    expect((await get("/health")).status).toBe(200);
    expect((await get("/v1/cep/01310200")).status).toBe(200);
  });

  it("fonte começa sem arquivo, carrega quando ele aparece e troca de versão quando o pipeline grava outro", async () => {
    const pasta = await mkdtemp(join(tmpdir(), "bff-fonte-"));
    const arquivo = join(pasta, "mapa.duckdb");
    const eventos: Record<string, unknown>[] = [];
    const fonte = criarFonte(arquivo, { registrar: (e) => eventos.push(e), fecharDepoisDeMs: 0 });
    try {
      await fonte.recarregar();
      expect(fonte.atual()).toBeNull();
      const { get } = montar(fonte);
      expect((await get("/healthz")).status).toBe(503);

      await copyFile(v1.arquivo, arquivo);
      await fonte.recarregar();
      expect(fonte.atual()?.versao).toBe(v1.base.versao);
      const res = await get("/v1/zonas");
      expect(res.status).toBe(200);
      RespostaZonas.parse(await res.json());
      expect((await get("/healthz")).status).toBe(200);

      await copyFile(v2.arquivo, `${arquivo}.novo`);
      await rename(`${arquivo}.novo`, arquivo);
      await fonte.recarregar();
      expect(fonte.atual()?.versao).toBe(v2.base.versao);
      expect((await get("/v1/zonas")).headers.get("etag")).toContain(v2.base.versao);
      expect(eventos.map((e) => e.msg)).toEqual(["data unavailable", "data loaded", "data loaded"]);
    } finally {
      fonte.fechar();
      await rm(pasta, { recursive: true, force: true });
    }
  });
});

describe("limite por cliente", () => {
  it("dá 429 com Retry-After depois do limite, separado para CEP, sem registrar o IP", async () => {
    const { get, linhas } = montar(v1.base, { ipDoCliente: () => "203.0.113.7", limitePorMinuto: { dados: 2, cep: 1 } });
    expect((await get("/v1/sobre")).status).toBe(200);
    expect((await get("/v1/sobre")).status).toBe(200);
    const bloqueada = await get("/v1/sobre");
    expect(bloqueada.status).toBe(429);
    expect(Number(bloqueada.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(bloqueada.headers.get("cache-control")).toBe("no-store");
    expect((await get("/v1/cep/01310200")).status).toBe(200);
    expect((await get("/v1/cep/01310200")).status).toBe(429);
    expect((await get("/healthz")).status).toBe(200);
    expect(linhas.join("\n")).not.toContain("203.0.113.7");
  });

  it("sem IP conhecido não limita", async () => {
    const { get } = montar(v1.base, { limitePorMinuto: { dados: 1, cep: 1 } });
    expect((await get("/v1/sobre")).status).toBe(200);
    expect((await get("/v1/sobre")).status).toBe(200);
  });
});
