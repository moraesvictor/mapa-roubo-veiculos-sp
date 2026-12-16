import type { RespostaZonas } from "@mapa/core";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { limparCache } from "../dados/api.ts";
import { violacoesDeAcessibilidade } from "../test/acessibilidade.ts";
import { geometriaDe } from "../test/geometria.ts";
import MapaDeZonas from "./MapaDeZonas.tsx";
import { centrosEmKm, proximaArea } from "./vizinhanca.ts";

const { mapas, inicio } = vi.hoisted(() => ({ mapas: [] as unknown[], inicio: { lng: 0, lat: 0 } }));

vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?url", () => ({ default: "" }));
vi.mock("maplibre-gl", () => {
  class MapaFalso {
    canvas = document.createElement("canvas");
    container: HTMLElement;
    estados = new Map<string, Record<string, unknown>>();
    destaques: { properties: { h3: string; papel: string } }[] = [];
    dentro = true;
    centro = { ...inicio };
    easeTo = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    touchZoomRotate = { disableRotation: () => undefined };
    constructor({ container }: { container: HTMLElement }) {
      this.container = container;
      container.appendChild(this.canvas);
      mapas.push(this);
    }
    addControl() {}
    addSource() {}
    addLayer() {}
    on() {}
    remove() {}
    once(_: string, aoCarregar: () => void) {
      aoCarregar();
    }
    getCanvas() {
      return this.canvas;
    }
    getContainer() {
      return this.container;
    }
    getStyle() {
      return { layers: [] };
    }
    getZoom() {
      return 11;
    }
    getCenter() {
      return this.centro;
    }
    getBounds() {
      return { contains: () => this.dentro };
    }
    getSource() {
      return { setData: ({ features }: { features: MapaFalso["destaques"] }) => (this.destaques = features) };
    }
    getFeatureState({ id }: { id: string }) {
      return this.estados.get(id) ?? {};
    }
    setFeatureState({ id }: { id: string }, estado: Record<string, unknown>) {
      this.estados.set(id, { ...this.estados.get(id), ...estado });
    }
  }
  return { Map: MapaFalso, AttributionControl: vi.fn(), setWorkerUrl: () => undefined };
});

interface MapaFalso {
  estados: Map<string, Record<string, unknown>>;
  destaques: { properties: { h3: string; papel: string } }[];
  dentro: boolean;
  easeTo: ReturnType<typeof vi.fn>;
  zoomIn: ReturnType<typeof vi.fn>;
  zoomOut: ReturnType<typeof vi.fn>;
}
const ultimoMapa = () => mapas.at(-1) as MapaFalso;
const comPapel = (papel: string) => ultimoMapa().destaques.filter((f) => f.properties.papel === papel).map((f) => f.properties.h3);
const comCursor = () => comPapel("cursor");

const centro = latLngToCell(-23.55, -46.63, 8);
const [latDoCentro, lonDoCentro] = cellToLatLng(centro);
Object.assign(inicio, { lng: lonDoCentro, lat: latDoCentro });
const disco = gridDisk(centro, 3);
const geometria = geometriaDe(disco);
const centros = centrosEmKm(geometria);
const acima = proximaArea(centro, "ArrowUp", disco, centros) as string;
const janela = { atualizadoAte: "2026-09-30", desde: "2025-10-01" };
const zonas: RespostaZonas = {
  ...janela,
  total: 500,
  poucosRegistros: false,
  modelo: null,
  celulas: disco.map((h3, i) => [h3, h3 === centro ? 40 : h3 === acima ? 12 : 5 + i, h3 === acima]),
};

const anuncio = () =>
  screen
    .getAllByRole("status")
    .map((s) => s.textContent)
    .join(" ");
const mapa = () => screen.getByRole("application", { name: /Mapa de São Paulo/ });

function renderizar(props: Partial<Parameters<typeof MapaDeZonas>[0]> = {}) {
  const aoSelecionar = vi.fn();
  const aoSair = vi.fn();
  const resultado = render(<MapaDeZonas geometria={geometria} zonas={zonas} selecionada={null} aoSelecionar={aoSelecionar} aoSair={aoSair} {...props} />);
  return { ...resultado, aoSelecionar, aoSair };
}

