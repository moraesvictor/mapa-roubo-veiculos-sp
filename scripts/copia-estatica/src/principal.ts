import { resolve } from "node:path";
import { criarApp } from "@mapa/bff/src/app.ts";
import { abrirDados } from "@mapa/bff/src/dados.ts";
import { criarObservabilidade } from "@mapa/bff/src/observabilidade.ts";
import { gerarCopia } from "./gerar.ts";

const raiz = new URL("../../../", import.meta.url).pathname;
const arquivo = resolve(raiz, process.env.DADOS ?? "data/tmp/pipeline/mapa.duckdb");
const destino = resolve(raiz, process.env.COPIA ?? "data/tmp/pipeline/publico/copia");

const inicio = performance.now();
const dados = await abrirDados(arquivo);
try {
  const copia = await gerarCopia(criarApp(dados, async () => null, criarObservabilidade({ registrar: () => undefined })), destino);
  console.log(JSON.stringify({ destino, segundos: Math.round((performance.now() - inicio) / 100) / 10, ...copia }, null, 2));
} finally {
  dados.fechar();
}
