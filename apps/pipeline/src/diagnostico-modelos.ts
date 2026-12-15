import { readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { candidatosACorrecao, type ContagemDeFamilia } from "./candidatos-de-modelo.ts";
import { canonizar } from "./colunas.ts";
import { lerFamilia } from "./familias.ts";
import { extrair, normalizar } from "./transformar.ts";
import { lerPlanilha } from "./xlsx.ts";

const raiz = process.env.MAPA_DADOS ? pathToFileURL(process.env.MAPA_DADOS.replace(/\/?$/, "/")) : new URL("../../../data/", import.meta.url);
const brutos = new URL("raw/", raiz);

const arquivos = (await readdir(brutos)).filter((n) => /^VeiculosSubtraidos_\d{4}\.xlsx$/.test(n)).sort();
if (!arquivos.length) throw new Error(`Nenhum XLSX em ${brutos.pathname}. Rode antes: pnpm --filter @mapa/pipeline baixar`);

const vistos = new Set<string>();
const porFamilia = new Map<string, { contagem: Omit<ContagemDeFamilia, "textos">; textos: Map<string, number> }>();
for (const nome of arquivos) {
  await lerPlanilha(new URL(nome, brutos).pathname, (linha) => {
    const campos = canonizar(linha);
    const r = extrair(campos, vistos);
    if (!r.ok) return;
    const { veiculo } = r.extraido.ocorrencia;
    const texto = normalizar(campos.get("DESCR_MARCA_VEICULO") ?? "");
    const { marca, familia } = lerFamilia(texto, veiculo);
    if (!marca) return;
    const chave = `${veiculo}|${familia}`;
    const atual = porFamilia.get(chave) ?? { contagem: { veiculo, marca, familia, registros: 0 }, textos: new Map<string, number>() };
    atual.contagem.registros++;
    atual.textos.set(texto, (atual.textos.get(texto) ?? 0) + 1);
    porFamilia.set(chave, atual);
  });
}

const contagens: ContagemDeFamilia[] = [...porFamilia.values()].map(({ contagem, textos }) => ({
  ...contagem,
  textos: [...textos].sort((a, b) => b[1] - a[1]).map(([t]) => t),
}));
const candidatos = candidatosACorrecao(contagens);
const corrigidos = candidatos.filter((c) => c.corrigidaPara);

console.log(
  [
    `Arquivos: ${arquivos.join(", ")}`,
    `Famílias raras (< 5 registros) a distância de edição 1–2 de uma família frequente (>= 50) da mesma marca e tipo: ${candidatos.length}; já no de-para: ${corrigidos.length}`,
    "Revise cada uma antes de incluir em CORRECOES_DE_MODELO (apps/pipeline/src/familias.ts): muitas são modelos reais e raros, não erro de digitação.",
    "",
    ...candidatos.map(({ rara, parecidas, corrigidaPara }) =>
      [
        `${corrigidaPara ? "[de-para]" : "         "} ${rara.veiculo.padEnd(5)} ${String(rara.registros).padStart(2)}  ${rara.familia.padEnd(32)} ${corrigidaPara ? `=> ${corrigidaPara}` : ""}`.trimEnd(),
        `            parecidas: ${parecidas.map((p) => `${p.familia} (${p.registros}, d=${p.distancia})`).join("; ")}`,
        `            textos da SSP: ${rara.textos.slice(0, 3).join(" | ")}`,
      ].join("\n"),
    ),
  ].join("\n"),
);
