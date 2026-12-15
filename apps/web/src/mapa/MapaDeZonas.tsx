import "maplibre-gl/dist/maplibre-gl.css";
import { CORES, ESCALA_DO_MAPA, niveisDaEscala, OPACIDADE_DAS_ZONAS, type RespostaGeometria, type RespostaZonas } from "@mapa/core";
import { AttributionControl, Map as MapaLibre, setWorkerUrl, type ExpressionSpecification, type LngLatBoundsLike } from "maplibre-gl";
import urlDoWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import estilos from "./MapaDeZonas.module.css";
import { PedidoDeLocalizacao } from "./PedidoDeLocalizacao.tsx";
import { centroGeografico, centrosEmKm, descreverArea, emKm, maisPerto, proximaArea, type Seta } from "./vizinhanca.ts";

setWorkerUrl(urlDoWorker);

const MEDIDA_MAPA_PRONTO = "mapa-pronto";
let mapaProntoMedido = false;

function medirMapaPronto(mapa: MapaLibre) {
  if (mapaProntoMedido) return;
  mapaProntoMedido = true;
  mapa.once("idle", () => {
    performance.mark(MEDIDA_MAPA_PRONTO);
    performance.measure(MEDIDA_MAPA_PRONTO, { start: 0, end: MEDIDA_MAPA_PRONTO });
  });
}

const ESTILO_BASE = "https://tiles.openfreemap.org/styles/positron";
function limitesDe(geometria: RespostaGeometria): LngLatBoundsLike {
  let [oeste, sul, leste, norte] = [180, 90, -180, -90];
  for (const f of geometria.features)
    for (const [lon, lat] of f.geometry.coordinates[0] ?? []) {
      oeste = Math.min(oeste, lon);
      leste = Math.max(leste, lon);
      sul = Math.min(sul, lat);
      norte = Math.max(norte, lat);
    }
  return [
    [oeste, sul],
    [leste, norte],
  ];
}

const folgas = (container: HTMLElement) =>
  container.clientWidth >= 700 ? { top: 80, bottom: 40, left: 40, right: 80 } : { top: 130, bottom: Math.round(container.clientHeight * 0.45), left: 16, right: 64 };

const corPorNivel = ["match", ["coalesce", ["feature-state", "nivel"], 0], ...ESCALA_DO_MAPA.flatMap((c, i) => [i, c]), ESCALA_DO_MAPA[0]] as unknown as ExpressionSpecification;

const comEstado = (estado: string) => ["case", ["boolean", ["feature-state", estado], false], 1, 0] as ExpressionSpecification;

const SETAS: readonly string[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] satisfies Seta[];

interface Props {
  geometria: RespostaGeometria;
  zonas: RespostaZonas | undefined;
  selecionada: string | null;
  referencia?: string | null;
  aproximar?: boolean;
  aoSelecionar: (h3: string) => void;
  aoSair?: () => void;
}

