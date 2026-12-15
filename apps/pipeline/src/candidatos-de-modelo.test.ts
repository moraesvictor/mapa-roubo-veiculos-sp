import { describe, expect, it } from "vitest";
import { candidatosACorrecao, type ContagemDeFamilia } from "./candidatos-de-modelo.ts";

const familia = (veiculo: ContagemDeFamilia["veiculo"], marca: string, nome: string, registros: number): ContagemDeFamilia => ({
  veiculo,
  marca,
  familia: nome,
  registros,
  textos: [],
});

const contagens = [
  familia("carro", "TOYOTA", "TOYOTA COROLLA", 698),
  familia("carro", "TOYOTA", "TOYOTA COROLA", 2),
  familia("carro", "TOYOTA", "TOYOTA CORONA", 1),
  familia("carro", "TOYOTA", "TOYOTA ETIOS", 3),
  familia("carro", "VOLKSWAGEN", "VOLKSWAGEN APOLO", 4),
  familia("carro", "VOLKSWAGEN", "VOLKSWAGEN POLO", 554),
  familia("carro", "CHEVROLET", "CHEVROLET COROLA", 1),
  familia("moto", "TOYOTA", "TOYOTA COROLA", 1),
  familia("carro", "TOYOTA", "TOYOTA (MODELO NAO IDENTIFICADO)", 4),
  familia("carro", "TOYOTA", "TOYOTA COROLLAS", 49),
];

describe("candidatos a correção de modelo", () => {
  const candidatos = candidatosACorrecao(contagens, { "TOYOTA COROLA": "TOYOTA COROLLA" });
  const nomes = candidatos.map((c) => `${c.rara.veiculo} ${c.rara.familia}`);

  it("lista famílias raras a distância 1–2 de uma frequente da mesma marca e tipo", () => {
    expect(nomes).toEqual(["carro TOYOTA COROLA", "carro VOLKSWAGEN APOLO", "carro TOYOTA CORONA"]);
  });

  it("ignora outra marca, outro tipo, não identificados e famílias que não são raras", () => {
    expect(nomes).not.toContain("carro CHEVROLET COROLA");
    expect(nomes).not.toContain("moto TOYOTA COROLA");
    expect(nomes.some((n) => n.includes("NAO IDENTIFICADO"))).toBe(false);
    expect(nomes).not.toContain("carro TOYOTA COROLLAS");
  });

  it("marca o que já está no de-para e mostra as parecidas por distância", () => {
    const corola = candidatos.find((c) => c.rara.familia === "TOYOTA COROLA");
    expect(corola?.corrigidaPara).toBe("TOYOTA COROLLA");
    expect(corola?.parecidas).toEqual([{ familia: "TOYOTA COROLLA", registros: 698, distancia: 1 }]);
    expect(candidatos.find((c) => c.rara.familia === "VOLKSWAGEN APOLO")?.corrigidaPara).toBeNull();
  });
});
