import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App.tsx";
import { limparCache } from "../../dados/api.ts";
import { violacoesDeAcessibilidade } from "../../test/acessibilidade.ts";

const janela = { atualizadoAte: "2026-09-30", desde: "2025-10-01" };
const mensal = ["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"].map((mes, i) => ({ mes, total: i === 3 ? null : 300 + i }));
const respostas: Record<string, unknown> = {
  "/api/v1/modelos?veiculo=moto": {
    ...janela,
    veiculo: "moto",
    modelos: [
      { familia: "HONDA CG 160", nome: "Honda CG 160", total: 3883 },
      { familia: "HONDA CG 150", nome: "Honda CG 150", total: 410 },
      { familia: "YAMAHA FZ 25", nome: "Yamaha FZ 25", total: 300 },
      { familia: "HONDA BIZ 125", nome: "Honda BIZ 125", total: 640 },
    ],
    raros: [{ familia: "SUZUKI EN 125", nome: "Suzuki EN 125" }],
  },
  "/api/v1/modelos?veiculo=carro": {
    ...janela,
    veiculo: "carro",
    modelos: [
      { familia: "HYUNDAI HB20", nome: "Hyundai HB20", total: 2400 },
      { familia: "CHEVROLET ONIX", nome: "Chevrolet Onix", total: 2100 },
      { familia: "VOLKSWAGEN GOL", nome: "Volkswagen Gol", total: 1800 },
    ],
    raros: [],
  },
  "/api/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160": {
    ...janela,
    veiculo: "moto",
    familia: "HONDA CG 160",
    nome: "Honda CG 160",
    total: 3883,
    posicao: 1,
    porPeriodo: { madrugada: 847, manha: 807, tarde: 842, noite: 1332, "hora-incerta": 55 },
    mensal,
    variacao: -0.188,
  },
  "/api/v1/ranking?veiculo=moto&limite=10": {
    ...janela,
    veiculo: "moto",
    itens: [
      { posicao: 1, familia: "HONDA CG 160", nome: "Honda CG 160", total: 3883, variacao: -0.188 },
      { posicao: 2, familia: "HONDA NXR 160", nome: "Honda NXR 160", total: 386, variacao: 0.03 },
      { posicao: 3, familia: "SUZUKI X", nome: "Suzuki X", total: 7, variacao: null },
    ],
    outros: { modelos: 268, ocorrencias: 472 },
    naoIdentificado: 215,
    total: 11613,
  },
};

