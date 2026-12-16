import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App.tsx";
import { limparCache } from "../../dados/api.ts";
import { violacoesDeAcessibilidade } from "../../test/acessibilidade.ts";

const sobre = {
  atualizadoAte: "2026-09-30",
  desde: "2025-10-01",
  fonte: "SSP-SP, Veículos subtraídos (https://www.ssp.sp.gov.br/estatistica/consultas)",
  processadoEm: "2026-10-12T14:03:00.000Z",
  versaoDoPipeline: "0.4.0",
  ocorrencias: 61234,
  foraDoMapa: { total: 3410, semCoordenada: 2100, vedadas: 870, lotes: 512, pontoGenerico: 0 },
  periodo: { calculado: 58000, rotuloDaSsp: 2900, horaIncerta: 334 },
  modeloNaoIdentificado: 1215,
};

let resposta: () => Response;

beforeEach(() => {
  limparCache();
  resposta = () => new Response(JSON.stringify(sobre), { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url === "/api/v1/sobre" ? resposta() : new Response("{}", { status: 404 }))),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Sobre os dados", () => {
  it("mostra fonte, período, fora do mapa, lotes, períodos do dia e limitações com os números do endpoint", async () => {
    const { container } = render(<App caminhoInicial="/sobre" />);
    expect(screen.getByRole("heading", { level: 1, name: "Sobre os dados" })).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "De onde vêm os dados" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ssp\.sp\.gov\.br/ }).getAttribute("href")).toBe("https://www.ssp.sp.gov.br/estatistica/consultas");
    expect(screen.getByText("De 01/10/2025 até 30/09/2026")).toBeTruthy();
    expect(screen.getByRole("row", { name: "Registros usados no total 61.234" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Aparecem no mapa 57.824" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Ficam fora do mapa 3.410" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Endereço não divulgado pela SSP 870" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Registros em lote 512" })).toBeTruthy();
    expect(screen.getByText(/Um mesmo registro pode ter mais de um motivo/)).toBeTruthy();
    expect(screen.getByText(/20 ou mais registros com o mesmo endereço e a mesma delegacia, com pelo menos 80% deles dentro de 30 dias/)).toBeTruthy();
    expect(screen.getByText(/Ficam fora do mapa, das zonas de concentração e da consulta por rua/)).toBeTruthy();
    expect(screen.getByText(/menos de 5/)).toBeTruthy();
    expect(screen.getByText(/hexágono de cerca de 1 km/)).toBeTruthy();
    expect(screen.getByText(/A SSP não publica os horários/)).toBeTruthy();
    expect(screen.getByRole("row", { name: "Madrugada 0h–5h59" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Noite 18h–23h59" })).toBeTruthy();
    expect(screen.getByText(/334 registros não têm nem hora nem período/)).toBeTruthy();
    expect(screen.getByText(/1\.215 registros não informam o modelo/)).toBeTruthy();
    expect(screen.getByText(/Muitos furtos não viram boletim/)).toBeTruthy();

    const titulos = within(container).getAllByRole("heading").map((h) => h.tagName);
    expect(titulos.filter((t) => t === "H1")).toHaveLength(1);
    expect(titulos.every((t) => t === "H1" || t === "H2")).toBe(true);
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("mostra carregando enquanto espera", async () => {
    const { container } = render(<App caminhoInicial="/sobre" />);
    expect(within(screen.getByRole("main")).getByRole("status").textContent).toMatch(/Carregando/);
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("mostra erro e tenta de novo", async () => {
    resposta = () => new Response("{}", { status: 500 });
    const { container } = render(<App caminhoInicial="/sobre" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não deu pra carregar/);
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
    resposta = () => new Response(JSON.stringify(sobre), { status: 200 });
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { level: 2, name: "De onde vêm os dados" })).toBeTruthy();
  });

  it("avisa quando ainda não há dados", async () => {
    resposta = () => new Response(JSON.stringify({ ...sobre, ocorrencias: 0, foraDoMapa: { total: 0, semCoordenada: 0, vedadas: 0, lotes: 0, pontoGenerico: 0 } }), { status: 200 });
    render(<App caminhoInicial="/sobre" />);
    expect(await screen.findByText(/Ainda não há dados processados/)).toBeTruthy();
  });
});
