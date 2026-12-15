import type { RespostaZonas } from "@mapa/core";
import { cellToLatLng, gridDisk, gridDistance, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import { geometriaDe } from "../test/geometria.ts";
import { centrosEmKm, descreverArea, proximaArea, type Seta } from "./vizinhanca.ts";

const centro = latLngToCell(-23.55, -46.63, 8);
const disco = gridDisk(centro, 4);
const centros = centrosEmKm(geometriaDe(disco));
const SETAS: Seta[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

describe.each([
  ["no centro", -23.55, -46.63],
  ["no extremo sul", -23.85, -46.72],
  ["no extremo leste", -23.55, -46.4],
])("navegação entre hexágonos pelas setas %s", (_, latitude, longitude) => {
  const centro = latLngToCell(latitude, longitude, 8);
  const disco = gridDisk(centro, 4);
  const centros = centrosEmKm(geometriaDe(disco));
  const internas = gridDisk(centro, 2);

  it("cada seta leva a um vizinho imediato, e as quatro levam a vizinhos diferentes", () => {
    for (const origem of internas) {
      const destinos = SETAS.map((s) => proximaArea(origem, s, disco, centros));
      for (const d of destinos) expect(d && gridDistance(origem, d)).toBe(1);
      expect(new Set(destinos).size).toBe(4);
    }
  });

  it("segue a direção da seta na tela: cima é norte, direita é leste", () => {
    for (const origem of internas) {
      const [lat, lon] = cellToLatLng(origem);
      const para = (s: Seta) => cellToLatLng(proximaArea(origem, s, disco, centros) ?? origem);
      expect(para("ArrowUp")[0]).toBeGreaterThan(lat);
      expect(para("ArrowDown")[0]).toBeLessThan(lat);
      expect(para("ArrowRight")[1]).toBeGreaterThan(lon);
      expect(para("ArrowLeft")[1]).toBeLessThan(lon);
    }
  });

  it("é reversível: a seta oposta volta pra área de onde saiu", () => {
    const opostas: [Seta, Seta][] = [
      ["ArrowUp", "ArrowDown"],
      ["ArrowDown", "ArrowUp"],
      ["ArrowLeft", "ArrowRight"],
      ["ArrowRight", "ArrowLeft"],
    ];
    for (const origem of internas)
      for (const [ida, volta] of opostas) {
        const destino = proximaArea(origem, ida, disco, centros);
        expect(destino && proximaArea(destino, volta, disco, centros)).toBe(origem);
      }
  });

  it("pula áreas sem dados na mesma direção e para quando não há mais nada", () => {
    const anel1 = new Set(gridDisk(centro, 1));
    const semVizinhos = disco.filter((h) => !anel1.has(h) || h === centro);
    const destino = proximaArea(centro, "ArrowUp", semVizinhos, centros);
    expect(destino && gridDistance(centro, destino)).toBe(2);
    expect(proximaArea(centro, "ArrowUp", [centro], centros)).toBeNull();
  });
});

describe("anúncio da área", () => {
  const vizinho = proximaArea(centro, "ArrowRight", disco, centros) as string;
  const distante = proximaArea(vizinho, "ArrowRight", disco, centros) as string;
  const zonas: RespostaZonas = {
    atualizadoAte: "2026-09-30",
    desde: "2025-10-01",
    total: 100,
    poucosRegistros: false,
    modelo: null,
    celulas: [
      [centro, 40, false],
      [vizinho, 12, true],
      [distante, 1234, false],
    ],
  };

  it("usa a contagem carregada e a posição em relação ao endereço", () => {
    expect(descreverArea({ area: vizinho, zonas, referencia: centro, selecionada: null, centros })).toBe("Área com 12 ocorrências, zona de concentração, 1ª mais perto do endereço.");
    expect(descreverArea({ area: distante, zonas, referencia: centro, selecionada: distante, centros })).toBe("Área com 1.234 ocorrências, 2ª mais perto do endereço, selecionada.");
    expect(descreverArea({ area: centro, zonas, referencia: centro, selecionada: null, centros })).toBe("Área com 40 ocorrências, área do endereço buscado.");
  });

  it("sem endereço, não fala de posição", () => {
    expect(descreverArea({ area: vizinho, zonas, referencia: null, selecionada: null, centros })).toBe("Área com 12 ocorrências, zona de concentração.");
  });
});
