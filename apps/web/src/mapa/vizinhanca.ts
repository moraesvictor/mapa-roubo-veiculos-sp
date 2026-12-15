import type { RespostaGeometria, RespostaZonas } from "@mapa/core";

export type Seta = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
type Ponto = [number, number];

const ANGULO_DA_SETA: Record<Seta, number> = { ArrowRight: 0, ArrowUp: 90, ArrowLeft: 180, ArrowDown: 270 };
const PASSO_KM = 0.85;
const ABERTURA = 67.5;
const EMPATE = 10;
const ALCANCE_EM_PASSOS = 6;

export const emKm = ([lon, lat]: Ponto): Ponto => [lon * 111.32 * Math.cos((lat * Math.PI) / 180), lat * 110.57];

export function centrosEmKm(geometria: RespostaGeometria): Map<string, Ponto> {
  const centros = new Map<string, Ponto>();
  for (const f of geometria.features) {
    const anel = f.geometry.coordinates[0] ?? [];
    const pontos = anel.length > 1 && anel[0]?.[0] === anel.at(-1)?.[0] && anel[0]?.[1] === anel.at(-1)?.[1] ? anel.slice(0, -1) : anel;
    if (!pontos.length) continue;
    centros.set(f.id, emKm(pontos.reduce(([a, b], [lo, la]) => [a + lo / pontos.length, b + la / pontos.length], [0, 0])));
  }
  return centros;
}

export function centroGeografico(geometria: RespostaGeometria, h3: string): Ponto | null {
  const anel = geometria.features.find((f) => f.id === h3)?.geometry.coordinates[0];
  if (!anel?.length) return null;
  const [somaLon, somaLat] = anel.reduce(([a, b], [lon, lat]) => [a + lon, b + lat], [0, 0]);
  return [somaLon / anel.length, somaLat / anel.length];
}

const desvio = (angulo: number, alvo: number) => ((((angulo - alvo) % 360) + 540) % 360) - 180;

export function proximaArea(origem: string, seta: Seta, candidatas: Iterable<string>, centros: Map<string, Ponto>): string | null {
  const de = centros.get(origem);
  if (!de) return null;
  const alvo = ANGULO_DA_SETA[seta];
  let melhor: { id: string; anel: number; desvio: number } | null = null;
  for (const id of candidatas) {
    const para = centros.get(id);
    if (id === origem || !para) continue;
    const [dx, dy] = [para[0] - de[0], para[1] - de[1]];
    const anel = Math.max(1, Math.round(Math.hypot(dx, dy) / PASSO_KM));
    const d = desvio((Math.atan2(dy, dx) * 180) / Math.PI, alvo);
    if (Math.abs(d) > ABERTURA || anel > ALCANCE_EM_PASSOS) continue;
    const candidata = { id, anel, desvio: d };
    if (!melhor || ehMelhor(candidata, melhor)) melhor = candidata;
  }
  return melhor?.id ?? null;
}

function ehMelhor(a: { anel: number; desvio: number }, b: { anel: number; desvio: number }) {
  if (a.anel !== b.anel) return a.anel < b.anel;
  if (Math.abs(Math.abs(a.desvio) - Math.abs(b.desvio)) > EMPATE) return Math.abs(a.desvio) < Math.abs(b.desvio);
  return a.desvio < b.desvio;
}

export function maisPerto(ponto: Ponto, candidatas: Iterable<string>, centros: Map<string, Ponto>): string | null {
  let melhor: string | null = null;
  let distancia = Infinity;
  for (const id of candidatas) {
    const c = centros.get(id);
    if (!c) continue;
    const d = Math.hypot(c[0] - ponto[0], c[1] - ponto[1]);
    if (d < distancia) [distancia, melhor] = [d, id];
  }
  return melhor;
}

export function posicaoPelaDistancia(area: string, referencia: string, candidatas: Iterable<string>, centros: Map<string, Ponto>): number | null {
  const ref = centros.get(referencia);
  const alvo = centros.get(area);
  if (!ref || !alvo || area === referencia) return null;
  const distancia = (p: Ponto) => Math.hypot(p[0] - ref[0], p[1] - ref[1]);
  const minha = distancia(alvo);
  let posicao = 1;
  for (const id of candidatas) {
    const c = centros.get(id);
    if (id !== area && id !== referencia && c && (distancia(c) < minha || (distancia(c) === minha && id < area))) posicao++;
  }
  return posicao;
}

export function descreverArea({ area, zonas, referencia, selecionada, centros }: { area: string; zonas: RespostaZonas; referencia: string | null; selecionada: string | null; centros: Map<string, Ponto> }): string {
  const celula = zonas.celulas.find(([id]) => id === area);
  const partes = [celula ? `Área com ${celula[1].toLocaleString("pt-BR")} ocorrências` : "Área com menos de 5 ocorrências"];
  if (celula?.[2]) partes.push("zona de concentração");
  if (referencia && area === referencia) partes.push("área do endereço buscado");
  else if (referencia) {
    const posicao = posicaoPelaDistancia(
      area,
      referencia,
      zonas.celulas.map(([id]) => id),
      centros,
    );
    if (posicao) partes.push(`${posicao}ª mais perto do endereço`);
  }
  if (area === selecionada) partes.push("selecionada");
  return `${partes.join(", ")}.`;
}
