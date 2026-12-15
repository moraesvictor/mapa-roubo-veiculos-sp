import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { avaliarEscalaNoMapa, avaliarLegenda, avaliarPares, escalaOpacaMonotonica } from "../src/contraste.ts";
import { relatorioDeCores } from "../src/relatorio-de-cores.ts";

const pasta = new URL("../../../docs/acessibilidade/", import.meta.url).pathname;
mkdirSync(pasta, { recursive: true });
const { markdown, svgs } = relatorioDeCores();
writeFileSync(join(pasta, "cores.md"), markdown);
for (const [nome, svg] of Object.entries(svgs)) writeFileSync(join(pasta, nome), svg);

const falhas = [
  ...avaliarPares()
    .filter((r) => !r.passa)
    .map((r) => `${r.par.rotuloFrente} / ${r.par.rotuloFundo}: ${r.razao.toFixed(2)}:1 < ${r.minimo}:1`),
  ...avaliarEscalaNoMapa()
    .filter((r) => !r.informativo && !r.passa)
    .map((r) => `map over ${r.base}, ${r.visao}: ΔE00 ${r.deltas.map((d) => d.toFixed(1)).join(" ")}`),
  ...avaliarLegenda()
    .filter((r) => !r.passa)
    .map((r) => `legend, ${r.visao}: ΔE00 ${r.deltas.map((d) => d.toFixed(1)).join(" ")}`),
  ...(escalaOpacaMonotonica() ? [] : ["map scale tokens are not strictly decreasing in L*"]),
];

console.log(`docs/acessibilidade/cores.md and ${Object.keys(svgs).length} SVGs written`);
if (falhas.length) {
  console.error(falhas.join("\n"));
  process.exitCode = 1;
}
