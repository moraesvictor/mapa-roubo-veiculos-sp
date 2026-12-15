import { corNaZona, ESCALA_DA_LEGENDA, ESCALA_DO_MAPA } from "@mapa/core";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Legenda } from "./Paineis.tsx";

afterEach(cleanup);

describe("legenda do mapa", () => {
  it("tem os rótulos Menos e Mais nas pontas da escala, então cor não é o único sinal", () => {
    const { container } = render(<Legenda />);
    const escala = container.querySelector("[aria-hidden='true']");
    const filhos = [...(escala?.children ?? [])];
    expect(filhos[0]?.textContent).toBe("Menos");
    expect(filhos[1]?.children).toHaveLength(ESCALA_DO_MAPA.length);
    expect(filhos[2]?.textContent).toBe("Mais");
  });

  it("pinta as amostras com a cor que o hexágono tem no mapa, não com o token opaco", () => {
    const { container } = render(<Legenda />);
    const amostras = [...(container.querySelector("[aria-hidden='true']")?.children[1]?.children ?? [])] as HTMLElement[];
    const hex = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
    expect(amostras.map((a) => hex(a.style.background))).toEqual(ESCALA_DA_LEGENDA);
    expect(ESCALA_DA_LEGENDA).toEqual(ESCALA_DO_MAPA.map((cor) => corNaZona(cor)));
  });
});
