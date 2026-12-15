import { normalizarTexto, palavras, simplificar, type Lugar } from "@mapa/core";
import { gridDisk } from "h3-js";

export const TIPOS_DE_VIA = [
  "RUA",
  "AVENIDA",
  "TRAVESSA",
  "ALAMEDA",
  "PRACA",
  "ESTRADA",
  "RODOVIA",
  "VIELA",
  "LARGO",
  "VIADUTO",
  "PONTE",
  "PASSAGEM",
  "VIA",
  "ACESSO",
  "LADEIRA",
  "BECO",
  "PARQUE",
  "TUNEL",
  "VILA",
  "JARDIM",
  "CAMINHO",
  "PATIO",
  "PASSARELA",
  "COMPLEXO",
  "MARGINAL",
] as const;

const TIPOS = new Set<string>(TIPOS_DE_VIA);

export type Motivo = "rodovia-ou-marginal" | "nome-alternativo-no-osm" | "nome-cortado-pela-ssp" | "abreviacao" | "preposicao-ou-pontuacao" | "tipo-de-via-diferente" | "sem-tipo-de-via" | "grafia" | "nao-encontrada";

export interface IndiceDeRuas {
  nomes: Set<string>;
  apelidos: Map<string, string>;
  vizinhanca: Map<string, Set<string>>;
  porChave: Map<string, string>;
  porChaveSemTipo: Map<string, string[]>;
  porPrefixo: Map<string, string[]>;
}

export const tipoDeVia = (rua: string) => {
  const primeira = rua.split(" ")[0] ?? "";
  return TIPOS.has(primeira) ? primeira : "SEM TIPO";
};

