import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  arquivoDaCopia,
  chaveDaCopia,
  ConsultaDeFiltros,
  consultaDosFiltros,
  PASTA_DA_COPIA,
  RespostaArea,
  RespostaGeometria,
  RespostaModelo,
  RespostaModelos,
  RespostaRanking,
  RespostaSobre,
  RespostaZonas,
  TIPOS_OCORRENCIA,
  TIPOS_VEICULO,
  todasAsCombinacoes,
  VERSAO_DA_COPIA,
} from "@mapa/core";
import type { z } from "zod";

export interface Aplicacao {
  request: (caminho: string) => Response | Promise<Response>;
}

export const LIMITE_DO_RANKING = 10;

const comConsulta = (rota: string, consulta: string) => (consulta ? `${rota}?${consulta}` : rota);

export interface Copia {
  versao: string;
  atualizadoAte: string;
  desde: string;
  processadoEm: string;
  arquivos: number;
  bytes: number;
  porRota: Record<string, { arquivos: number; bytes: number }>;
}

export async function gerarCopia(app: Aplicacao, destino: string, { paralelo = 8 }: { paralelo?: number } = {}): Promise<Copia> {
  const pedir = async <T>(caminho: string, esquema: z.ZodType<T>) => {
    const res = await app.request(caminho);
    if (res.status !== 200) throw new Error(`${caminho}: ${res.status}`);
    const texto = await res.text();
    return { texto, dados: esquema.parse(JSON.parse(texto)) };
  };

  const temporaria = `${destino}.tmp-${process.pid}`;
  await rm(temporaria, { recursive: true, force: true });
  const escritos = new Map<string, string>();
  const porRota: Copia["porRota"] = {};

  const guardar = async (caminho: string, texto: string) => {
    const arquivo = arquivoDaCopia(caminho);
    const chave = chaveDaCopia(caminho);
    if (!arquivo || !chave) throw new Error(`${caminho}: fora da cópia`);
    const anterior = escritos.get(arquivo);
    if (anterior !== undefined && anterior !== chave) throw new Error(`${caminho}: mesmo arquivo que ${anterior}`);
    if (anterior !== undefined) return;
    escritos.set(arquivo, chave);
    const alvo = join(temporaria, arquivo.slice(PASTA_DA_COPIA.length));
    await mkdir(dirname(alvo), { recursive: true });
    await writeFile(alvo, texto);
    const rota = chave.slice(0, chave.indexOf("?")).replace(/^\/v1\/area\/.*/, "/v1/area");
    const soma = (porRota[rota] ??= { arquivos: 0, bytes: 0 });
    soma.arquivos += 1;
    soma.bytes += Buffer.byteLength(texto);
  };

  const copiar = async <T>(caminho: string, esquema: z.ZodType<T>) => {
    const resposta = await pedir(caminho, esquema);
    await guardar(caminho, resposta.texto);
    return resposta;
  };

  const emLotes = async (caminhos: string[], esquema: z.ZodType<unknown>) => {
    const fila = [...caminhos];
    await Promise.all(
      Array.from({ length: paralelo }, async () => {
        for (let caminho = fila.shift(); caminho !== undefined; caminho = fila.shift()) await copiar(caminho, esquema);
      }),
    );
  };

  try {
    const saude = (await (await app.request("/healthz")).json()) as { status: string; versao?: string };
    if (saude.status !== "ok" || !saude.versao) throw new Error("BFF sem base carregada");
    const sobre = await copiar("/v1/sobre", RespostaSobre);
    const geometria = await copiar("/v1/geometria", RespostaGeometria);
    await emLotes(
      todasAsCombinacoes().map((f) => comConsulta("/v1/zonas", consultaDosFiltros(f))),
      RespostaZonas,
    );
    await emLotes(
      geometria.dados.features.map((f) => `/v1/area/${f.id}`),
      RespostaArea,
    );
    for (const veiculo of TIPOS_VEICULO) {
      const modelos = await copiar(`/v1/modelos?veiculo=${veiculo}`, RespostaModelos);
      await emLotes(
        [undefined, ...TIPOS_OCORRENCIA].map((tipo) => `/v1/ranking?veiculo=${veiculo}${tipo ? `&tipo=${tipo}` : ""}&limite=${LIMITE_DO_RANKING}`),
        RespostaRanking,
      );
      const familias = [...modelos.dados.modelos, ...modelos.dados.raros].map((m) => m.familia);
      await emLotes(
        familias.map((familia) => `/v1/modelo?veiculo=${veiculo}&familia=${encodeURIComponent(familia)}`),
        RespostaModelo,
      );
      await emLotes(
        modelos.dados.modelos
          .map((m) => m.familia)
          .filter((familia) => ConsultaDeFiltros.shape.modelo.safeParse(familia).success)
          .map((familia) => `/v1/zonas?${new URLSearchParams({ veiculo, modelo: familia })}`),
        RespostaZonas,
      );
    }

    const totais = Object.values(porRota).reduce((s, r) => ({ arquivos: s.arquivos + r.arquivos, bytes: s.bytes + r.bytes }), { arquivos: 0, bytes: 0 });
    const copia: Copia = {
      versao: saude.versao,
      atualizadoAte: sobre.dados.atualizadoAte,
      desde: sobre.dados.desde,
      processadoEm: sobre.dados.processadoEm,
      arquivos: totais.arquivos,
      bytes: totais.bytes,
      porRota,
    };
    await writeFile(join(temporaria, VERSAO_DA_COPIA.slice(PASTA_DA_COPIA.length)), JSON.stringify(copia, null, 2));
    await rm(destino, { recursive: true, force: true });
    await mkdir(dirname(destino), { recursive: true });
    await rename(temporaria, destino);
    return copia;
  } catch (erro) {
    await rm(temporaria, { recursive: true, force: true });
    throw erro;
  }
}
