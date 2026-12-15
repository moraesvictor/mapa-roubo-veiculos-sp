import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App.tsx";
import { limparCache } from "../../dados/api.ts";
import { violacoesDeAcessibilidade } from "../../test/acessibilidade.ts";

vi.mock("../../mapa/MapaDeZonas.tsx", () => ({ default: () => <div>mapa</div> }));

const paulista = { nome: "Avenida Paulista", tipo: "rua", perto: "Bela Vista", celulas: ["88a8100c6dfffff", "88a8100c69fffff"], celula: "88a8100c6dfffff", centro: [-46.65, -23.56] };
const paulistania = { nome: "Rua Paulistânia", tipo: "rua", perto: "Vila Madalena", celulas: ["88a8100ea1fffff"], celula: "88a8100ea1fffff", centro: [-46.69, -23.55] };
const janela = { atualizadoAte: "2026-09-30", desde: "2025-10-01" };
const respostas: Record<string, unknown> = {
  "/busca/pa.json": [paulista, paulistania],
  "/api/v1/cep/01310200": { cep: "01310200", logradouro: "Avenida Paulista", bairro: "Bela Vista", emSaoPaulo: true },
  "/api/v1/cep/13010000": { cep: "13010000", logradouro: "Rua X", bairro: "Centro", emSaoPaulo: false },
  "/api/v1/geometria": {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "88a8100c6dfffff",
        properties: { h3: "88a8100c6dfffff" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-46.655, -23.565],
              [-46.645, -23.565],
              [-46.645, -23.555],
              [-46.655, -23.555],
              [-46.655, -23.565],
            ],
          ],
        },
      },
    ],
  },
  "/api/v1/zonas?veiculo=moto": { ...janela, total: 10079, poucosRegistros: false, modelo: null, celulas: [] },
  "/api/v1/area/88a8100c6dfffff?veiculo=moto": {
    ...janela,
    h3: "88a8100c6dfffff",
    zona: false,
    total: 11,
    porPeriodo: { madrugada: null, manha: null, tarde: 7, noite: null, "hora-incerta": null },
    porTipoDeLocal: { "via-publica": 11, estacionamento: null, outros: null },
    arredores: [],
  },
  "/api/v1/rua?veiculo=moto&nome=Avenida+Paulista&celulas=88a8100c6dfffff%2C88a8100c69fffff": { ...janela, nome: "Avenida Paulista", total: null },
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
  Reflect.deleteProperty(navigator, "geolocation");
});

function simularLocalizacao(resposta: { lat: number; lon: number } | { erro: number }) {
  const getCurrentPosition = vi.fn((sucesso: PositionCallback, falha?: PositionErrorCallback | null) => {
    if ("erro" in resposta) falha?.({ code: resposta.erro, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
    else sucesso({ coords: { latitude: resposta.lat, longitude: resposta.lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition);
  });
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}

describe("Busca de endereço", () => {
  it("sugere ruas enquanto digita, com teclado, e leva ao mapa com a área e a rua", async () => {
    const { container } = render(<App caminhoInicial="/lugar/busca?veiculo=moto" />);
    const campo = screen.getByRole("combobox", { name: "Endereço, CEP ou região" });
    await userEvent.type(campo, "av paulis");
    expect(await screen.findByRole("option", { name: /Avenida Paulista.*perto de Bela Vista/ })).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByText("Perto da Avenida Paulista · área de cerca de 1 km")).toBeTruthy();
    expect(await screen.findByText("Menos de 5 ocorrências registradas, com os mesmos filtros.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Na Avenida Paulista inteira" })).toBeTruthy();
  });

  it("entende CEP via BFF e acha a rua no índice local", async () => {
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.type(screen.getByRole("combobox"), "01310-200");
    expect(await screen.findByRole("option", { name: /Avenida Paulista/ })).toBeTruthy();
  });

  it("avisa quando o CEP é de outra cidade ou nada é encontrado", async () => {
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.type(screen.getByRole("combobox"), "13010-000");
    expect(await screen.findByText("Esse CEP não é da cidade de São Paulo.")).toBeTruthy();
    await userEvent.clear(screen.getByRole("combobox"));
    await userEvent.type(screen.getByRole("combobox"), "rua que nao existe");
    expect(await screen.findByText(/Nada encontrado/)).toBeTruthy();
  });

  it("explica o que fica no aparelho e o que vai ao servidor", () => {
    render(<App caminhoInicial="/lugar/busca" />);
    expect(screen.getByText("Ruas e bairros são buscados no seu aparelho. O CEP é consultado no ViaCEP pelo nosso servidor e não fica guardado.")).toBeTruthy();
  });
});

describe("Pedido de localização em contexto", () => {
  const botao = () => screen.getByRole("button", { name: "Usar minha localização" });

  it("explica antes e só pede ao navegador depois do clique", async () => {
    const pedido = simularLocalizacao({ lat: -23.56, lon: -46.65 });
    const { container } = render(<App caminhoInicial="/lugar/busca" />);
    expect(screen.getByText(/Sua localização só é usada neste aparelho/)).toBeTruthy();
    expect(botao().getAttribute("aria-describedby")).toBeTruthy();
    expect(pedido).not.toHaveBeenCalled();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("não pede a localização ao abrir o mapa, nem com o parâmetro antigo na URL", async () => {
    const pedido = simularLocalizacao({ lat: -23.56, lon: -46.65 });
    render(<App caminhoInicial="/lugar?veiculo=moto&minhaLocalizacao=1" />);
    expect(await screen.findByText(/10.079 ocorrências/)).toBeTruthy();
    expect(pedido).not.toHaveBeenCalled();
  });

  it("permitido: seleciona a área perto de você sem pôr a coordenada na URL", async () => {
    simularLocalizacao({ lat: -23.5601234, lon: -46.6501234 });
    render(<App caminhoInicial="/lugar/busca?veiculo=moto" />);
    await userEvent.click(botao());
    expect(await screen.findByText("Esta área · cerca de 1 km")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: /11/ })).toBeTruthy();
    expect(vi.mocked(fetch)).toHaveBeenCalledWith("/api/v1/area/88a8100c6dfffff?veiculo=moto", expect.anything());
    const pedidos = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(pedidos.some((url) => url.includes("23.56") || url.includes("46.65"))).toBe(false);
  });

  it("negado: explica e leva o foco pro campo de endereço", async () => {
    simularLocalizacao({ erro: 1 });
    const { container } = render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.click(botao());
    expect(await screen.findByText(/Sem acesso à sua localização/)).toBeTruthy();
    const campo = screen.getByRole("combobox", { name: "Endereço, CEP ou região" });
    expect(document.activeElement).toBe(campo);
    expect(campo.getAttribute("aria-describedby")).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("indisponível: sem suporte no navegador ou com tempo esgotado, avisa e foca o campo", async () => {
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.click(botao());
    expect(await screen.findByText(/Não deu pra descobrir sua localização agora/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    cleanup();

    simularLocalizacao({ erro: 3 });
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.click(botao());
    expect(await screen.findByText(/Não deu pra descobrir sua localização agora/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("fora da cidade: avisa que o mapa só cobre a capital", async () => {
    simularLocalizacao({ lat: -22.9, lon: -47.06 });
    render(<App caminhoInicial="/lugar/busca" />);
    await userEvent.click(botao());
    expect(await screen.findByText(/fora da cidade de São Paulo/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });
});
