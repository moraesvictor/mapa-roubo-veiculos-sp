import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { criarApp, consultarViaCep } from "./app.ts";
import { acessoAsMetricas, criarIpDoCliente, lerOrigens, modoDoIp } from "./borda.ts";
import { criarFonte } from "./fonte.ts";
import { criarObservabilidade } from "./observabilidade.ts";

const porta = Number(process.env.PORT ?? 3001);
const arquivo = process.env.DADOS ?? new URL("../../../data/tmp/pipeline/mapa.duckdb", import.meta.url).pathname;
const recarregarACadaMs = Number(process.env.RECARREGAR_S ?? 60) * 1000;

const registrar = (evento: Record<string, unknown>) => process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", ...evento })}\n`);

const ipDaConexao = (c: Context) => {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
};
const ipDoCliente = criarIpDoCliente(modoDoIp(process.env), ipDaConexao);
const origensPermitidas = lerOrigens(process.env.ORIGENS_PERMITIDAS);

const fonte = criarFonte(arquivo, { registrar });
await fonte.recarregar();
setInterval(() => void fonte.recarregar(), recarregarACadaMs).unref();
process.on("SIGHUP", () => void fonte.recarregar());

serve({ fetch: criarApp(fonte, consultarViaCep, criarObservabilidade(), { ipDoCliente, origensPermitidas, metricas: acessoAsMetricas(process.env) }).fetch, port: porta }, () => {
  registrar({ msg: "listening", port: porta, data_ready: fonte.atual() !== null });
});
