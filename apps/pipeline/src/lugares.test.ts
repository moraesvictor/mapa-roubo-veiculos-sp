import { gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import { celulasDaVia, construirLugares, nomesDaVia, viaPrincipal, type ElementoOsm } from "./lugares.ts";

let id = 0;
const via = (name: string, pontos: [number, number][], outras: Record<string, string> = {}): ElementoOsm => ({
  type: "way",
  id: ++id,
  bounds: { minlat: Math.min(...pontos.map((p) => p[0])), maxlat: Math.max(...pontos.map((p) => p[0])), minlon: Math.min(...pontos.map((p) => p[1])), maxlon: Math.max(...pontos.map((p) => p[1])) },
  geometry: pontos.map(([lat, lon]) => ({ lat, lon })),
  tags: { highway: "motorway", name, ...outras },
});
const trecho: [number, number][] = [
  [-23.52, -46.74],
  [-23.515, -46.66],
];

describe("vias longas no índice OSM", () => {
  it("pista expressa, central e local de marginal e rodovia viram a via principal; rua comum não muda", () => {
    expect(viaPrincipal("Marginal Tietê (Expressa)")).toBe("Marginal Tietê");
    expect(viaPrincipal("Marginal Pinheiros (Local)")).toBe("Marginal Pinheiros");
    expect(viaPrincipal("Rodovia Comunicador Silvio Santos - Pista Lateral")).toBe("Rodovia Comunicador Silvio Santos");
    expect(viaPrincipal("Rodovia Raposo Tavares")).toBe("Rodovia Raposo Tavares");
    expect(viaPrincipal("Rua do Local (Central)")).toBeNull();
    expect(viaPrincipal("Avenida das Nações Unidas")).toBeNull();
  });

  it("nome alternativo de via expressa também recebe as células da via", () => {
    expect(nomesDaVia({ name: "Avenida das Nações Unidas", alt_name: "Marginal Pinheiros - Pista Local" })).toEqual(["Avenida das Nações Unidas", "Marginal Pinheiros"]);
    expect(nomesDaVia({ name: "Rodovia Comunicador Silvio Santos - Pista Lateral", alt_name: "Rodovia Anhanguera" })).toEqual(["Rodovia Comunicador Silvio Santos", "Rodovia Anhanguera"]);
    expect(nomesDaVia({ name: "Rua Cambaxirra", old_name: "Rua Guirá" })).toEqual(["Rua Cambaxirra"]);
  });

  it("cobre o traçado inteiro, não só o centro", () => {
    const celulas = celulasDaVia(via("Marginal Tietê (Expressa)", trecho));
    expect(celulas.length).toBeGreaterThan(5);
    expect(celulas).toContain(latLngToCell(-23.52, -46.74, 8));
    expect(celulas).toContain(latLngToCell(-23.515, -46.66, 8));
    for (const c of celulas.slice(1)) expect(celulas.some((o) => o !== c && gridDisk(c, 1).includes(o))).toBe(true);
  });

  it("sem traçado, usa o centro como antes", () => {
    expect(celulasDaVia({ type: "way", id: 1, center: { lat: -23.52, lon: -46.74 }, tags: { name: "Rua A" } })).toEqual([latLngToCell(-23.52, -46.74, 8)]);
  });

  it("junta as pistas num trecho só, com os nomes das pistas como apelidos", () => {
    const lugares = construirLugares([via("Marginal Tietê (Expressa)", trecho), via("Marginal Tietê (Central)", trecho), via("Marginal Tietê", trecho.slice(0, 1))], []);
    const marginal = lugares.filter((l) => l.nome === "Marginal Tietê");
    expect(marginal).toHaveLength(1);
    expect(marginal[0]?.outros).toEqual(["Marginal Tietê (Central)", "Marginal Tietê (Expressa)"]);
    expect(marginal[0]?.celulas).toContain(latLngToCell(-23.515, -46.66, 8));
    expect(lugares.some((l) => l.nome.includes("Expressa"))).toBe(false);
  });
});
