import { describe, expect, it } from "vitest";
import { arquivoDaCopia, chaveDaCopia, consultaNormalizada, resumoDoTexto } from "./copia.ts";

describe("consulta normalizada", () => {
  it("junta as listas do filtro na chave canônica e ordena o resto", () => {
    expect(consultaNormalizada({ veiculo: "moto", limite: 10 })).toBe("filtro=moto%7Cfurto%2Croubo%7Cdia-util%2Cfim-de-semana%7Chora-incerta%2Cmadrugada%2Cmanha%2Cnoite%2Ctarde&limite=10");
    expect(consultaNormalizada({ celulas: "b,a,b" })).toContain("celulas=a%2Cb");
  });
});

describe("arquivo da cópia estática", () => {
  it("é o mesmo pra filtros equivalentes", () => {
    const a = arquivoDaCopia("/v1/zonas?periodo=noite,madrugada&veiculo=moto");
    expect(a).toMatch(/^\/copia\/v1\/zonas\/[0-9a-f]{16}\.json$/);
    expect(arquivoDaCopia("/v1/zonas?veiculo=moto&periodo=madrugada,noite")).toBe(a);
    expect(arquivoDaCopia("/v1/zonas")).toBe(arquivoDaCopia("/v1/zonas?veiculo=carro,moto&tipo=furto,roubo"));
    expect(arquivoDaCopia("/v1/zonas")).not.toBe(a);
  });

  it("aplica os padrões da rota, como o BFF", () => {
    expect(arquivoDaCopia("/v1/ranking?veiculo=carro")).toBe(arquivoDaCopia("/v1/ranking?veiculo=carro&limite=10"));
    expect(arquivoDaCopia("/v1/ranking?veiculo=carro&tipo=furto,roubo&limite=10")).toBe(arquivoDaCopia("/v1/ranking?veiculo=carro&limite=10"));
    expect(arquivoDaCopia("/v1/ranking?veiculo=carro&limite=5")).not.toBe(arquivoDaCopia("/v1/ranking?veiculo=carro"));
  });

  it("guarda a área numa pasta por rota", () => {
    expect(arquivoDaCopia("/v1/area/88a8100c65fffff")).toMatch(/^\/copia\/v1\/area\/88a8100c65fffff\/[0-9a-f]{16}\.json$/);
  });

  it("fica de fora pra CEP, rua e consultas inválidas", () => {
    expect(arquivoDaCopia("/v1/cep/01310200")).toBeNull();
    expect(arquivoDaCopia("/v1/rua?nome=Avenida%20Paulista")).toBeNull();
    expect(arquivoDaCopia("/v1/zonas?veiculo=bicicleta")).toBeNull();
    expect(arquivoDaCopia("/v1/area/xyz")).toBeNull();
    expect(arquivoDaCopia("/v1/modelos")).toBeNull();
  });

  it("usa a mesma chave que o BFF usa no ETag", () => {
    expect(chaveDaCopia("/v1/sobre")).toBe(`/v1/sobre?${consultaNormalizada({})}`);
    expect(chaveDaCopia("/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160")).toBe(`/v1/modelo?${consultaNormalizada({ veiculo: "moto", familia: "HONDA CG 160" })}`);
  });

  it("tem resumo estável de 16 dígitos hexadecimais", () => {
    expect(resumoDoTexto("abc")).toBe(resumoDoTexto("abc"));
    expect(resumoDoTexto("abc")).toMatch(/^[0-9a-f]{16}$/);
    expect(resumoDoTexto("abc")).not.toBe(resumoDoTexto("abd"));
  });
});
