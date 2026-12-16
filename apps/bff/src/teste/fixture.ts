import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Ocorrencia } from "@mapa/core";
import { carregar } from "@mapa/pipeline/carregar";
import { calcularZonas, janelaDe12Meses } from "@mapa/pipeline/zonas";
import { cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import type { ConsultarCep } from "../app.ts";
import { abrirDados, type Dados } from "../dados.ts";

export const CENTRO = latLngToCell(-23.5614, -46.6558, 8);
const [lat, lon] = cellToLatLng(CENTRO);
export const AO_NORTE = latLngToCell(lat + 0.012, lon, 8);
export const LONGE = latLngToCell(-23.75, -46.7, 8);
export const VAZIA = latLngToCell(-23.9, -46.8, 8);
const vizinhas = gridDisk(CENTRO, 4).filter((c) => c !== CENTRO && c !== AO_NORTE);

function ocorrencia(h3: string, extra: Partial<Ocorrencia> = {}): Ocorrencia {
  return {
    tipo: "furto",
    veiculo: "moto",
    familia: "HONDA CG 160",
    data: "2026-06-15",
    tipo_dia: "dia-util",
    periodo: "noite",
    periodo_origem: "calculado",
    hora: 20,
    h3,
    tipo_local: "via-publica",
    rua: "AVENIDA PAULISTA",
    local_confiavel: true,
    ...extra,
  };
}

const repetir = (n: number, f: () => Ocorrencia) => Array.from({ length: n }, f);
export const atuais: Ocorrencia[] = [
  ...vizinhas.flatMap((c, i) => repetir(1 + (i % 3), () => ocorrencia(c, { veiculo: "carro", rua: "RUA AUGUSTA" }))),
  ...repetir(150, () => ocorrencia(CENTRO)),
  ...repetir(8, () => ocorrencia(CENTRO, { periodo: "madrugada", tipo_local: "estacionamento" })),
  ...repetir(3, () => ocorrencia(CENTRO, { periodo: "manha" })),
  ...repetir(12, () => ocorrencia(AO_NORTE)),
  ...repetir(40, () => ocorrencia(CENTRO, { local_confiavel: false, rua: "PRACA DO LOTE" })),
  ...repetir(2, () => ocorrencia(CENTRO, { rua: "RUA RARA" })),
  ...repetir(3, () => ocorrencia(LONGE, { familia: "SUZUKI RARA 125", rua: "RUA LONGE" })),
  ...repetir(6, () => ocorrencia(LONGE, { familia: "HONDA (MODELO NAO IDENTIFICADO)", rua: "RUA LONGE" })),
];
const antigos: Ocorrencia[] = repetir(100, () => ocorrencia(LONGE, { data: "2025-06-15", rua: "RUA LONGE" }));
export const dados = [...atuais, ...antigos];

export const cepFalso: ConsultarCep = async (cep) => {
  if (cep === "01310200") return { logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" };
  if (cep === "13010000") return { logradouro: "Rua X", bairro: "Centro", localidade: "Campinas", uf: "SP" };
  if (cep === "99999999") return { erro: "true" };
  throw new Error("fora do ar");
};

export async function montarBase({ processadoEm = "2026-11-23T12:00:00Z" }: { processadoEm?: string } = {}): Promise<{ base: Dados; arquivo: string; descartar: () => Promise<void> }> {
  const pasta = await mkdtemp(join(tmpdir(), "bff-"));
  const arquivo = join(pasta, "mapa.duckdb");
  const janela = janelaDe12Meses(dados);
  await carregar(arquivo, pasta, dados, calcularZonas(dados, janela), {
    fonte: "teste",
    janela,
    processadoEm,
    versaoDoPipeline: "0.0.0",
    extracao: {
      arquivos: [],
      descartados: { "fora-da-capital": 0, "nao-subtracao": 0, "fora-da-d4": 0, "sem-data": 0, duplicado: 0 },
      ocorrencias: dados.length,
      periodo: { de: "2026-06-15", ate: "2026-06-15" },
      coordenada: { valida: dados.length, zerada: 0, "nao-numerica": 0, "fora-de-sp": 0, vedada: 0 },
      periodoOrigem: { calculado: dados.length, ssp: 0, horaIncerta: 0 },
      lotes: { grupos: 1, registros: 40 },
      pontosGenericos: { pontos: 0, registros: 0 },
      foraDoMapa: 40,
      familias: { distintas: 1, modeloNaoIdentificado: 0 },
      ruasAjustadasAoOsm: 0,
    },
  });
  const base = await abrirDados(arquivo);
  return {
    base,
    arquivo,
    descartar: async () => {
      base.fechar();
      await rm(pasta, { recursive: true, force: true });
    },
  };
}
