import { mkdir, readdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { construirIndice, criarCanonizador, diagnosticar, type Diagnostico } from "./casamento-ruas.ts";
import { extrairOcorrencias, type Fonte } from "./extrair.ts";
import { construirLugares, lerElementosOsm } from "./lugares.ts";
import { lerPlanilha } from "./xlsx.ts";

const raiz = process.env.MAPA_DADOS ? pathToFileURL(process.env.MAPA_DADOS.replace(/\/?$/, "/")) : new URL("../../../data/", import.meta.url);
const brutos = new URL("raw/", raiz);
const osm = new URL("tmp/osm/", raiz);
const saida = new URL("tmp/diagnosticos/", raiz);

const arquivos = (await readdir(brutos)).filter((n) => /^VeiculosSubtraidos_\d{4}\.xlsx$/.test(n)).sort();
if (!arquivos.length) throw new Error(`Nenhum XLSX em ${brutos.pathname}. Rode antes: pnpm --filter @mapa/pipeline baixar`);
const fontes: Fonte[] = arquivos.map((nome) => ({
  nome,
  ler: async (aoLer) => ({ linhas: (await lerPlanilha(new URL(nome, brutos).pathname, aoLer)).linhas }),
}));

const lugares = construirLugares(await lerElementosOsm(osm, "ruas"), await lerElementosOsm(osm, "lugares"));
const indice = construirIndice(lugares);
const canonizar = criarCanonizador(lugares);
const { ocorrencias, metadados } = await extrairOcorrencias(fontes);
const antes = diagnosticar(ocorrencias, indice);
const depois = diagnosticar(
  ocorrencias.map((o) => ({ rua: o.rua && canonizar(o.rua), h3: o.h3 })),
  indice,
);
const vedados = metadados.coordenada.vedada;
const ajustados = {
  registros: depois.comLogradouro.casaram - antes.comLogradouro.casaram,
  naVizinhanca: depois.comLogradouro.naVizinhanca - antes.comLogradouro.naVizinhanca,
};

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");
const linhaDe = (nome: string, a: Diagnostico["comLogradouro"], d: Diagnostico["comLogradouro"] | undefined) =>
  [
    nome.padEnd(16),
    String(a.registros).padStart(9),
    pct(a.casaram, a.registros).padStart(7),
    pct(d?.casaram ?? 0, d?.registros ?? 0).padStart(7),
    pct(a.naVizinhanca, a.registros).padStart(7),
    pct(d?.naVizinhanca ?? 0, d?.registros ?? 0).padStart(7),
    String(a.distintos).padStart(9),
    pct(a.distintosQueCasaram, a.distintos).padStart(7),
    pct(d?.distintosQueCasaram ?? 0, d?.distintos ?? 0).padStart(7),
  ].join(" ");

await mkdir(saida, { recursive: true });
const arquivo = new URL("casamento-ruas.json", saida);
await writeFile(
  arquivo,
  JSON.stringify(
    {
      geradoEm: new Date().toISOString(),
      arquivos,
      indiceOsm: { nomesDeRua: indice.nomes.size, apelidos: indice.apelidos.size },
      semLogradouro: { total: antes.semLogradouro, vedacaoDaSsp: vedados, vazio: antes.semLogradouro - vedados },
      antes,
      depois,
      ajustados,
    },
    null,
    2,
  ) + "\n",
);

const tipos = Object.entries(antes.porTipo).sort((a, b) => b[1].registros - a[1].registros);
const motivos = (d: Diagnostico) =>
  Object.entries(d.porMotivo).map(([m, v]) => `  ${m.padEnd(26)} ${String(v.logradouros).padStart(6)} ${String(v.registros).padStart(7)} (${pct(v.registros, d.comLogradouro.registros)})`);
console.log(
  [
    `Índice OSM: ${indice.nomes.size} nomes de rua distintos (${indice.apelidos.size} apelidos)`,
    `Registros: ${antes.registros}; sem logradouro: ${antes.semLogradouro} (${pct(antes.semLogradouro, antes.registros)}) = ${vedados} com vedação da SSP + ${antes.semLogradouro - vedados} vazios`,
    "",
    "casou = nome igual a uma rua do índice; +célula = casou e a célula H3 do registro está no trecho ou no entorno (o que a tela conta)",
    `${"tipo".padEnd(16)} ${"registros".padStart(9)} ${"casou".padStart(7)} ${"depois".padStart(7)} ${"+célula".padStart(7)} ${"depois".padStart(7)} ${"distintos".padStart(9)} ${"casou".padStart(7)} ${"depois".padStart(7)}`,
    linhaDe("TOTAL", antes.comLogradouro, depois.comLogradouro),
    ...tipos.map(([t, c]) => linhaDe(t, c, depois.porTipo[t])),
    "",
    `Registros que passaram a casar com o ajuste: ${ajustados.registros}; ${pct(ajustados.naVizinhanca, ajustados.registros)} deles caem no trecho da rua (nos que já casavam: ${pct(antes.comLogradouro.naVizinhanca, antes.comLogradouro.casaram)})`,
    "",
    "Sem casamento por motivo provável, antes do ajuste (logradouros distintos / registros):",
    ...motivos(antes),
    "",
    "Depois do ajuste ao índice OSM:",
    ...motivos(depois),
    "",
    `${depois.semCasamento.length} logradouros sem casamento mais frequentes (depois do ajuste):`,
    ...depois.semCasamento.map((s) => `  ${String(s.registros).padStart(5)}  ${s.rua.padEnd(48)} ${s.motivo}${s.sugestao ? ` -> ${s.sugestao}` : ""}`),
    "",
    `Relatório: ${arquivo.pathname}`,
  ].join("\n"),
);
