import { describe, expect, it } from "vitest";
import { contraste, deltaE2000Lab, misturar, simular } from "./cor.ts";
import { avaliarEscalaNoMapa, avaliarLegenda, avaliarPares, escalaOpacaMonotonica, PARES } from "./contraste.ts";
import { relatorioDeCores } from "./relatorio-de-cores.ts";
import { CORES, ESCALA_DA_LEGENDA, ESCALA_DO_MAPA, FUNDO_DO_BASEMAP, OPACIDADE_DAS_ZONAS } from "./tokens.ts";

describe("cálculo de cor", () => {
  it("contraste WCAG bate com valores de referência", () => {
    expect(contraste("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contraste("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
  });

  it("CIEDE2000 bate com os pares de teste de Sharma, Wu e Dalal (2005)", () => {
    expect(deltaE2000Lab([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000Lab([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
    expect(deltaE2000Lab([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 4);
  });

  it("simulações preservam cinzas e acromatopsia vira cinza", () => {
    for (const visao of ["protanopia", "deuteranopia", "tritanopia", "acromatopsia"] as const) expect(simular("#808080", visao)).toBe("#808080");
    const [r, g, b] = [1, 3, 5].map((i) => simular("#2F3B94", "acromatopsia").slice(i, i + 2));
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it("marca-principal-hover é a mesma mistura que o color-mix antigo", () => {
    expect(misturar(CORES["marca-principal"], CORES["texto-principal"], 0.85)).toBe(CORES["marca-principal-hover"]);
  });
});

describe("contraste dos pares usados", () => {
  it.each(avaliarPares().map((r) => [`${r.par.rotuloFrente} / ${r.par.rotuloFundo} (${r.par.uso})`, r] as const))("%s", (_, r) => {
    expect(r.razao).toBeGreaterThanOrEqual(r.minimo);
  });

  it("cobre texto, borda de chip, foco e mapa", () => {
    const usos = PARES.map((p) => p.uso).join(" ");
    for (const termo of ["chip border", "focus", "basemap", "notice", "halo"]) expect(usos).toContain(termo);
  });
});

describe("escala do mapa para daltonismo", () => {
  it("tokens da escala descem em L*", () => {
    expect(escalaOpacaMonotonica()).toBe(true);
  });

  it.each(
    avaliarEscalaNoMapa()
      .filter((r) => !r.informativo)
      .map((r) => [`${r.base}, ${r.visao}`, r] as const),
  )("no mapa sobre %s: degraus distinguíveis e L* decrescente", (_, r) => {
    expect(r.monotonica).toBe(true);
    expect(Math.min(...r.deltas)).toBeGreaterThanOrEqual(5);
  });

  it("legenda mostra a cor do mapa: cada token a 60% sobre o fundo do basemap", () => {
    expect(ESCALA_DA_LEGENDA).toEqual(ESCALA_DO_MAPA.map((cor) => misturar(cor, FUNDO_DO_BASEMAP, OPACIDADE_DAS_ZONAS)));
    expect(ESCALA_DA_LEGENDA).toEqual(avaliarEscalaNoMapa().find((r) => r.base === "fundo" && r.visao === "normal")?.cores);
  });

  it.each(avaliarLegenda().map((r) => [r.visao, r] as const))("na legenda, %s: degraus distinguíveis e L* decrescente", (_, r) => {
    expect(r.passa).toBe(true);
  });
});

describe("relatório", () => {
  it("gera tabela e um SVG por simulação com Menos e Mais", () => {
    const { markdown, svgs } = relatorioDeCores();
    expect(markdown).not.toContain("**FAIL**");
    expect(Object.keys(svgs)).toHaveLength(5);
    for (const svg of Object.values(svgs)) {
      expect(svg).toContain(">Menos<");
      expect(svg).toContain(">Mais<");
    }
  });
});