export const chaveDeRua = (texto: string) =>
  simplificar(texto.replace(/['’`´]/g, ""))
    .split(" ")
    .flatMap((t) => palavras(t))
    .join(" ");

const chave = chaveDeRua;

const GRAFIAS: [RegExp, string][] = [
  [/\bmanoel\b/g, "manuel"],
  [/ph/g, "f"],
  [/th/g, "t"],
  [/y/g, "i"],
  [/w/g, "v"],
  [/z/g, "s"],
  [/([a-z])\1+/g, "$1"],
];

export const chaveDeGrafia = (texto: string) => GRAFIAS.reduce((c, [de, para]) => c.replace(de, para), chave(texto));

const semTipo = (c: string) => {
  const [primeira, ...resto] = c.split(" ");
  return primeira && TIPOS.has(primeira.toUpperCase()) && resto.length ? resto.join(" ") : c;
};

const adicionar = <T>(mapa: Map<string, T[]>, k: string, v: T) => {
  const lista = mapa.get(k);
  if (lista) lista.push(v);
  else mapa.set(k, [v]);
};

export function construirIndice(lugares: readonly Lugar[]): IndiceDeRuas {
  const indice: IndiceDeRuas = { nomes: new Set(), apelidos: new Map(), vizinhanca: new Map(), porChave: new Map(), porChaveSemTipo: new Map(), porPrefixo: new Map() };
  for (const l of lugares) {
    if (l.tipo !== "rua") continue;
    const nome = normalizarTexto(l.nome);
    const celulas = indice.vizinhanca.get(nome) ?? new Set<string>();
    for (const c of l.celulas) for (const v of gridDisk(c, 1)) celulas.add(v);
    indice.vizinhanca.set(nome, celulas);
    if (indice.nomes.has(nome)) continue;
    indice.nomes.add(nome);
    for (const o of l.outros ?? []) if (!indice.apelidos.has(normalizarTexto(o))) indice.apelidos.set(normalizarTexto(o), nome);
    const c = chave(nome);
    if (!indice.porChave.has(c)) indice.porChave.set(c, nome);
    const s = semTipo(c);
    adicionar(indice.porChaveSemTipo, s, nome);
    adicionar(indice.porPrefixo, s.slice(0, 3), s);
  }
  return indice;
}

export function distanciaAte(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min((anterior[j] ?? 0) + 1, (atual[j - 1] ?? 0) + 1, (anterior[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
      atual.push(v);
      menor = Math.min(menor, v);
    }
    if (menor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length] ?? limite + 1;
}

const TRUNCADO_NA_SSP = 40;
const pareceCortado = (rua: string) => rua.length >= TRUNCADO_NA_SSP - 1 && rua.length <= TRUNCADO_NA_SSP;

const RODOVIA = /^(RODOVIA|ROD\.?|MARGINAL|AVENIDA MARGINAL|VIA MARGINAL)\b|\b(SP|BR)[ -]?\d{2,3}\b/;

export function motivoProvavel(rua: string, indice: IndiceDeRuas): { motivo: Motivo; sugestao?: string } {
  if (RODOVIA.test(rua)) return { motivo: "rodovia-ou-marginal" };
  const apelido = indice.apelidos.get(rua);
  if (apelido) return { motivo: "nome-alternativo-no-osm", sugestao: apelido };
  if (pareceCortado(rua)) {
    const completa = [...indice.nomes].find((n) => n.startsWith(rua));
    if (completa) return { motivo: "nome-cortado-pela-ssp", sugestao: completa };
  }
  const c = chave(rua);
  const igual = indice.porChave.get(c);
  if (igual) {
    const expandiu = simplificar(rua)
      .split(" ")
      .some((t) => t && palavras(t)[0] !== undefined && palavras(t)[0] !== t);
    return { motivo: expandiu ? "abreviacao" : "preposicao-ou-pontuacao", sugestao: igual };
  }
  const s = semTipo(c);
  const outroTipo = indice.porChaveSemTipo.get(s)?.[0];
  if (outroTipo) return { motivo: s === c ? "sem-tipo-de-via" : "tipo-de-via-diferente", sugestao: outroTipo };
  if (s.length >= 6) {
    const limite = s.length >= 12 ? 2 : 1;
    for (const candidata of indice.porPrefixo.get(s.slice(0, 3)) ?? [])
      if (distanciaAte(s, candidata, limite) <= limite) return { motivo: "grafia", sugestao: indice.porChaveSemTipo.get(candidata)?.[0] ?? candidata };
  }
  return { motivo: "nao-encontrada" };
}

export interface RegistroDeRua {
  rua: string | null;
  h3: string | null;
}

interface Contagem {
  registros: number;
  casaram: number;
  naVizinhanca: number;
  distintos: number;
  distintosQueCasaram: number;
}

export interface Diagnostico {
  registros: number;
  semLogradouro: number;
  comLogradouro: Contagem;
  porTipo: Record<string, Contagem>;
  porMotivo: Record<Motivo, { logradouros: number; registros: number }>;
  semCasamento: { rua: string; registros: number; motivo: Motivo; sugestao?: string }[];
}

const nova = (): Contagem => ({ registros: 0, casaram: 0, naVizinhanca: 0, distintos: 0, distintosQueCasaram: 0 });

export function diagnosticar(registros: Iterable<RegistroDeRua>, indice: IndiceDeRuas, limite = 30): Diagnostico {
  const total = { registros: 0, semLogradouro: 0 };
  const comLogradouro = nova();
  const porTipo: Record<string, Contagem> = {};
  const vistos = new Map<string, number>();
  for (const { rua, h3 } of registros) {
    total.registros++;
    if (!rua) {
      total.semLogradouro++;
      continue;
    }
    const tipo = (porTipo[tipoDeVia(rua)] ??= nova());
    const casou = indice.nomes.has(rua);
    const perto = casou && h3 !== null && (indice.vizinhanca.get(rua)?.has(h3) ?? false);
    for (const c of [comLogradouro, tipo]) {
      c.registros++;
      if (casou) c.casaram++;
      if (perto) c.naVizinhanca++;
    }
    if (!vistos.has(rua)) {
      for (const c of [comLogradouro, tipo]) {
        c.distintos++;
        if (casou) c.distintosQueCasaram++;
      }
    }
    vistos.set(rua, (vistos.get(rua) ?? 0) + 1);
  }
  const porMotivo = Object.fromEntries(
    (["rodovia-ou-marginal", "nome-alternativo-no-osm", "nome-cortado-pela-ssp", "abreviacao", "preposicao-ou-pontuacao", "tipo-de-via-diferente", "sem-tipo-de-via", "grafia", "nao-encontrada"] as const).map((m) => [m, { logradouros: 0, registros: 0 }]),
  ) as Diagnostico["porMotivo"];
  const semCasamento: Diagnostico["semCasamento"] = [];
  for (const [rua, n] of [...vistos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    if (indice.nomes.has(rua)) continue;
    const { motivo, sugestao } = motivoProvavel(rua, indice);
    porMotivo[motivo].logradouros++;
    porMotivo[motivo].registros += n;
    if (semCasamento.length < limite) semCasamento.push({ rua, registros: n, motivo, ...(sugestao ? { sugestao } : {}) });
  }
  return { ...total, comLogradouro, porTipo, porMotivo, semCasamento };
}

export function criarCanonizador(lugares: readonly Lugar[]): (rua: string) => string {
  const nomes = new Set<string>();
  const porChave = new Map<string, string | null>();
  const porApelido = new Map<string, string | null>();
  const porGrafia = new Map<string, string | null>();
  const unico = (mapa: Map<string, string | null>, k: string, nome: string) => {
    const atual = mapa.get(k);
    mapa.set(k, atual === undefined || atual === nome ? nome : null);
  };
  for (const l of lugares) {
    if (l.tipo !== "rua") continue;
    const nome = normalizarTexto(l.nome);
    nomes.add(nome);
    unico(porChave, chave(nome), nome);
    unico(porGrafia, chaveDeGrafia(nome), nome);
    for (const o of l.outros ?? []) unico(porApelido, normalizarTexto(o), nome);
  }
  const ordenados = [...nomes].sort();
  const porPrefixo = (rua: string) => {
    let baixo = 0;
    let alto = ordenados.length;
    while (baixo < alto) {
      const meio = (baixo + alto) >> 1;
      if ((ordenados[meio] ?? "") < rua) baixo = meio + 1;
      else alto = meio;
    }
    const primeiro = ordenados[baixo];
    return primeiro?.startsWith(rua) && !ordenados[baixo + 1]?.startsWith(rua) ? primeiro : null;
  };
  return (rua) => {
    if (nomes.has(rua)) return rua;
    return porChave.get(chave(rua)) ?? porApelido.get(rua) ?? (pareceCortado(rua) ? porPrefixo(rua) : null) ?? porGrafia.get(chaveDeGrafia(rua)) ?? rua;
  };
}
