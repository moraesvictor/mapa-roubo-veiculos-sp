import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { App } from "../App.tsx";
import { ErroDeCarregamento, formatarEspera } from "../componentes/ErroDeCarregamento.tsx";
import { violacoesDeAcessibilidade } from "../test/acessibilidade.ts";
import { carregar, ErroDaApi, limparCache, segundosDoRetryAfter, useRecurso } from "./api.ts";

const Esquema = z.object({ ok: z.boolean() });

function responder(status: number, retryAfter?: string) {
  return new Response(JSON.stringify(status === 200 ? { ok: true } : { erro: "x" }), { status, headers: retryAfter ? { "retry-after": retryAfter } : {} });
}

beforeEach(() => limparCache());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  limparCache();
});

describe("segundosDoRetryAfter", () => {
  it("lê segundos, data HTTP e ignora valor inválido", () => {
    const agora = Date.parse("2026-12-15T12:00:00Z");
    expect(segundosDoRetryAfter("42", agora)).toBe(42);
    expect(segundosDoRetryAfter("Tue, 15 Dec 2026 12:00:30 GMT", agora)).toBe(30);
    expect(segundosDoRetryAfter("Tue, 15 Dec 2026 11:00:00 GMT", agora)).toBe(0);
    expect(segundosDoRetryAfter(null, agora)).toBeNull();
    expect(segundosDoRetryAfter("logo", agora)).toBeNull();
  });
});

describe("carregar", () => {
  it("classifica 503 como base carregando e 429 como limite, com o Retry-After", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/a") ? responder(503, "60") : url.endsWith("/b") ? responder(429, "42") : responder(500))));
    const [a, b, c] = await Promise.all(["/a", "/b", "/c"].map((caminho) => carregar(caminho, Esquema).then(() => null, (e: unknown) => e as ErroDaApi)));
    expect([a?.tipo, a?.tentarEmS]).toEqual(["base-carregando", 60]);
    expect([b?.tipo, b?.tentarEmS]).toEqual(["limite", 42]);
    expect([c?.tipo, c?.tentarEmS]).toEqual(["outro", null]);
  });

  it("sem Retry-After, o limite libera depois de 60 s", () => {
    const erro = new ErroDaApi("x", 429);
    expect(erro.liberadoEm - erro.ocorridoEm).toBe(60_000);
  });
});

describe("useRecurso", () => {
  it("com 503 tenta de novo sozinho 3 vezes com espera crescente e para", async () => {
    vi.useFakeTimers();
    const busca = vi.fn(async () => responder(503, "60"));
    vi.stubGlobal("fetch", busca);
    const { result } = renderHook(() => useRecurso("/v1/x", Esquema));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current?.estado).toBe("erro");
    expect(result.current?.estado === "erro" && result.current.tentandoSozinho).toBe(true);
    expect(busca).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(busca).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(busca).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(3999));
    expect(busca).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(busca).toHaveBeenCalledTimes(3);
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(busca).toHaveBeenCalledTimes(4);
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(busca).toHaveBeenCalledTimes(4);
    expect(result.current?.estado === "erro" && result.current.tentandoSozinho).toBe(false);

    act(() => result.current?.tentarDeNovo());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(busca).toHaveBeenCalledTimes(5);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(busca).toHaveBeenCalledTimes(6);
  });

  it("depois do 503 mostra os dados quando a base abre", async () => {
    vi.useFakeTimers();
    let aberta = false;
    vi.stubGlobal("fetch", vi.fn(async () => (aberta ? responder(200) : responder(503, "60"))));
    const { result } = renderHook(() => useRecurso("/v1/x", Esquema));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current?.estado).toBe("erro");
    aberta = true;
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current).toMatchObject({ estado: "pronto", dados: { ok: true } });
  });

  it("com 429 não tenta de novo sozinho", async () => {
    vi.useFakeTimers();
    const busca = vi.fn(async () => responder(429, "42"));
    vi.stubGlobal("fetch", busca);
    const { result } = renderHook(() => useRecurso("/v1/x", Esquema));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(busca).toHaveBeenCalledTimes(1);
    expect(result.current?.estado === "erro" && result.current.tentandoSozinho).toBe(false);
  });
});

