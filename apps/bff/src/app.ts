import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  ConsultaDeFiltros,
  ConsultaDeModelo,
  ConsultaDeModelos,
  ConsultaDeRanking,
  ConsultaDeRua,
  filtrosDaConsulta,
  RESOLUCAO_H3,
  RespostaArea,
  RespostaCep,
  RespostaErro,
  RespostaGeometria,
  RespostaModelo,
  RespostaModelos,
  RespostaRanking,
  RespostaRua,
  RespostaSobre,
  RespostaZonas,
} from "@mapa/core";
import type { Context, MiddlewareHandler } from "hono";
import { compress } from "hono/compress";
import { getResolution, isValidCell } from "h3-js";
import { acessoAsMetricas, cors, seguranca, tokenConfere, type AcessoAsMetricas } from "./borda.ts";
import { CACHE_CEP, CACHE_DADOS, consultaNormalizada, criarLru, etagDaCodificacao, etagDe, etagQueCasa, SEM_CACHE, VARY } from "./cache.ts";
import type { Dados } from "./dados.ts";
import { fonteFixa, type FonteDeDados } from "./fonte.ts";
import { criarObservabilidade, type Observabilidade } from "./observabilidade.ts";
import { criarLimitador, protegerCep, type ConsultarCep, type OpcoesDoCep } from "./resiliencia.ts";

export type { ConsultarCep } from "./resiliencia.ts";

const erro400 = { 400: { description: "Parâmetro inválido", content: { "application/json": { schema: RespostaErro } } } };
const erroJson = (description: string) => ({ content: { "application/json": { schema: RespostaErro } }, description });
const naoMudou = {
  304: { description: "Não mudou desde o ETag enviado" },
  429: erroJson("Muitas requisições deste cliente; tente de novo depois do Retry-After"),
  503: erroJson("Base de dados ainda não carregada; tente de novo depois do Retry-After"),
};
const json = <T extends z.ZodType>(schema: T, descricao: string) => ({ 200: { description: descricao, content: { "application/json": { schema } } } });

const rotaZonas = createRoute({
  method: "get",
  path: "/v1/zonas",
  summary: "Ocorrências por área (H3 res 8) e zonas de concentração, nos últimos 12 meses",
  request: { query: ConsultaDeFiltros },
  responses: { ...json(RespostaZonas, "Contagens por célula"), ...naoMudou, ...erro400 },
});

const rotaGeometria = createRoute({
  method: "get",
  path: "/v1/geometria",
  summary: "Contorno de todas as células que podem aparecer no mapa (GeoJSON); muda só a cada release",
  responses: { ...json(RespostaGeometria, "GeoJSON"), ...naoMudou },
});

const rotaArea = createRoute({
  method: "get",
  path: "/v1/area/{h3}",
  summary: "Resumo de uma área: total, períodos, tipo de local e arredores",
  request: { params: z.object({ h3: z.string().describe("Célula H3 resolução 8") }), query: ConsultaDeFiltros },
  responses: { ...json(RespostaArea, "Resumo da área"), ...naoMudou, ...erro400 },
});

const rotaRua = createRoute({
  method: "get",
  path: "/v1/rua",
  summary: "Total de ocorrências da rua pesquisada (sem ranking, D22)",
  request: { query: ConsultaDeRua },
  responses: { ...json(RespostaRua, "Total da rua"), ...naoMudou, ...erro400 },
});

const rotaCep = createRoute({
  method: "get",
  path: "/v1/cep/{cep}",
  summary: "Rua e bairro de um CEP (ViaCEP). O CEP não é guardado nem registrado",
  request: { params: z.object({ cep: z.string().regex(/^\d{8}$/).describe("8 dígitos, sem hífen") }) },
  responses: { ...json(RespostaCep, "Rua e bairro"), ...erro400, 404: { description: "CEP não encontrado", content: { "application/json": { schema: RespostaErro } } }, 502: erroJson("ViaCEP fora do ar, lento ou com o circuito aberto"), 429: erroJson("Muitas consultas de CEP deste cliente") },
});

const rotaModelos = createRoute({
  method: "get",
  path: "/v1/modelos",
  summary: "Famílias de modelo com 5 ou mais ocorrências nos últimos 12 meses (pra busca do 'Meu veículo')",
  request: { query: ConsultaDeModelos },
  responses: { ...json(RespostaModelos, "Modelos"), ...naoMudou, ...erro400 },
});

const rotaRanking = createRoute({
  method: "get",
  path: "/v1/ranking",
  summary: "Modelos com mais ocorrências, com variação em relação aos 12 meses anteriores",
  request: { query: ConsultaDeRanking },
  responses: { ...json(RespostaRanking, "Ranking de modelos"), ...naoMudou, ...erro400 },
});

