import { arquivoDaCopia } from "@mapa/core";
import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { App } from "../App.tsx";
import { AvisoDaCopia } from "../componentes/AvisoDaCopia.tsx";
import { ErroDeCarregamento } from "../componentes/ErroDeCarregamento.tsx";
import { violacoesDeAcessibilidade } from "../test/acessibilidade.ts";
import { carregar, ErroDaApi, LIMITE_COM_COPIA_MS, LIMITE_SEM_COPIA_MS, limparCache, PAUSA_DO_BFF_MS, useDadosDaCopia } from "./api.ts";

vi.mock("../mapa/MapaDeZonas.tsx", () => ({ default: () => <p>mapa de teste</p> }));

const Esquema = z.object({ fonte: z.string() });
const ZONAS = "/v1/zonas?veiculo=moto";
const COPIA_DAS_ZONAS = arquivoDaCopia(ZONAS) ?? "";

type Bff = "ok" | "503" | "400" | "rede" | "lento" | "html";
let bff: Bff = "ok";
let copia: Record<string, unknown> = {};
const pedidos: string[] = [];

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

function simular(url: string, init?: RequestInit): Promise<Response> {
  pedidos.push(url);
  if (url.startsWith("/copia/")) {
    const corpo = copia[url];
    return Promise.resolve(corpo === undefined ? new Response("<!doctype html><title>app</title>", { status: 200, headers: { "content-type": "text/html" } }) : json(corpo));
  }
  if (bff === "rede") return Promise.reject(new TypeError("Failed to fetch"));
  if (bff === "lento")
    return new Promise((_, falhar) => {
      init?.signal?.addEventListener("abort", () => falhar(new DOMException("This operation was aborted", "AbortError")));
    });
  if (bff === "503") return Promise.resolve(json({ erro: "dados indisponíveis" }, 503));
  if (bff === "400") return Promise.resolve(json({ erro: "parâmetro inválido" }, 400));
  if (bff === "html") return Promise.resolve(new Response("<!doctype html>", { status: 200 }));
  return Promise.resolve(json({ fonte: "bff" }));
}

const texto = (elemento: Element) => elemento.textContent?.replace(/\s+/g, " ").trim();

beforeEach(() => {
  limparCache();
  bff = "ok";
  copia = { [COPIA_DAS_ZONAS]: { fonte: "copia" } };
  pedidos.length = 0;
  vi.stubGlobal("fetch", vi.fn(simular));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  limparCache();
});

describe("cópia estática quando o BFF não responde", () => {
  it("usa o BFF quando ele responde", async () => {
    const origem = renderHook(() => useDadosDaCopia());
    expect(await carregar(ZONAS, Esquema)).toEqual({ fonte: "bff" });
    expect(pedidos).toEqual([`/api${ZONAS}`]);
    expect(origem.result.current).toBe(false);
  });

  it.each<Bff>(["503", "rede", "html"])("lê a cópia quando o BFF dá %s", async (modo) => {
    bff = modo;
    const origem = renderHook(() => useDadosDaCopia());
    expect(await act(() => carregar(ZONAS, Esquema))).toEqual({ fonte: "copia" });
    expect(pedidos).toEqual([`/api${ZONAS}`, COPIA_DAS_ZONAS]);
    expect(COPIA_DAS_ZONAS).toMatch(/^\/copia\/v1\/zonas\/[0-9a-f]{16}\.json$/);
    expect(origem.result.current).toBe(true);
  });

  it("desiste do BFF depois de 4 s e lê a cópia", async () => {
    vi.useFakeTimers();
    bff = "lento";
    const resultado = carregar(ZONAS, Esquema);
    await vi.advanceTimersByTimeAsync(LIMITE_COM_COPIA_MS - 1);
    expect(pedidos).toEqual([`/api${ZONAS}`]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await resultado).toEqual({ fonte: "copia" });
  });

  it("depois de cair pra cópia, vai direto nela por um tempo e depois volta a tentar o BFF", async () => {
    vi.useFakeTimers();
    bff = "rede";
    const outra = "/v1/zonas?veiculo=carro";
    copia[arquivoDaCopia(outra) ?? ""] = { fonte: "copia" };
    await carregar(ZONAS, Esquema);
    pedidos.length = 0;
    expect(await carregar(outra, Esquema)).toEqual({ fonte: "copia" });
    expect(pedidos).toEqual([arquivoDaCopia(outra)]);

    bff = "ok";
    await vi.advanceTimersByTimeAsync(PAUSA_DO_BFF_MS);
    const origem = renderHook(() => useDadosDaCopia());
    expect(origem.result.current).toBe(true);
    expect(await act(() => carregar("/v1/zonas?veiculo=carro&tipo=furto", Esquema))).toEqual({ fonte: "bff" });
    expect(origem.result.current).toBe(false);
  });

  it("não cai pra cópia em erro do pedido (4xx)", async () => {
    bff = "400";
    await expect(carregar(ZONAS, Esquema)).rejects.toMatchObject({ status: 400, tipo: "outro" });
    expect(pedidos).toEqual([`/api${ZONAS}`]);
  });

  it("sem arquivo na cópia (o Cloudflare devolve o index.html), avisa que o serviço está acordando", async () => {
    bff = "rede";
    copia = {};
    await expect(carregar(ZONAS, Esquema)).rejects.toMatchObject({ tipo: "acordando" });
  });

  it("503 sem cópia continua como base carregando", async () => {
    bff = "503";
    copia = {};
    await expect(carregar(ZONAS, Esquema)).rejects.toMatchObject({ tipo: "base-carregando" });
  });

  it("CEP e rua não estão na cópia: esperam mais e avisam que o serviço está acordando", async () => {
    vi.useFakeTimers();
    bff = "lento";
    const cep = carregar("/v1/cep/01310200", Esquema).then(() => null, (e: unknown) => e as ErroDaApi);
    await vi.advanceTimersByTimeAsync(LIMITE_COM_COPIA_MS);
    expect(pedidos).toEqual(["/api/v1/cep/01310200"]);
    await vi.advanceTimersByTimeAsync(LIMITE_SEM_COPIA_MS - LIMITE_COM_COPIA_MS);
    expect((await cep)?.tipo).toBe("acordando");
    expect(pedidos).toEqual(["/api/v1/cep/01310200"]);
  });
});