export default function MapaDeZonas({ geometria, zonas, selecionada, referencia = null, aproximar = false, aoSelecionar, aoSair }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<MapaLibre | null>(null);
  const aoSelecionarRef = useRef(aoSelecionar);
  const [pronto, setPronto] = useState(false);
  const anteriores = useRef<string[]>([]);
  const selecaoAnterior = useRef<string | null>(null);
  const aproximarProxima = useRef(false);
  const cursorAnterior = useRef<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [focado, setFocado] = useState(false);
  const [anuncio, setAnuncio] = useState("");
  const id = useId();
  const centros = useMemo(() => centrosEmKm(geometria), [geometria]);
  const visiveis = useMemo(() => zonas?.celulas.map(([h3]) => h3) ?? [], [zonas]);

  useEffect(() => {
    aoSelecionarRef.current = aoSelecionar;
  }, [aoSelecionar]);

  useEffect(() => {
    if (!container.current) return;
    const mapa = new MapaLibre({
      container: container.current,
      style: ESTILO_BASE,
      bounds: limitesDe(geometria),
      fitBoundsOptions: { padding: folgas(container.current) },
      maxBounds: [
        [-47.3, -24.4],
        [-45.9, -23.0],
      ],
      attributionControl: false,
      keyboard: false,
      dragRotate: false,
      pitchWithRotate: false,
      cooperativeGestures: false,
    });
    mapa.addControl(new AttributionControl({ compact: true }), "bottom-right");
    mapa.touchZoomRotate.disableRotation();
    mapa.getCanvas().setAttribute("tabindex", "-1");
    mapaRef.current = mapa;

    mapa.once("load", () => {
      const primeiroRotulo = mapa.getStyle().layers.find((l) => l.type === "symbol")?.id;
      mapa.addSource("zonas", { type: "geojson", data: geometria, promoteId: "h3" });
      mapa.addLayer(
        {
          id: "areas",
          type: "fill",
          source: "zonas",
          paint: { "fill-color": corPorNivel, "fill-opacity": ["case", ["boolean", ["feature-state", "visivel"], false], OPACIDADE_DAS_ZONAS, 0] },
        },
        primeiroRotulo,
      );
      mapa.addLayer(
        {
          id: "contorno-zona",
          type: "line",
          source: "zonas",
          paint: {
            "line-color": CORES["mapa-zona-contorno"],
            "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.6, 12, 1.5, 14, 2.5],
            "line-opacity": ["case", ["boolean", ["feature-state", "zona"], false], 0.9, 0],
          },
        },
        primeiroRotulo,
      );
      mapa.addLayer({
        id: "selecao-halo",
        type: "line",
        source: "zonas",
        paint: { "line-color": CORES["superficie-padrao"], "line-width": 8, "line-opacity": comEstado("selecionada") },
      });
      mapa.addLayer({
        id: "selecao",
        type: "line",
        source: "zonas",
        paint: { "line-color": CORES["marca-principal"], "line-width": 4, "line-opacity": comEstado("selecionada") },
      });
      mapa.addLayer({
        id: "cursor-halo",
        type: "line",
        source: "zonas",
        paint: { "line-color": CORES["superficie-padrao"], "line-width": 8, "line-opacity": comEstado("cursor") },
      });
      mapa.addLayer({
        id: "cursor",
        type: "line",
        source: "zonas",
        paint: { "line-color": CORES["texto-principal"], "line-width": 3, "line-dasharray": [2, 1], "line-opacity": comEstado("cursor") },
      });
      mapa.on("click", "areas", (evento) => {
        const h3 = evento.features?.[0]?.properties["h3"];
        if (typeof h3 === "string" && mapa.getFeatureState({ source: "zonas", id: h3 })["visivel"]) aoSelecionarRef.current(h3);
      });
      mapa.on("mouseenter", "areas", () => (mapa.getCanvas().style.cursor = "pointer"));
      mapa.on("mouseleave", "areas", () => (mapa.getCanvas().style.cursor = ""));
      setPronto(true);
    });

    return () => {
      mapa.remove();
      mapaRef.current = null;
    };
  }, [geometria]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !zonas) return;
    for (const h3 of anteriores.current) mapa.setFeatureState({ source: "zonas", id: h3 }, { visivel: false, zona: false });
    const nivel = niveisDaEscala(zonas.celulas.map(([, n]) => n));
    for (const [h3, n, zona] of zonas.celulas) mapa.setFeatureState({ source: "zonas", id: h3 }, { visivel: true, nivel: nivel(n), zona });
    anteriores.current = zonas.celulas.map(([h3]) => h3);
    medirMapaPronto(mapa);
  }, [pronto, zonas]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    if (selecaoAnterior.current) mapa.setFeatureState({ source: "zonas", id: selecaoAnterior.current }, { selecionada: false });
    if (selecionada) {
      mapa.setFeatureState({ source: "zonas", id: selecionada }, { selecionada: true });
      const centro = centroGeografico(geometria, selecionada);
      const pertoDeVoce = aproximarProxima.current;
      if (centro && (aproximar || pertoDeVoce || !mapa.getBounds().contains(centro)))
        mapa.easeTo({
          center: centro,
          zoom: Math.max(mapa.getZoom(), pertoDeVoce ? 14 : 13),
          padding: mapa.getContainer().clientWidth >= 700 ? 0 : { top: 0, bottom: Math.round(mapa.getContainer().clientHeight * 0.5), left: 0, right: 0 },
        });
    }
    aproximarProxima.current = false;
    selecaoAnterior.current = selecionada;
  }, [pronto, selecionada, geometria, aproximar]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    if (cursorAnterior.current) mapa.setFeatureState({ source: "zonas", id: cursorAnterior.current }, { cursor: false });
    const ativo = focado ? cursor : null;
    if (ativo) mapa.setFeatureState({ source: "zonas", id: ativo }, { cursor: true });
    cursorAnterior.current = ativo;
  }, [pronto, cursor, focado]);

  const inicial = () => {
    if (selecionada && visiveis.includes(selecionada)) return selecionada;
    if (referencia && visiveis.includes(referencia)) return referencia;
    const centro = mapaRef.current?.getCenter();
    return centro ? maisPerto(emKm([centro.lng, centro.lat]), visiveis, centros) : (visiveis[0] ?? null);
  };

  const moverPara = (area: string) => {
    setCursor(area);
    if (zonas) setAnuncio(descreverArea({ area, zonas, referencia, selecionada, centros }));
    const mapa = mapaRef.current;
    const centro = centroGeografico(geometria, area);
    if (mapa && centro && !mapa.getBounds().contains(centro)) mapa.easeTo({ center: centro });
  };

  const aoFocar = () => {
    setFocado(true);
    if (!zonas) return setAnuncio("Carregando as áreas…");
    if (!visiveis.length) return setAnuncio("Nenhuma área com 5 ou mais ocorrências com esses filtros. Os números estão na tabela.");
    const area = cursor && visiveis.includes(cursor) ? cursor : inicial();
    if (area) moverPara(area);
  };

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const mapa = mapaRef.current;
    if (SETAS.includes(e.key)) {
      e.preventDefault();
      const origem = cursor && visiveis.includes(cursor) ? cursor : inicial();
      if (!origem) return;
      const proxima = proximaArea(origem, e.key as Seta, visiveis, centros);
      if (proxima) moverPara(proxima);
      else {
        setCursor(origem);
        setAnuncio("Não há mais áreas nessa direção.");
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!cursor) return;
      aoSelecionar(cursor);
      setAnuncio("Área selecionada. O detalhe está no resumo; Esc leva até lá.");
    } else if (e.key === "Escape") {
      e.preventDefault();
      aoSair?.();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      mapa?.zoomIn();
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      mapa?.zoomOut();
    }
  };

  const aoEncontrar = (area: string) => {
    aproximarProxima.current = true;
    setCursor(area);
    aoSelecionar(area);
    setAnuncio("Mostrando a área perto de você.");
  };

  return (
    <div className={estilos.mapa}>
      <div
        ref={container}
        className={estilos.tela}
        role="application"
        aria-roledescription="mapa"
        tabIndex={0}
        aria-label="Mapa de São Paulo com as áreas de cerca de 1 km coloridas pela quantidade de ocorrências registradas. Os mesmos números estão na tabela."
        aria-describedby={`${id}-instrucoes`}
        onFocus={(e) => e.target === e.currentTarget && aoFocar()}
        onBlur={(e) => e.target === e.currentTarget && setFocado(false)}
        onKeyDown={aoTeclar}
      />
      <p id={`${id}-instrucoes`} className={focado ? estilos.instrucoes : "so-leitor-de-tela"}>
        Use as setas pra andar entre as áreas, Enter pra ver o resumo, + e − pra aproximar ou afastar e Esc pra voltar ao resumo.
      </p>
      <p role="status" className="so-leitor-de-tela">
        {anuncio}
      </p>
      <div className={estilos.controles}>
        <PedidoDeLocalizacao aoEncontrar={aoEncontrar} />
        <div className={estilos.zoom}>
          <button type="button" className={estilos.controle} onClick={() => mapaRef.current?.zoomIn()} aria-label="Aproximar">
            +
          </button>
          <button type="button" className={estilos.controle} onClick={() => mapaRef.current?.zoomOut()} aria-label="Afastar">
            −
          </button>
        </div>
      </div>
    </div>
  );
}