const rotaModelo = createRoute({
  method: "get",
  path: "/v1/modelo",
  summary: "Um modelo: total, posição, períodos do dia e evolução mês a mês",
  request: { query: ConsultaDeModelo },
  responses: { ...json(RespostaModelo, "Modelo"), ...naoMudou, ...erro400, 404: { description: "Modelo sem registros", content: { "application/json": { schema: RespostaErro } } } },
});

const rotaSobre = createRoute({
  method: "get",
  path: "/v1/sobre",
  summary: "Fonte, período e o que ficou fora do mapa nesta release",
  responses: { ...json(RespostaSobre, "Metadados da release"), ...naoMudou },
});

export const consultarViaCep: ConsultarCep = async (cep, sinal) => {
  const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { headers: { accept: "application/json" }, signal: sinal });
  if (!res.ok) return res.status === 400 ? { erro: true } : null;
  return (await res.json()) as Awaited<ReturnType<ConsultarCep>>;
};

export interface OpcoesDoApp {
  itensNoCache?: number;
  cep?: Omit<OpcoesDoCep, "contarCache">;
  ipDoCliente?: (c: Context) => string | undefined;
  limitePorMinuto?: { dados: number; cep: number };
  agora?: () => number;
  origensPermitidas?: readonly string[];
  metricas?: AcessoAsMetricas;
}

const RETRY_SEM_BASE_S = 60;

