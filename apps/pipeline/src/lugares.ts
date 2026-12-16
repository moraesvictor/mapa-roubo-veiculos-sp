import { fatiaDe, normalizarTexto, simplificar, type Lugar } from "@mapa/core";
import { readFile } from "node:fs/promises";
import { cellToLatLng, gridDisk, gridPathCells, latLngToCell } from "h3-js";
import { VIA_EXPRESSA } from "./transformar.ts";

export interface ElementoOsm {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  geometry?: ({ lat: number; lon: number } | null)[];
  tags: Record<string, string>;
}

const RESOLUCAO = 8;
const arredondar = (v: number) => Math.round(v * 1e5) / 1e5;
const posicao = (e: ElementoOsm) =>
  e.center ??
  (e.bounds ? { lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 } : e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);

function caminho(de: string, para: string): string[] {
  try {
    return gridPathCells(de, para);
  } catch {
    return [de, para];
  }
}

export function celulasDaVia(via: ElementoOsm, resolucao = RESOLUCAO): string[] {
  const vertices = (via.geometry ?? []).flatMap((v) => (v ? [latLngToCell(v.lat, v.lon, resolucao)] : []));
  if (!vertices.length) {
    const p = posicao(via);
    return p ? [latLngToCell(p.lat, p.lon, resolucao)] : [];
  }
  const celulas = new Set<string>(vertices.slice(0, 1));
  for (let i = 1; i < vertices.length; i++) for (const c of caminho(vertices[i - 1] ?? "", vertices[i] ?? "")) celulas.add(c);
  return [...celulas];
}

function apelidos(tags: Record<string, string>): string[] {
  const nome = simplificar(tags["name"] ?? "");
  return ["alt_name", "official_name", "short_name", "old_name"]
    .flatMap((k) => tags[k]?.split(";").map((v) => v.trim()) ?? [])
    .filter((v) => v && simplificar(v) !== nome);
}

const PISTA = /\s*\((expressa|central|local|pista[^)]*)\)\s*$|\s+-\s+pista\b.*$/i;

export function viaPrincipal(nome: string): string | null {
  const base = nome.replace(PISTA, "").trim();
  return base && VIA_EXPRESSA.test(normalizarTexto(base)) ? base : null;
}

export function nomesDaVia(tags: Record<string, string>): string[] {
  const nome = tags["name"];
  if (!nome) return [];
  const principal = viaPrincipal(nome) ?? nome;
  const outras = apelidos(tags).flatMap((a) => viaPrincipal(a) ?? []);
  return [...new Map([principal, ...outras].map((n) => [simplificar(n), n])).values()];
}

function celulaMaisPerto(celulas: Iterable<string>, lat: number, lon: number): string {
  let melhor = "";
  let distancia = Infinity;
  for (const c of celulas) {
    const [clat, clon] = cellToLatLng(c);
    const d = (clat - lat) ** 2 + ((clon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < distancia) [distancia, melhor] = [d, c];
  }
  return melhor;
}

export function construirLugares(ruas: readonly ElementoOsm[], areas: readonly ElementoOsm[]): Lugar[] {
  const vistos = new Set<string>();
  const bairros = areas.flatMap((a) => {
    const p = posicao(a);
    const nome = a.tags["name"];
    if (!p || !nome || vistos.has(simplificar(nome))) return [];
    vistos.add(simplificar(nome));
    return [{ nome, ...p }];
  });
  const bairroMaisPerto = (lat: number, lon: number) => {
    let melhor = "";
    let distancia = Infinity;
    for (const b of bairros) {
      const d = (b.lat - lat) ** 2 + ((b.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
      if (d < distancia) [distancia, melhor] = [d, b.nome];
    }
    return melhor;
  };

  const porNome = new Map<string, { nome: string; outros: Set<string>; pontos: { lat: number; lon: number; celulas: string[] }[] }>();
  for (const via of ruas) {
    const p = posicao(via);
    const nomes = nomesDaVia(via.tags);
    if (!p || !nomes.length) continue;
    const celulas = celulasDaVia(via);
    for (const [i, nome] of nomes.entries()) {
      const chave = simplificar(nome);
      const grupo = porNome.get(chave) ?? { nome, outros: new Set<string>(), pontos: [] };
      if (i === 0) for (const a of [via.tags["name"] ?? "", ...apelidos(via.tags)]) if (simplificar(a) !== chave) grupo.outros.add(a);
      grupo.pontos.push({ ...p, celulas });
      porNome.set(chave, grupo);
    }
  }

  const lugares: Lugar[] = [];
  for (const { nome, outros, pontos } of porNome.values()) {
    const celulas = new Set(pontos.flatMap((p) => p.celulas));
    const visitadas = new Set<string>();
    for (const inicio of celulas) {
      if (visitadas.has(inicio)) continue;
      const componente = new Set<string>();
      const fila = [inicio];
      visitadas.add(inicio);
      for (let atual = fila.pop(); atual !== undefined; atual = fila.pop()) {
        componente.add(atual);
        for (const v of gridDisk(atual, 1))
          if (celulas.has(v) && !visitadas.has(v)) {
            visitadas.add(v);
            fila.push(v);
          }
      }
      const doComponente = pontos.filter((p) => p.celulas.some((c) => componente.has(c)));
      const lat = doComponente.reduce((s, p) => s + p.lat, 0) / doComponente.length;
      const lon = doComponente.reduce((s, p) => s + p.lon, 0) / doComponente.length;
      lugares.push({
        nome,
        ...(outros.size ? { outros: [...outros].sort() } : {}),
        tipo: "rua",
        perto: bairroMaisPerto(lat, lon),
        celulas: [...componente].sort(),
        celula: celulaMaisPerto(componente, lat, lon),
        centro: [arredondar(lon), arredondar(lat)],
      });
    }
  }
  for (const b of bairros) {
    const celula = latLngToCell(b.lat, b.lon, RESOLUCAO);
    lugares.push({ nome: b.nome, tipo: "bairro", perto: b.nome, celulas: [celula], celula, centro: [arredondar(b.lon), arredondar(b.lat)] });
  }
  return lugares.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.celula.localeCompare(b.celula));
}

export function fatiar(lugares: readonly Lugar[]): Map<string, Lugar[]> {
  const fatias = new Map<string, Lugar[]>();
  for (const l of lugares) {
    const chaves = new Set([l.nome, ...(l.outros ?? [])].map((n) => fatiaDe(n) ?? "_"));
    for (const chave of chaves) fatias.set(chave, [...(fatias.get(chave) ?? []), l]);
  }
  return fatias;
}

export async function lerElementosOsm(pasta: URL, nome: string): Promise<ElementoOsm[]> {
  try {
    return (JSON.parse(await readFile(new URL(`${nome}.json`, pasta), "utf8")) as { elements: ElementoOsm[] }).elements;
  } catch {
    throw new Error(`Falta ${pasta.pathname}${nome}.json. Rode antes: pnpm --filter @mapa/pipeline osm:baixar`);
  }
}
