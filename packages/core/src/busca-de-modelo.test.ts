import { describe, expect, it } from "vitest";
import { buscarModelos, distanciaDeEdicao, errosAceitos, modeloMaisParecido, type ModeloBuscavel } from "./busca-de-modelo.ts";
import { nomeDoModelo } from "./texto-dos-filtros.ts";

const modelo = (familia: string, total: number | null): ModeloBuscavel => ({ familia, nome: nomeDoModelo(familia), total });

const carros = [
  modelo("HYUNDAI HB20", 2400),
  modelo("HYUNDAI HB20S", 900),
  modelo("CHEVROLET ONIX", 2100),
  modelo("CHEVROLET ONIX PLUS", 700),
  modelo("VOLKSWAGEN GOL", 1800),
  modelo("VOLKSWAGEN T-CROSS", 300),
  modelo("FIAT UNO", 800),
  modelo("TOYOTA COROLLA", 650),
  modelo("NISSAN KICKS", 400),
  modelo("HONDA HR-V", 380),
  modelo("MERCEDES-BENZ SPRINTER", 40),
  modelo("LAND ROVER EVOQUE", 12),
  modelo("JEEP RENEGADE", 500),
  modelo("CAOA CHERY TIGGO", null),
];

const motos = [
  modelo("HONDA CG 160", 3883),
  modelo("HONDA CG 150", 410),
  modelo("HONDA CG 125", 120),
  modelo("HONDA BIZ 125", 640),
  modelo("HONDA NXR 160", 386),
  modelo("HONDA PCX 160", 350),
  modelo("YAMAHA FZ 25", 300),
  modelo("YAMAHA FACTOR 150", 280),
  modelo("ROYAL ENFIELD HIMALAYAN", 9),
  modelo("SUZUKI EN 125", null),
];

const nomes = (lista: readonly ModeloBuscavel[], texto: string) => buscarModelos(lista, texto).map((r) => r.modelo.familia);
const primeiro = (lista: readonly ModeloBuscavel[], texto: string) => nomes(lista, texto)[0];