export function criarApp(
  origem: Dados | FonteDeDados,
  consultarCep: ConsultarCep = consultarViaCep,
  observabilidade: Observabilidade = criarObservabilidade(),
  { itensNoCache = 200, cep: opcoesDoCep = {}, ipDoCliente, limitePorMinuto = { dados: 600, cep: 30 }, agora = Date.now, origensPermitidas = [], metricas = acessoAsMetricas({}) }: OpcoesDoApp = {},
) {
  const fonte = "atual" in origem ? origem : fonteFixa(origem);
  const cep = protegerCep(consultarCep, { agora, ...opcoesDoCep, contarCache: (r) => observabilidade.contarCache("cep", r) });
  const limitar = { dados: criarLimitador({ porMinuto: limitePorMinuto.dados, agora }), cep: criarLimitador({ porMinuto: limitePorMinuto.cep, agora }) };
  const consultas = criarLru<Promise<unknown>>(itensNoCache);
  let versaoEmCache: string | null = null;

  const app = new OpenAPIHono({
    defaultHook: (resultado, c) => {
      if (!resultado.success) return c.json({ erro: "parâmetro inválido", campos: resultado.error.issues.map((i) => i.path.join(".")) }, 400);
    },
  });

  const base = () => {
    const dados = fonte.atual();
    if (!dados) throw new Error("base indisponível");
    return dados;
  };

  const lembrar = <T>(dados: Dados, chave: string, calcular: () => Promise<T>): Promise<T> => {
    if (versaoEmCache !== dados.versao) {
      consultas.limpar();
      versaoEmCache = dados.versao;
    }
    const guardada = consultas.obter(chave);
    if (guardada) {
      observabilidade.contarCache("consultas", "hit");
      return guardada as Promise<T>;
    }
    observabilidade.contarCache("consultas", "miss");
    const promessa = calcular();
    consultas.guardar(chave, promessa);
    promessa.catch(() => consultas.remover(chave));
    return promessa;
  };

  const condicional = (c: Context, dados: Dados, consulta: Record<string, unknown> = {}) => {
    const chave = `${c.req.path}?${consultaNormalizada(consulta)}`;
    const etag = etagDe(dados.versao, chave);
    c.header("Cache-Control", CACHE_DADOS);
    c.header("Vary", VARY);
    const casou = etagQueCasa(c.req.header("if-none-match"), etag);
    c.header("ETag", casou ?? etag);
    return { naoMudou: casou !== null, chave };
  };

  const cabecalhosFinais: MiddlewareHandler = async (c, next) => {
    await next();
    if (c.res.status >= 400) {
      c.res.headers.delete("ETag");
      c.res.headers.set("Cache-Control", SEM_CACHE);
      return;
    }
    if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", SEM_CACHE);
    const etag = etagDaCodificacao(c.res.headers.get("ETag"), c.res.headers.get("Content-Encoding"));
    if (etag) c.res.headers.set("ETag", etag);
  };

  const protecao: MiddlewareHandler = async (c, next) => {
    const ehCep = c.req.path.startsWith("/v1/cep/");
    const cliente = ipDoCliente?.(c);
    if (cliente) {
      const decisao = (ehCep ? limitar.cep : limitar.dados)(cliente);
      if (!decisao.permitido) return c.json({ erro: "muitas requisições" }, 429, { "Retry-After": String(decisao.tentarEmS) });
    }
    if (!ehCep && !fonte.atual()) return c.json({ erro: "dados indisponíveis" }, 503, { "Retry-After": String(RETRY_SEM_BASE_S) });
    return next();
  };

  app.use(observabilidade.middleware);
  app.use(cabecalhosFinais);
  app.use(seguranca);
  app.use(cors(origensPermitidas));
  app.use(compress());
  app.use("/v1/*", protecao);
  app.get("/health", (c) => c.json({ status: "ok" }));
  app.get("/healthz", async (c) => {
    const dados = fonte.atual();
    if (!dados || !(await dados.verificar())) return c.json({ status: "indisponivel" }, 503, { "Retry-After": String(RETRY_SEM_BASE_S) });
    return c.json({ status: "ok", versao: dados.versao, atualizadoAte: dados.sobre.atualizadoAte });
  });
  if (metricas !== "desligado") {
    app.get("/metrics", (c) => {
      if (metricas !== "aberto" && !tokenConfere(c.req.header("authorization"), metricas.token)) return c.json({ erro: "não autorizado" }, 401, { "WWW-Authenticate": "Bearer" });
      return c.text(observabilidade.metricas(), 200, { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
    });
  }

  const rotas = app
    .openapi(rotaZonas, async (c) => {
      const dados = base();
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      const { modelo, ...filtro } = consulta;
      return c.json(await lembrar(dados, chave, () => dados.zonas(filtrosDaConsulta(filtro), modelo)), 200);
    })
    .openapi(rotaGeometria, (c) => {
      const dados = base();
      if (condicional(c, dados).naoMudou) return c.body(null, 304);
      return c.json(dados.geometria, 200);
    })
    .openapi(rotaArea, async (c) => {
      const dados = base();
      const { h3 } = c.req.valid("param");
      if (!isValidCell(h3) || getResolution(h3) !== RESOLUCAO_H3) return c.json({ erro: "célula inválida", campos: ["h3"] }, 400);
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      const { modelo, ...filtro } = consulta;
      return c.json(await lembrar(dados, chave, () => dados.area(h3, filtrosDaConsulta(filtro), modelo)), 200);
    })
    .openapi(rotaRua, async (c) => {
      const dados = base();
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      const { nome, celulas, ...filtro } = consulta;
      return c.json(await lembrar(dados, chave, () => dados.rua(nome, filtrosDaConsulta(filtro), celulas?.split(",") ?? [])), 200);
    })
    .openapi(rotaCep, async (c) => {
      const resultado = await cep(c.req.valid("param").cep);
      if (resultado.tipo === "indisponivel") {
        return c.json({ erro: "serviço de CEP indisponível" }, 502, resultado.tentarEmS ? { "Retry-After": String(resultado.tentarEmS) } : {});
      }
      c.header("Vary", VARY);
      const { endereco } = resultado;
      if (endereco.erro) return c.json({ erro: "CEP não encontrado" }, 404);
      c.header("Cache-Control", CACHE_CEP);
      return c.json({ cep: c.req.valid("param").cep, logradouro: endereco.logradouro || null, bairro: endereco.bairro || null, emSaoPaulo: endereco.localidade === "São Paulo" && endereco.uf === "SP" }, 200);
    })
    .openapi(rotaModelos, async (c) => {
      const dados = base();
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      return c.json(await lembrar(dados, chave, () => dados.modelos(consulta.veiculo)), 200);
    })
    .openapi(rotaRanking, async (c) => {
      const dados = base();
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      const { veiculo, tipo, limite } = consulta;
      return c.json(await lembrar(dados, chave, () => dados.ranking(veiculo, filtrosDaConsulta({ ...(tipo ? { tipo } : {}) }).tiposOcorrencia, limite)), 200);
    })
    .openapi(rotaModelo, async (c) => {
      const dados = base();
      const consulta = c.req.valid("query");
      const { naoMudou: igual, chave } = condicional(c, dados, consulta);
      if (igual) return c.body(null, 304);
      const resposta = await lembrar(dados, chave, () => dados.modelo(consulta.veiculo, consulta.familia));
      if (!resposta) return c.json({ erro: "modelo sem registros" }, 404);
      return c.json(resposta, 200);
    })
    .openapi(rotaSobre, (c) => {
      const dados = base();
      if (condicional(c, dados).naoMudou) return c.body(null, 304);
      return c.json(dados.sobre, 200);
    });

  app.doc31("/openapi.json", { openapi: "3.1.0", info: { title: "BFF · Ocorrências de veículos em SP", version: "1.0.0" } });
  app.notFound((c) => c.json({ erro: "não encontrado" }, 404));
  return rotas;
}

export type App = ReturnType<typeof criarApp>;
