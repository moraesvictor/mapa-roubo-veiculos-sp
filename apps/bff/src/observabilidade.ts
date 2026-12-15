import { randomUUID } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { routePath } from "hono/route";

export const BALDES_DE_LATENCIA = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] as const;
export const ROTA_DESCONHECIDA = "unmatched";

const ID_ACEITO = /^[\w-]{1,64}$/;

export interface Requisicao {
  time: string;
  level: "info" | "warn" | "error";
  msg: "request";
  request_id: string;
  method: string;
  route: string;
  status: number;
  duration_ms: number;
}

export interface OpcoesDeObservabilidade {
  registrar?: (linha: string) => void;
  agora?: () => number;
  ignorar?: readonly string[];
}

export type CacheMedido = "consultas" | "cep";

interface Serie {
  contagem: number;
  soma: number;
  baldes: number[];
}

const escapar = (valor: string) => valor.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
const rotulos = (pares: Record<string, string>) => `{${Object.entries(pares).map(([k, v]) => `${k}="${escapar(v)}"`).join(",")}}`;

export function criarObservabilidade({ registrar = (linha) => process.stdout.write(`${linha}\n`), agora = () => performance.now(), ignorar = ["/metrics"] }: OpcoesDeObservabilidade = {}) {
  const requisicoes = new Map<string, number>();
  const latencias = new Map<string, Serie>();
  const naoModificados = new Map<string, number>();
  const consultasAoCache = new Map<string, number>();
  const somar = (mapa: Map<string, number>, chave: string) => mapa.set(chave, (mapa.get(chave) ?? 0) + 1);

  const contarCache = (cache: CacheMedido, resultado: "hit" | "miss") => {
    somar(consultasAoCache, JSON.stringify([cache, resultado]));
  };

  const contar = (method: string, route: string, status: number, segundos: number) => {
    const chaveDoContador = JSON.stringify([method, route, String(status)]);
    somar(requisicoes, chaveDoContador);
    if (status === 304) somar(naoModificados, route);
    const chaveDaLatencia = JSON.stringify([method, route]);
    const serie = latencias.get(chaveDaLatencia) ?? { contagem: 0, soma: 0, baldes: BALDES_DE_LATENCIA.map(() => 0) };
    serie.contagem += 1;
    serie.soma += segundos;
    BALDES_DE_LATENCIA.forEach((limite, i) => {
      if (segundos <= limite) serie.baldes[i] = (serie.baldes[i] ?? 0) + 1;
    });
    latencias.set(chaveDaLatencia, serie);
  };

  const middleware: MiddlewareHandler = async (c, next) => {
    if (ignorar.includes(c.req.path)) return next();
    const inicio = agora();
    const recebido = c.req.header("x-request-id");
    const id = recebido && ID_ACEITO.test(recebido) ? recebido : randomUUID();
    c.header("X-Request-Id", id);
    await next();
    const duracao = agora() - inicio;
    const padrao = routePath(c, -1);
    const route = padrao === "/*" || padrao === "*" || padrao === "" ? ROTA_DESCONHECIDA : padrao;
    const status = c.res.status;
    contar(c.req.method, route, status, duracao / 1000);
    const linha: Requisicao = {
      time: new Date().toISOString(),
      level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
      msg: "request",
      request_id: id,
      method: c.req.method,
      route,
      status,
      duration_ms: Math.round(duracao * 100) / 100,
    };
    registrar(JSON.stringify(linha));
  };

  const metricas = () => {
    const linhas = [
      "# HELP http_requests_total Requests handled, by method, route pattern and status.",
      "# TYPE http_requests_total counter",
      ...[...requisicoes].map(([chave, n]) => {
        const [method = "", route = "", status = ""] = JSON.parse(chave) as string[];
        return `http_requests_total${rotulos({ method, route, status })} ${n}`;
      }),
      "# HELP http_request_duration_seconds Request latency, by method and route pattern.",
      "# TYPE http_request_duration_seconds histogram",
      ...[...latencias].flatMap(([chave, serie]) => {
        const [method = "", route = ""] = JSON.parse(chave) as string[];
        return [
          ...BALDES_DE_LATENCIA.map((limite, i) => `http_request_duration_seconds_bucket${rotulos({ method, route, le: String(limite) })} ${serie.baldes[i] ?? 0}`),
          `http_request_duration_seconds_bucket${rotulos({ method, route, le: "+Inf" })} ${serie.contagem}`,
          `http_request_duration_seconds_sum${rotulos({ method, route })} ${serie.soma}`,
          `http_request_duration_seconds_count${rotulos({ method, route })} ${serie.contagem}`,
        ];
      }),
      "# HELP http_not_modified_total Conditional requests answered with 304 Not Modified, by route pattern.",
      "# TYPE http_not_modified_total counter",
      ...[...naoModificados].map(([route, n]) => `http_not_modified_total${rotulos({ route })} ${n}`),
      "# HELP bff_cache_lookups_total In-memory cache lookups, by cache and result (hit or miss).",
      "# TYPE bff_cache_lookups_total counter",
      ...[...consultasAoCache].map(([chave, n]) => {
        const [cache = "", result = ""] = JSON.parse(chave) as string[];
        return `bff_cache_lookups_total${rotulos({ cache, result })} ${n}`;
      }),
    ];
    return `${linhas.join("\n")}\n`;
  };

  return { middleware, metricas, contarCache };
}

export type Observabilidade = ReturnType<typeof criarObservabilidade>;
