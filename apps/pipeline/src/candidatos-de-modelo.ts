import { distanciaDeEdicao, type TipoVeiculo } from "@mapa/core";
import { CORRECOES_DE_MODELO } from "./familias.ts";

export interface ContagemDeFamilia {
  veiculo: TipoVeiculo;
  marca: string;
  familia: string;
  registros: number;
  textos: readonly string[];
}

export interface Parecida {
  familia: string;
  registros: number;
  distancia: number;
}

export interface Candidato {
  rara: ContagemDeFamilia;
  parecidas: Parecida[];
  corrigidaPara: string | null;
}

export interface Limites {
  rara: number;
  frequente: number;
  distanciaMaxima: number;
}

export const LIMITES_PADRAO: Limites = { rara: 5, frequente: 50, distanciaMaxima: 2 };

const identificada = (c: ContagemDeFamilia) => !c.familia.includes("NAO IDENTIFICADO");

export function candidatosACorrecao(
  contagens: readonly ContagemDeFamilia[],
  correcoes: Readonly<Record<string, string>> = CORRECOES_DE_MODELO,
  limites: Limites = LIMITES_PADRAO,
): Candidato[] {
  const frequentes = contagens.filter((c) => identificada(c) && c.registros >= limites.frequente);
  const candidatos: Candidato[] = [];
  for (const rara of contagens) {
    if (!identificada(rara) || rara.registros >= limites.rara) continue;
    const parecidas = frequentes
      .filter((f) => f.veiculo === rara.veiculo && f.marca === rara.marca)
      .map((f) => ({ familia: f.familia, registros: f.registros, distancia: distanciaDeEdicao(rara.familia, f.familia) }))
      .filter((p) => p.distancia >= 1 && p.distancia <= limites.distanciaMaxima)
      .sort((a, b) => a.distancia - b.distancia || b.registros - a.registros);
    if (parecidas.length) candidatos.push({ rara, parecidas, corrigidaPara: correcoes[rara.familia] ?? null });
  }
  return candidatos.sort(
    (a, b) => (a.parecidas[0]?.distancia ?? 0) - (b.parecidas[0]?.distancia ?? 0) || a.rara.marca.localeCompare(b.rara.marca) || a.rara.familia.localeCompare(b.rara.familia),
  );
}
