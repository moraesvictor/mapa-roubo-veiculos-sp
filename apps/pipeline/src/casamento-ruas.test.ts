import type { Lugar } from "@mapa/core";
import { latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import { chaveDeGrafia, chaveDeRua, construirIndice, criarCanonizador, diagnosticar, distanciaAte, motivoProvavel, tipoDeVia } from "./casamento-ruas.ts";

const CENTRO = latLngToCell(-23.5614, -46.6558, 8);
const LONGE = latLngToCell(-23.7, -46.5, 8);
const rua = (nome: string, outros?: string[], celulas = [CENTRO]): Lugar => ({
  nome,
  ...(outros ? { outros } : {}),
  tipo: "rua",
  perto: "Bela Vista",
  celulas,
  celula: celulas[0] ?? CENTRO,
  centro: [0, 0],
});

const lugares: Lugar[] = [
  rua("Avenida Paulista"),
  rua("Rua Antônio de Camardo"),
  rua("Avenida Professor Luiz Ignácio Anhaia Mello"),
  rua("Rua Cambaxirra", ["Rua Guirá"]),
  rua("Rua Isabel Schimidt"),
  rua("Avenida Cardeal Mota"),
  rua("Rua Sant'Anna"),
  rua("Rua Manuel de Paiva"),
  rua("Rua Doutor Arnaldo"),
  rua("Rua das Flores"),
  rua("Rua Flores"),
  rua("Avenida Osvaldo Pucci"),
  { ...rua("Pinheiros"), tipo: "bairro" },
];

describe("chaves de comparação", () => {
  it("ignora preposição, acento, apóstrofo e expande abreviação", () => {
    expect(chaveDeRua("RUA ANTONIO CAMARDO")).toBe(chaveDeRua("Rua Antônio de Camardo"));
    expect(chaveDeRua("AV. DR. ARNALDO")).toBe("avenida doutor arnaldo");
    expect(chaveDeRua("RUA SANTANNA")).toBe(chaveDeRua("Rua Sant'Anna"));
    expect(chaveDeRua("TRAVESSA 5")).toBe("travessa 5");
  });

  it("aproxima variações de grafia comuns", () => {
    expect(chaveDeGrafia("AVENIDA CARDEAL MOTTA")).toBe(chaveDeGrafia("Avenida Cardeal Mota"));
    expect(chaveDeGrafia("RUA MANOEL DE PAIVA")).toBe(chaveDeGrafia("Rua Manuel de Paiva"));
    expect(chaveDeGrafia("RUA SOUZA")).toBe(chaveDeGrafia("Rua Sousa"));
    expect(chaveDeGrafia("RUA ISABEL SCHMIDT")).not.toBe(chaveDeGrafia("Rua Isabel Schimidt"));
  });
});

describe("canonizador de ruas", () => {
  const canonizar = criarCanonizador(lugares);

  it("mantém o nome que já casa", () => {
    expect(canonizar("AVENIDA PAULISTA")).toBe("AVENIDA PAULISTA");
  });

  it("troca pelo nome do índice quando só há uma rua com a mesma chave", () => {
    expect(canonizar("RUA ANTONIO CAMARDO")).toBe("RUA ANTONIO DE CAMARDO");
    expect(canonizar("RUA DR ARNALDO")).toBe("RUA DOUTOR ARNALDO");
    expect(canonizar("RUA SANTANNA")).toBe("RUA SANT'ANNA");
  });

  it("usa nome antigo ou alternativo do OSM", () => {
    expect(canonizar("RUA GUIRA")).toBe("RUA CAMBAXIRRA");
  });

  it("completa nome cortado em 40 caracteres pela SSP só quando o prefixo é único", () => {
    expect(canonizar("AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA ME")).toBe("AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA MELLO");
    expect(canonizar("AVENIDA PROF")).toBe("AVENIDA PROF");
  });

  it("corrige grafia só pela chave de grafia, sem distância de edição", () => {
    expect(canonizar("AVENIDA CARDEAL MOTTA")).toBe("AVENIDA CARDEAL MOTA");
    expect(canonizar("RUA MANOEL DE PAIVA")).toBe("RUA MANUEL DE PAIVA");
    expect(canonizar("RUA ISABEL SCHMIDT")).toBe("RUA ISABEL SCHMIDT");
  });

  it("não troca quando a chave é ambígua nem muda o tipo de via", () => {
    expect(canonizar("RUA DE FLORES")).toBe("RUA DE FLORES");
    expect(canonizar("RUA OSVALDO PUCCI")).toBe("RUA OSVALDO PUCCI");
  });
});

describe("diagnóstico do casamento", () => {
  const indice = construirIndice(lugares);

  it("classifica o tipo de via", () => {
    expect(tipoDeVia("AVENIDA PAULISTA")).toBe("AVENIDA");
    expect(tipoDeVia("ANHANGUERA")).toBe("SEM TIPO");
  });

  it("aponta o motivo provável", () => {
    expect(motivoProvavel("RODOVIA ANHANGUERA", indice).motivo).toBe("rodovia-ou-marginal");
    expect(motivoProvavel("RUA GUIRA", indice)).toEqual({ motivo: "nome-alternativo-no-osm", sugestao: "RUA CAMBAXIRRA" });
    expect(motivoProvavel("AV DR ARNALDO", indice).motivo).toBe("tipo-de-via-diferente");
    expect(motivoProvavel("RUA DR ARNALDO", indice)).toEqual({ motivo: "abreviacao", sugestao: "RUA DOUTOR ARNALDO" });
    expect(motivoProvavel("RUA ANTONIO CAMARDO", indice).motivo).toBe("preposicao-ou-pontuacao");
    expect(motivoProvavel("RUA OSVALDO PUCCI", indice)).toEqual({ motivo: "tipo-de-via-diferente", sugestao: "AVENIDA OSVALDO PUCCI" });
    expect(motivoProvavel("OSVALDO PUCCI", indice).motivo).toBe("sem-tipo-de-via");
    expect(motivoProvavel("RUA ISABEL SCHMIDT", indice)).toEqual({ motivo: "grafia", sugestao: "RUA ISABEL SCHIMIDT" });
    expect(motivoProvavel("AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA ME", indice)).toEqual({ motivo: "nome-cortado-pela-ssp", sugestao: "AVENIDA PROFESSOR LUIZ IGNACIO ANHAIA MELLO" });
    expect(motivoProvavel("RUA QUE NAO EXISTE", indice).motivo).toBe("nao-encontrada");
  });

  it("conta registros, distintos, vizinhança e sem logradouro", () => {
    const d = diagnosticar(
      [
        { rua: "AVENIDA PAULISTA", h3: CENTRO },
        { rua: "AVENIDA PAULISTA", h3: LONGE },
        { rua: "AVENIDA PAULISTA", h3: null },
        { rua: "RUA GUIRA", h3: CENTRO },
        { rua: null, h3: null },
      ],
      indice,
    );
    expect(d.registros).toBe(5);
    expect(d.semLogradouro).toBe(1);
    expect(d.comLogradouro).toEqual({ registros: 4, casaram: 3, naVizinhanca: 1, distintos: 2, distintosQueCasaram: 1 });
    expect(d.porTipo["AVENIDA"]?.casaram).toBe(3);
    expect(d.porMotivo["nome-alternativo-no-osm"]).toEqual({ logradouros: 1, registros: 1 });
    expect(d.semCasamento).toEqual([{ rua: "RUA GUIRA", registros: 1, motivo: "nome-alternativo-no-osm", sugestao: "RUA CAMBAXIRRA" }]);
  });

  it("distância de edição com limite", () => {
    expect(distanciaAte("schmidt", "schimidt", 2)).toBe(1);
    expect(distanciaAte("abc", "xyz", 1)).toBe(2);
  });
});