function simularLocalizacao(resposta: { lat: number; lon: number } | { erro: number }) {
  const getCurrentPosition = vi.fn((sucesso: PositionCallback, falha?: PositionErrorCallback | null) => {
    if ("erro" in resposta) falha?.({ code: resposta.erro, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
    else sucesso({ coords: { latitude: resposta.lat, longitude: resposta.lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition);
  });
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}

beforeEach(() => {
  limparCache();
  mapas.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url === "/api/v1/geometria" ? new Response(JSON.stringify(geometria), { status: 200 }) : new Response("{}", { status: 404 }))),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "geolocation");
});

describe("mapa pelo teclado", () => {
  it("é um widget focável, com instruções visíveis ao focar e sem violações do axe", async () => {
    const { container } = renderizar();
    expect(mapa().tabIndex).toBe(0);
    expect(mapa().getAttribute("aria-roledescription")).toBe("mapa");
    expect(mapa().querySelector("canvas")?.getAttribute("tabindex")).toBe("-1");
    const instrucoes = screen.getByText(/Use as setas pra andar entre as áreas, Enter pra ver o resumo/);
    expect(mapa().getAttribute("aria-describedby")).toBe(instrucoes.id);
    expect(instrucoes.className).toBe("so-leitor-de-tela");
    await userEvent.tab();
    expect(document.activeElement).toBe(mapa());
    expect(instrucoes.className).not.toBe("so-leitor-de-tela");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("ao focar, põe o cursor na área mais perto do centro do mapa e anuncia com os dados carregados", async () => {
    renderizar();
    act(() => mapa().focus());
    expect(comCursor()).toEqual([centro]);
    expect(anuncio()).toContain("Área com 40 ocorrências.");
  });

  it("começa pela área selecionada e, sem foco, esconde o cursor", async () => {
    renderizar({ selecionada: acima });
    expect(comPapel("selecao")).toEqual([acima]);
    expect(comCursor()).toEqual([]);
    act(() => mapa().focus());
    expect(comCursor()).toEqual([acima]);
    expect(anuncio()).toContain("Área com 12 ocorrências, zona de concentração, selecionada.");
    act(() => mapa().blur());
    expect(comCursor()).toEqual([]);
  });

  it("setas movem o cursor entre hexágonos vizinhos e anunciam a posição em relação ao endereço", async () => {
    renderizar({ referencia: centro });
    act(() => mapa().focus());
    expect(anuncio()).toContain("Área com 40 ocorrências, área do endereço buscado.");
    await userEvent.keyboard("{ArrowUp}");
    expect(comCursor()).toEqual([acima]);
    expect(anuncio()).toMatch(/Área com 12 ocorrências, zona de concentração, \dª mais perto do endereço\./);
    await userEvent.keyboard("{ArrowDown}");
    expect(comCursor()).toEqual([centro]);
    expect(cellToLatLng(acima)[0]).toBeGreaterThan(cellToLatLng(centro)[0]);
  });

  it("centraliza o mapa quando o cursor sai da tela", async () => {
    renderizar();
    act(() => mapa().focus());
    ultimoMapa().dentro = false;
    await userEvent.keyboard("{ArrowUp}");
    expect(ultimoMapa().easeTo).toHaveBeenLastCalledWith({ center: expect.any(Array) });
  });

  it("avisa quando não há mais áreas na direção", async () => {
    renderizar({ zonas: { ...zonas, celulas: [[centro, 40, false]] } });
    act(() => mapa().focus());
    await userEvent.keyboard("{ArrowLeft}");
    expect(comCursor()).toEqual([centro]);
    expect(anuncio()).toContain("Não há mais áreas nessa direção.");
  });

  it("Enter e Espaço selecionam a área, como o clique", async () => {
    const { aoSelecionar } = renderizar();
    act(() => mapa().focus());
    await userEvent.keyboard("{Enter}");
    expect(aoSelecionar).toHaveBeenLastCalledWith(centro);
    expect(anuncio()).toContain("Área selecionada. O detalhe está no resumo");
    await userEvent.keyboard("{ArrowUp}[Space]");
    expect(aoSelecionar).toHaveBeenLastCalledWith(acima);
  });

  it("Esc devolve o foco e + e − dão zoom", async () => {
    const { aoSair } = renderizar();
    act(() => mapa().focus());
    await userEvent.keyboard("+");
    expect(ultimoMapa().zoomIn).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("-");
    expect(ultimoMapa().zoomOut).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it("sem áreas com dados, diz isso em vez de inventar", async () => {
    renderizar({ zonas: { ...zonas, celulas: [] } });
    act(() => mapa().focus());
    expect(anuncio()).toContain("Nenhuma área com 5 ou mais ocorrências com esses filtros.");
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(comCursor()).toEqual([]);
  });
});

describe("centralizar na minha localização", () => {
  const botao = () => screen.getByRole("button", { name: "Centralizar na minha localização" });
  const usar = () => screen.getByRole("button", { name: "Usar minha localização" });

  it("explica antes e só pede ao navegador depois de confirmar", async () => {
    const pedido = simularLocalizacao({ lat: latDoCentro, lon: lonDoCentro });
    const { container, aoSelecionar } = renderizar();
    await userEvent.click(botao());
    expect(botao().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Sua localização só é usada neste aparelho/)).toBeTruthy();
    expect(document.activeElement).toBe(usar());
    expect(pedido).not.toHaveBeenCalled();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
    await userEvent.click(usar());
    await waitFor(() => expect(aoSelecionar).toHaveBeenCalledWith(centro));
    expect(document.activeElement).toBe(botao());
    expect(anuncio()).toContain("Mostrando a área perto de você.");
  });

  it("aproxima o mapa da área encontrada", async () => {
    simularLocalizacao({ lat: latDoCentro, lon: lonDoCentro });
    const { rerender, aoSelecionar } = renderizar();
    await userEvent.click(botao());
    await userEvent.click(usar());
    await waitFor(() => expect(aoSelecionar).toHaveBeenCalled());
    rerender(<MapaDeZonas geometria={geometria} zonas={zonas} selecionada={centro} aoSelecionar={aoSelecionar} />);
    expect(ultimoMapa().easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 14 }));
  });

  it("Agora não e Esc fecham sem pedir e devolvem o foco", async () => {
    const pedido = simularLocalizacao({ lat: latDoCentro, lon: lonDoCentro });
    renderizar();
    await userEvent.click(botao());
    await userEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(botao().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(botao());
    await userEvent.click(botao());
    await userEvent.keyboard("{Escape}");
    expect(botao().getAttribute("aria-expanded")).toBe("false");
    expect(pedido).not.toHaveBeenCalled();
  });

  it.each([
    ["negado", { erro: 1 }, /Sem acesso à sua localização. Tudo bem: use a busca/],
    ["indisponível", { erro: 3 }, /Não deu pra descobrir sua localização agora. Use a busca/],
    ["fora da cidade", { lat: -22.9, lon: -47.06 }, /fora da cidade de São Paulo, e o mapa só cobre a capital/],
  ] as const)("%s: explica o motivo, não seleciona nada e foca o Fechar", async (_, resposta, mensagem) => {
    simularLocalizacao(resposta);
    const { aoSelecionar } = renderizar();
    await userEvent.click(botao());
    await userEvent.click(usar());
    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fechar" }));
    expect(aoSelecionar).not.toHaveBeenCalled();
  });

  it("indisponível também sem suporte no navegador", async () => {
    renderizar();
    await userEvent.click(botao());
    await userEvent.click(usar());
    expect(await screen.findByText(/Não deu pra descobrir sua localização agora/)).toBeTruthy();
  });
});

describe("mapa na página", () => {
  const respostas: Record<string, unknown> = {
    "/api/v1/geometria": geometria,
    "/api/v1/zonas?veiculo=moto": { ...zonas, total: 10079 },
    [`/api/v1/area/${centro}?veiculo=moto`]: {
      ...janela,
      h3: centro,
      zona: false,
      total: 40,
      porPeriodo: { madrugada: null, manha: 18, tarde: null, noite: 12, "hora-incerta": null },
      porTipoDeLocal: { "via-publica": 40, estacionamento: null, outros: null },
      arredores: [],
    },
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (respostas[url] ? new Response(JSON.stringify(respostas[url]), { status: 200 }) : new Response("{}", { status: 404 }))),
    );
  });

  it("ordem de foco: busca, filtros, resumo, mapa, tabela", async () => {
    const { container } = render(<App caminhoInicial="/lugar?veiculo=moto" />);
    const widget = await screen.findByRole("application", { name: /Mapa de São Paulo/ });
    const ordem = [
      screen.getAllByRole("link", { name: "Buscar endereço, CEP ou região" })[0],
      screen.getByRole("button", { name: "Abrir filtros" }),
      screen.getAllByRole("group", { name: "Veículo" })[0],
      screen.getByRole("heading", { name: "São Paulo, cidade toda" }),
      widget,
      screen.getByRole("link", { name: /Ver como tabela/ }),
    ];
    for (let i = 1; i < ordem.length; i++) expect((ordem[i - 1] as Node).compareDocumentPosition(ordem[i] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("Enter abre o detalhe no resumo e Esc leva o foco até lá", async () => {
    render(<App caminhoInicial="/lugar?veiculo=moto" />);
    const widget = await screen.findByRole("application", { name: /Mapa de São Paulo/ });
    await screen.findByText(/10.079 ocorrências/);
    act(() => widget.focus());
    await userEvent.keyboard("{Enter}");
    const titulo = await screen.findByRole("heading", { name: "40 ocorrências registradas" });
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement?.contains(titulo)).toBe(true);
  });
});