describe("buscarModelos", () => {
  it.each([
    ["hb20", "HYUNDAI HB20"],
    ["HB20", "HYUNDAI HB20"],
    ["hb 20", "HYUNDAI HB20"],
    ["HB-20", "HYUNDAI HB20"],
    ["  Hb20  ", "HYUNDAI HB20"],
    ["hb20s", "HYUNDAI HB20S"],
    ["HB 20 S", "HYUNDAI HB20S"],
    ["onix", "CHEVROLET ONIX"],
    ["ônix", "CHEVROLET ONIX"],
    ["ÔNIX PLUS", "CHEVROLET ONIX PLUS"],
    ["tcross", "VOLKSWAGEN T-CROSS"],
    ["t cross", "VOLKSWAGEN T-CROSS"],
    ["hrv", "HONDA HR-V"],
    ["hyundai hb20", "HYUNDAI HB20"],
  ])("carro: %j → %s", (texto, familia) => {
    expect(primeiro(carros, texto)).toBe(familia);
  });

  it.each([
    ["cg160", "HONDA CG 160"],
    ["CG 160", "HONDA CG 160"],
    ["cg-160", "HONDA CG 160"],
    ["cg 16", "HONDA CG 160"],
    ["biz 125", "HONDA BIZ 125"],
    ["biz125", "HONDA BIZ 125"],
    ["Biz", "HONDA BIZ 125"],
    ["honda cg 150", "HONDA CG 150"],
    ["fz25", "YAMAHA FZ 25"],
    ["factor", "YAMAHA FACTOR 150"],
  ])("moto: %j → %s", (texto, familia) => {
    expect(primeiro(motos, texto)).toBe(familia);
  });

  it.each([
    ["onyx", "CHEVROLET ONIX"],
    ["oinx", "CHEVROLET ONIX"],
    ["corola", "TOYOTA COROLLA"],
    ["corrola", "TOYOTA COROLLA"],
    ["kiks", "NISSAN KICKS"],
    ["renegate", "JEEP RENEGADE"],
    ["sprinte", "MERCEDES-BENZ SPRINTER"],
  ])("erro de digitação em carro: %j → %s", (texto, familia) => {
    expect(primeiro(carros, texto)).toBe(familia);
  });

  it.each([
    ["fator", "YAMAHA FACTOR 150"],
    ["himalaian", "ROYAL ENFIELD HIMALAYAN"],
    ["hymalayan", "ROYAL ENFIELD HIMALAYAN"],
  ])("erro de digitação em moto: %j → %s", (texto, familia) => {
    expect(primeiro(motos, texto)).toBe(familia);
  });

  it.each([
    ["vw gol", carros, "VOLKSWAGEN GOL"],
    ["VW T-Cross", carros, "VOLKSWAGEN T-CROSS"],
    ["gm onix", carros, "CHEVROLET ONIX"],
    ["chev onix", carros, "CHEVROLET ONIX"],
    ["hyunday hb20", carros, "HYUNDAI HB20"],
    ["mercedes sprinter", carros, "MERCEDES-BENZ SPRINTER"],
    ["m.benz sprinter", carros, "MERCEDES-BENZ SPRINTER"],
    ["lr evoque", carros, "LAND ROVER EVOQUE"],
    ["caoachery", carros, "CAOA CHERY TIGGO"],
    ["re himalayan", motos, "ROYAL ENFIELD HIMALAYAN"],
  ])("apelido de marca: %j → %s", (texto, lista, familia) => {
    expect(primeiro(lista, texto)).toBe(familia);
  });

  it("palavras fora de ordem", () => {
    expect(primeiro(carros, "gol vw")).toBe("VOLKSWAGEN GOL");
    expect(primeiro(motos, "160 cg")).toBe("HONDA CG 160");
  });

  it("encaixe exato vem antes de começo e de parecido, depois o mais registrado", () => {
    expect(buscarModelos(carros, "hb20").map((r) => [r.modelo.familia, r.encaixe])).toEqual([
      ["HYUNDAI HB20", "exato"],
      ["HYUNDAI HB20S", "inicio"],
    ]);
    expect(nomes(motos, "160")).toEqual(["HONDA CG 160", "HONDA NXR 160", "HONDA PCX 160"]);
    expect(nomes(motos, "honda").slice(0, 2)).toEqual(["HONDA CG 160", "HONDA BIZ 125"]);
  });

  it("não troca número: cg 155 não vira cg 150 nem cg 160", () => {
    expect(nomes(motos, "cg 155")).toEqual([]);
    expect(nomes(motos, "cg150")).toEqual(["HONDA CG 150"]);
  });

  it("termo curto não aceita erro", () => {
    expect(nomes(carros, "uni")).toEqual([]);
    expect(nomes(carros, "uno")).toEqual(["FIAT UNO"]);
  });

  it("menos de 2 letras, só espaço ou nada parecido não devolve nada", () => {
    expect(nomes(carros, "h")).toEqual([]);
    expect(nomes(carros, "   ")).toEqual([]);
    expect(nomes(carros, "--")).toEqual([]);
    expect(nomes(carros, "xyzwq")).toEqual([]);
  });

  it("modelo raro (total null) entra na busca, depois dos com total", () => {
    expect(buscarModelos(motos, "en 125")[0]).toEqual({ modelo: motos.at(-1), encaixe: "exato" });
    expect(nomes(motos, "125")).toEqual(["HONDA BIZ 125", "HONDA CG 125", "SUZUKI EN 125"]);
  });

  it("respeita o limite", () => {
    expect(buscarModelos(motos, "honda", 3)).toHaveLength(3);
  });
});

describe("modeloMaisParecido", () => {
  it("sugere o mais parecido quando a busca não acha", () => {
    expect(modeloMaisParecido(motos, "cg 155")?.familia).toBe("HONDA CG 150");
    expect(modeloMaisParecido(motos, "cg 170")?.familia).toBe("HONDA CG 160");
    expect(modeloMaisParecido(carros, "hb 30")?.familia).toBe("HYUNDAI HB20");
    expect(modeloMaisParecido(carros, "corollla cross")?.familia).toBe("TOYOTA COROLLA");
  });

  it("não sugere nada quando nada é parecido", () => {
    expect(modeloMaisParecido(carros, "bicicleta")).toBeNull();
    expect(modeloMaisParecido(carros, "x")).toBeNull();
    expect(modeloMaisParecido([], "onix")).toBeNull();
  });
});

describe("distância de edição", () => {
  it("conta troca de letras vizinhas como um erro", () => {
    expect(distanciaDeEdicao("oinx", "onix")).toBe(1);
    expect(distanciaDeEdicao("corola", "corolla")).toBe(1);
    expect(distanciaDeEdicao("", "abc")).toBe(3);
  });

  it("aceita mais erros em termos maiores", () => {
    expect([2, 3, 4, 6, 7, 12].map(errosAceitos)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