describe("telas com o BFF dormindo", () => {
  const janela = { atualizadoAte: "2026-09-30", desde: "2025-10-01" };
  const daCopia = (caminho: string, corpo: unknown) => [arquivoDaCopia(caminho) ?? "", corpo] as const;

  it("o mapa abre pela cópia, com o aviso discreto e sem violações do axe", async () => {
    bff = "rede";
    copia = Object.fromEntries([
      daCopia("/v1/geometria", { type: "FeatureCollection", features: [] }),
      daCopia("/v1/zonas", { ...janela, total: 32389, poucosRegistros: false, modelo: null, celulas: [] }),
    ]);
    const { container } = render(<App caminhoInicial="/lugar" />);
    expect(await screen.findByText("Mostrando a última versão publicada.")).toBeTruthy();
    expect(screen.getAllByRole("status").some((s) => texto(s) === "Mostrando a última versão publicada. Algumas buscas podem demorar.")).toBe(true);
    expect(await screen.findByText("mapa de teste")).toBeTruthy();
    expect(screen.getByText(/32\.389 ocorrências/)).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("rua fora da cópia mostra que o serviço está acordando, com Tentar de novo", async () => {
    bff = "rede";
    const area = "88a8100cc7fffff";
    copia = Object.fromEntries([
      daCopia("/v1/geometria", { type: "FeatureCollection", features: [] }),
      daCopia("/v1/zonas", { ...janela, total: 32389, poucosRegistros: false, modelo: null, celulas: [] }),
      daCopia(`/v1/area/${area}`, {
        ...janela,
        h3: area,
        zona: false,
        total: 59,
        porPeriodo: { madrugada: null, manha: 18, tarde: null, noite: 36, "hora-incerta": null },
        porTipoDeLocal: { "via-publica": 56, estacionamento: null, outros: null },
        arredores: [],
      }),
    ]);
    render(<App caminhoInicial={`/lugar?area=${area}&local=Avenida%20Paulista&categoria=rua`} />);
    const rua = await screen.findByRole("region", { name: "Na Avenida Paulista inteira" });
    expect(await within(rua).findByText("O serviço está acordando.")).toBeTruthy();
    expect(within(rua).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "59 ocorrências registradas" })).toBeTruthy();
  });

  it("CEP com o serviço dormindo explica e deixa tentar de novo", async () => {
    bff = "rede";
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.type(screen.getByRole("combobox", { name: "Endereço, CEP ou região" }), "01310-200");
    expect(await screen.findByText("O serviço está acordando.", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });
});

describe("componentes", () => {
  it("aviso da cópia: status vazio quando os dados vêm do serviço, texto visível com a cópia e dá pra fechar", async () => {
    const { rerender, container } = render(<AvisoDaCopia ativo={false} />);
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<AvisoDaCopia ativo />);
    expect(texto(screen.getByRole("status"))).toBe("Mostrando a última versão publicada. Algumas buscas podem demorar.");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("erro de serviço acordando: anuncia por status, explica sem depender de cor e deixa tentar de novo", async () => {
    const tentarDeNovo = vi.fn();
    const { container } = render(<ErroDeCarregamento erro={new ErroDaApi("x", null, null, true)} mensagem="genérica" tentarDeNovo={tentarDeNovo} />);
    expect(screen.getByRole("status").textContent).toMatch(/O serviço está acordando\..*cerca de 1 minuto/);
    expect(screen.queryByText("genérica")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentarDeNovo).toHaveBeenCalledOnce();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });
});
