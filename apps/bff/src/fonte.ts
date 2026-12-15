import { stat } from "node:fs/promises";
import { abrirDados, type Dados } from "./dados.ts";

export interface FonteDeDados {
  atual: () => Dados | null;
}

export const fonteFixa = (dados: Dados): FonteDeDados => ({ atual: () => dados });

export interface OpcoesDaFonte {
  abrir?: (arquivo: string) => Promise<Dados>;
  registrar?: (evento: Record<string, unknown>) => void;
  fecharDepoisDeMs?: number;
}

export function criarFonte(arquivo: string, { abrir = abrirDados, registrar = () => undefined, fecharDepoisDeMs = 30_000 }: OpcoesDaFonte = {}) {
  let dados: Dados | null = null;
  let marca: string | null = null;
  let emAndamento: Promise<void> | null = null;

  const aposentar = (antigos: Dados) => {
    if (fecharDepoisDeMs <= 0) return antigos.fechar();
    setTimeout(() => antigos.fechar(), fecharDepoisDeMs).unref();
  };

  const tentar = async () => {
    const info = await stat(arquivo).catch(() => null);
    if (!info) {
      if (!dados) registrar({ level: "warn", msg: "data unavailable", reason: "missing" });
      return;
    }
    const novaMarca = `${info.ino}:${info.size}:${info.mtimeMs}`;
    if (novaMarca === marca) return;
    marca = novaMarca;
    const novos = await abrir(arquivo).catch(() => null);
    if (!novos) {
      registrar({ level: "error", msg: "data unavailable", reason: "open failed" });
      return;
    }
    if (dados?.versao === novos.versao) {
      novos.fechar();
      return;
    }
    const antigos = dados;
    dados = novos;
    registrar({ level: "info", msg: "data loaded", version: novos.versao, data_from: novos.sobre.desde, data_to: novos.sobre.atualizadoAte });
    if (antigos) aposentar(antigos);
  };

  return {
    atual: () => dados,
    recarregar: () => {
      emAndamento ??= tentar().finally(() => {
        emAndamento = null;
      });
      return emAndamento;
    },
    fechar: () => {
      dados?.fechar();
      dados = null;
    },
  };
}

export type Fonte = ReturnType<typeof criarFonte>;