beforeEach(() => {
  limparCache();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const corpo = respostas[url];
      return corpo ? new Response(JSON.stringify(corpo), { status: 200 }) : new Response("{}", { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Meu veículo", () => {
  it("busca o modelo, sugere famílias e abre o resultado", async () => {
    const { container } = render(<App caminhoInicial="/meu-veiculo" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Modelo da moto" }), "cg 16");
    expect(await screen.findByRole("option", { name: /Honda CG 160.*3,9 mil/ })).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: "Honda CG 160" })).toBeTruthy();
  });

  it.each([
    ["cg160", "Honda CG 160"],
    ["CG-160", "Honda CG 160"],
    ["biz 125", "Honda BIZ 125"],
    ["fz25", "Yamaha FZ 25"],
  ])("moto: %j sugere %s primeiro", async (texto, nome) => {
    render(<App caminhoInicial="/meu-veiculo?veiculo=moto" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Modelo da moto" }), texto);
    const [opcao] = await screen.findAllByRole("option");
    expect(opcao?.textContent).toContain(nome);
  });

  it.each([
    ["hb 20", "Hyundai HB20"],
    ["HB-20", "Hyundai HB20"],
    ["ônix", "Chevrolet Onix"],
    ["onyx", "Chevrolet Onix"],
    ["vw gol", "Volkswagen Gol"],
  ])("carro: %j sugere %s primeiro", async (texto, nome) => {
    render(<App caminhoInicial="/meu-veiculo?veiculo=carro" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Modelo do carro" }), texto);
    const [opcao] = await screen.findAllByRole("option");
    expect(opcao?.textContent).toContain(nome);
  });

  it("combobox: rótulo visível, setas, Enter, Esc fecha e depois limpa", async () => {
    render(<App caminhoInicial="/meu-veiculo?veiculo=moto" />);
    expect(screen.getByText("Tipo de veículo")).toBeTruthy();
    const campo = screen.getByRole("combobox", { name: "Modelo da moto" });
    expect(screen.getByText("Modelo da moto").tagName).toBe("LABEL");
    await userEvent.type(campo, "honda");
    expect(await screen.findAllByRole("option")).toHaveLength(3);
    expect(campo.getAttribute("aria-expanded")).toBe("true");
    expect(within(screen.getByRole("main")).getByRole("status").textContent).toBe("3 modelos encontrados. Use as setas pra escolher.");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(campo.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]?.id);
    expect(screen.getAllByRole("option")[1]?.getAttribute("aria-selected")).toBe("true");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(campo.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[2]?.id);
    await userEvent.keyboard("{Escape}");
    expect(campo.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect((campo as HTMLInputElement).value).toBe("honda");
    await userEvent.keyboard("{Escape}");
    expect((campo as HTMLInputElement).value).toBe("");
    await userEvent.type(campo, "biz");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("modelo raro aparece com menos de 5, sem número", async () => {
    const { container } = render(<App caminhoInicial="/meu-veiculo?veiculo=moto" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Modelo da moto" }), "en125");
    const opcao = await screen.findByRole("option", { name: /Suzuki EN 125/ });
    expect(opcao.textContent).toContain("Menos de 5 ocorrências nos últimos 12 meses");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("não achou: sugere o mais parecido, o outro tipo e o ranking", async () => {
    const { container } = render(<App caminhoInicial="/meu-veiculo?veiculo=moto" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Modelo da moto" }), "cg 155");
    expect(await screen.findByText("Nenhum modelo encontrado com “cg 155”.")).toBeTruthy();
    expect(screen.getByText(/Não achamos “cg 155” entre as motos/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Honda CG 150" }).getAttribute("href")).toBe("/meu-veiculo/moto/HONDA%20CG%20150");
    expect(screen.getByRole("link", { name: /Ver as motos com mais registros/ }).getAttribute("href")).toBe("/ranking?veiculo=moto");
    expect(screen.queryByRole("button", { name: /Procurar em carros/ })).toBeNull();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("não achou na moto, mas existe em carro: oferece trocar", async () => {
    render(<App caminhoInicial="/meu-veiculo?veiculo=moto" />);
    const campo = screen.getByRole("combobox", { name: "Modelo da moto" });
    await userEvent.type(campo, "hb20");
    await userEvent.click(await screen.findByRole("button", { name: "Procurar em carros" }));
    expect(screen.getByRole("combobox", { name: "Modelo do carro" })).toBe(campo);
    const [opcao] = await screen.findAllByRole("option");
    expect(opcao?.textContent).toContain("Hyundai HB20");
  });

  it("erro ao carregar modelos oferece tentar de novo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    render(<App caminhoInicial="/meu-veiculo?veiculo=carro" />);
    expect(await screen.findByText("Não deu pra carregar os modelos agora.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("resultado: destaque, posição, percentuais por período, variação e tabela com k", async () => {
    const { container } = render(<App caminhoInicial="/meu-veiculo/moto/HONDA%20CG%20160" />);
    expect(await screen.findByText("3,9 mil ocorrências registradas")).toBeTruthy();
    expect(screen.getByText("Moto mais registrada em SP")).toBeTruthy();
    expect(screen.getByText(/1º entre as motos/)).toBeTruthy();
    expect(screen.getByText("35%")).toBeTruthy();
    expect(screen.getByText("Caiu 19% em relação aos 12 meses anteriores.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver no mapa onde houve mais registros" }).getAttribute("href")).toBe("/lugar?veiculo=moto&modelo=HONDA%20CG%20160");
    await userEvent.click(screen.getByRole("button", { name: /Ver como tabela/ }));
    expect(screen.getByRole("row", { name: "jan/2026 Menos de 5" })).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("modelo sem registros mostra aviso", async () => {
    render(<App caminhoInicial="/meu-veiculo/moto/NADA" />);
    expect(screen.getByRole("heading", { level: 1, name: "NADA" })).toBeTruthy();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "NADA" })).toBeTruthy();
  });
});

describe("Limitações e reportar problema no modelo", () => {
  it("resultado do modelo explica as limitações e reporta só a família, sem violações do axe", async () => {
    const { container } = render(<App caminhoInicial="/meu-veiculo/moto/HONDA%20CG%20160" />);
    await screen.findByText("3,9 mil ocorrências registradas");
    const nota = screen.getByRole("note");
    expect(nota.textContent).toContain("muito furto não chega à polícia");
    expect(screen.getByRole("link", { name: "Entenda os dados" }).getAttribute("href")).toBe("/sobre");
    const url = new URL(screen.getByRole("link", { name: "Reportar problema neste dado" }).getAttribute("href") ?? "");
    expect(url.searchParams.get("title")).toBe("Problema no dado: Honda CG 160 (moto)");
    expect(url.searchParams.get("contexto")).toBe("Modelo: Honda CG 160\nFamília: HONDA CG 160\nVeículo: moto\nDados até: 30/09/2026");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("ranking avisa que mostra registros, não risco", async () => {
    render(<App caminhoInicial="/ranking?veiculo=moto" />);
    await screen.findAllByText("↓ caiu 19% vs. 12 meses anteriores");
    expect(screen.getByRole("note").textContent).toContain("O ranking mostra registros, não o risco de cada modelo.");
    expect(screen.getByText("Últimos 12 meses (01/10/2025 a 30/09/2026).")).toBeTruthy();
  });
});

describe("Ranking", () => {
  it("lista com variação, marca o seu modelo e mostra outros e não identificados", async () => {
    const { container } = render(<App caminhoInicial="/ranking?veiculo=moto&seu=HONDA%20CG%20160" />);
    expect(await screen.findAllByText("↓ caiu 19% vs. 12 meses anteriores")).toHaveLength(2);
    expect(screen.getAllByText("= estável, +3% vs. 12 meses anteriores")).toHaveLength(2);
    expect(screen.getAllByText("sem comparação com os 12 meses anteriores")).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Posição" }).getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getByRole("row", { name: /1º Honda CG 160 · Seu modelo 3,9 mil/ })).toBeTruthy();
    expect(screen.getAllByText("Seu modelo")).toHaveLength(2);
    expect(screen.getByText(/268 modelos, 472 ocorrências · Modelo não identificado no boletim: 215/)).toBeTruthy();
    for (const link of screen.getAllByRole("link", { name: /Honda CG 160/ })) expect(link.getAttribute("href")).toBe("/meu-veiculo/moto/HONDA%20CG%20160");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });
});
