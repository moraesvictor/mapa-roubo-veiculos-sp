import { serve } from "@hono/node-server";
import { criarApp } from "./app.ts";
import { abrirDados } from "./dados.ts";

const porta = Number(process.env.PORT ?? 3001);
const arquivo = process.env.DADOS ?? new URL("../../../data/tmp/pipeline/mapa.duckdb", import.meta.url).pathname;

const dados = await abrirDados(arquivo);
serve({ fetch: criarApp(dados).fetch, port: porta }, () => {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", msg: "listening", port: porta, data_from: dados.sobre.desde, data_to: dados.sobre.atualizadoAte })}\n`);
});
