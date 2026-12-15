import { ESCALA_DO_MAPA } from "@mapa/core";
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
});