describe("ErroDeCarregamento", () => {
  it("formata a espera em segundos ou minutos", () => {
    expect([formatarEspera(1), formatarEspera(42), formatarEspera(60), formatarEspera(61)]).toEqual(["1 segundo", "42 segundos", "1 minuto", "2 minutos"]);
  });

  it("503: anuncia por status, explica que os dados estão carregando e deixa tentar de novo", async () => {
    const tentarDeNovo = vi.fn();
    const { container } = render(<ErroDeCarregamento erro={new ErroDaApi("x", 503, 60)} mensagem="genérica" tentarDeNovo={tentarDeNovo} />);
    expect(screen.getByRole("status").textContent).toMatch(/Os dados estão sendo carregados\. Tente de novo em instantes\./);
    expect(screen.queryByText("genérica")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentarDeNovo).toHaveBeenCalledOnce();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("503 com nova tentativa automática avisa que está tentando sozinho", () => {
    render(<ErroDeCarregamento erro={new ErroDaApi("x", 503, 60)} mensagem="genérica" tentarDeNovo={vi.fn()} tentandoSozinho />);
    expect(screen.getByRole("status").textContent).toMatch(/tentando de novo automaticamente/);
  });

  it("429: anuncia por alert, mostra a contagem e só libera o botão depois do Retry-After", async () => {
    vi.useFakeTimers();
    const tentarDeNovo = vi.fn();
    const { container } = render(<ErroDeCarregamento erro={new ErroDaApi("x", 429, 42)} mensagem="genérica" tentarDeNovo={tentarDeNovo} />);
    expect(screen.getByRole("alert").textContent).toMatch(/Muitas consultas seguidas\..*espere 42 segundos/);
    const botao = screen.getByRole("button", { name: "Tentar de novo em 42 s" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    act(() => botao.click());
    expect(tentarDeNovo).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").contains(botao)).toBe(false);

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole("button", { name: "Tentar de novo em 32 s" })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(32_000));
    const liberado = screen.getByRole("button", { name: "Tentar de novo" });
    expect(liberado.getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Pronto, já dá pra tentar de novo.");
    act(() => liberado.click());
    expect(tentarDeNovo).toHaveBeenCalledOnce();
    vi.useRealTimers();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("outros erros continuam com a mensagem da tela", () => {
    render(<ErroDeCarregamento erro={new ErroDaApi("x", 500)} mensagem="Não deu pra carregar o ranking agora." tentarDeNovo={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe("Não deu pra carregar o ranking agora.");
  });
});

describe("telas que buscam dados", () => {
  const TELAS = [
    ["Lugar", "/lugar"],
    ["tabela da cidade", "/lugar/tabela"],
    ["tabela da área", "/lugar/tabela?area=88a8100cc7fffff"],
    ["Meu veículo", "/meu-veiculo"],
    ["resultado do modelo", "/meu-veiculo/moto/HONDA%20CG%20160"],
    ["Ranking", "/ranking"],
    ["Sobre", "/sobre"],
  ] as const;

  it.each(TELAS)("%s mostra o estado de base carregando no 503", async (_, caminho) => {
    vi.stubGlobal("fetch", vi.fn(async () => responder(503, "60")));
    render(<App caminhoInicial={caminho} />);
    expect(await screen.findByText("Os dados estão sendo carregados.")).toBeTruthy();
    expect(screen.queryByText(/Não deu pra carregar/)).toBeNull();
  });

  it.each(TELAS)("%s mostra o estado de limite no 429", async (_, caminho) => {
    vi.stubGlobal("fetch", vi.fn(async () => responder(429, "42")));
    render(<App caminhoInicial={caminho} />);
    expect(await screen.findByText("Muitas consultas seguidas.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tentar de novo em \d+ s/ }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByText(/Não deu pra carregar/)).toBeNull();
  });

  it.each([
    [503, "Os números aparecem quando os dados terminarem de carregar."],
    [429, "Os números voltam quando der pra consultar de novo."],
    [500, "Não deu pra carregar os números agora."],
  ])("no Lugar, o resumo da cidade sai do Carregando no %s", async (status, texto) => {
    vi.stubGlobal("fetch", vi.fn(async () => responder(status, "60")));
    render(<App caminhoInicial="/lugar" />);
    const resumo = await screen.findByRole("region", { name: "São Paulo, cidade toda" });
    await waitFor(() => expect(resumo.textContent).toContain(texto));
    expect(resumo.textContent).not.toContain("Carregando…");
    expect(resumo.getAttribute("aria-busy")).toBe("false");
  });

  it("busca por CEP mostra o estado de limite no 429", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => responder(429, "20")));
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Endereço, CEP ou região" }), "01310-200");
    expect(await screen.findByText("Muitas consultas seguidas.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tentar de novo em \d+ s/ }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByText(/Não deu pra buscar agora/)).toBeNull();
  });
});
