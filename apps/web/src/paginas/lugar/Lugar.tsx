import { chipsAtivos, consultaDosFiltros, descreverFiltros, nomeDoModelo, pertoDe, TIPOS_VEICULO, RespostaArea, RespostaGeometria, RespostaRua, RespostaZonas, type Filtros } from "@mapa/core";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Botao } from "../../componentes/Botao.tsx";
import { ErroDeCarregamento } from "../../componentes/ErroDeCarregamento.tsx";
import { useRecurso } from "../../dados/api.ts";
import { comConsulta, comModelo, useFiltros } from "../../dados/useFiltros.ts";
import { Icone } from "../../icones/Icone.tsx";
import estilos from "./Lugar.module.css";
import { PainelDeFiltros } from "./PainelDeFiltros.tsx";
import { DetalheDaArea, Legenda, Resumo, TotalDaRua } from "./Paineis.tsx";

const carregarMapa = () => import("../../mapa/MapaDeZonas.tsx");
const MapaDeZonas = lazy(carregarMapa);

function DialogoDeFiltros({ aberto, filtros, modelo, aoAplicar, aoFechar }: { aberto: boolean; filtros: Filtros; modelo: string | null; aoAplicar: (f: Filtros) => void; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [rascunho, setRascunho] = useState(filtros);
  const previa = useRecurso(aberto ? comConsulta("/v1/zonas", comModelo(consultaDosFiltros(rascunho), modelo)) : null, RespostaZonas);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  const total = previa?.estado === "pronto" ? previa.dados.total.toLocaleString("pt-BR") : "…";
  return (
    <dialog ref={dialogo} className={estilos.dialogo} aria-labelledby="titulo-filtros" onClose={aoFechar}>
      <div className={estilos.cabecalhoDoDetalhe}>
        <h2 id="titulo-filtros">Filtros</h2>
        <button type="button" className={estilos.fechar} onClick={aoFechar} aria-label="Fechar filtros">
          <Icone nome="fechar" />
        </button>
      </div>
      <PainelDeFiltros filtros={rascunho} aoMudar={setRascunho} />
      <div className={estilos.acoes}>
        <Botao onClick={() => setRascunho({ tiposVeiculo: ["carro", "moto"], tiposOcorrencia: ["furto", "roubo"], tiposDeDia: ["dia-util", "fim-de-semana"], periodos: ["hora-incerta", "madrugada", "manha", "noite", "tarde"] })}>Limpar</Botao>
        <Botao variante="principal" className={estilos.expandir} onClick={() => aoAplicar(rascunho)}>
          Ver {total} ocorrências
        </Botao>
      </div>
    </dialog>
  );
}

function useAviso(): [string | null, (texto: string) => void] {
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 3000);
    return () => clearTimeout(t);
  }, [aviso]);
  return [aviso, setAviso];
}

const telaBaixa = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 1023px) and (max-height: 740px)").matches;

function animarPainel(c: HTMLElement, a: HTMLElement | null, antes: number, aoTerminar: () => void) {
  const alturaDasAcoes = a?.offsetHeight ?? 0;
  const depois = c.offsetHeight;
  const de = Math.max(antes - alturaDasAcoes, 44);
  if (Math.abs(de - depois) < 2) return false;
  const overflow = c.style.overflowY;
  c.style.overflowY = "hidden";
  const tempo = { duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
  const animacao = c.animate([{ height: `${de}px` }, { height: `${depois}px` }], tempo);
  if (a && alturaDasAcoes) a.animate([{ opacity: 0 }, { opacity: 1 }], tempo);
  const fim = () => {
    c.style.overflowY = overflow;
    aoTerminar();
  };
  animacao.onfinish = fim;
  animacao.oncancel = fim;
  return true;
}

function usePainelRecolhivel(area: string | null, coluna: RefObject<HTMLElement | null>, acoes: RefObject<HTMLDivElement | null>) {
  const [recolhido, setRecolhido] = useState(telaBaixa);
  const [areaVista, setAreaVista] = useState(area);
  if (areaVista !== area) {
    setAreaVista(area);
    if (area) setRecolhido(false);
  }
  const inicio = useRef<number | null>(null);
  const arrastou = useRef(false);
  const alturaAntes = useRef(0);
  const animando = useRef(false);
  const primeira = useRef(true);

  useEffect(() => {
    const medir = () => {
      if (!animando.current) alturaAntes.current = (coluna.current?.offsetHeight ?? 0) + (acoes.current?.offsetHeight ?? 0);
    };
    medir();
    if (typeof ResizeObserver !== "function") return;
    const observador = new ResizeObserver(medir);
    if (coluna.current) observador.observe(coluna.current);
    if (acoes.current) observador.observe(acoes.current);
    return () => observador.disconnect();
  }, [coluna, acoes]);

  useLayoutEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const c = coluna.current;
    const a = acoes.current;
    const antes = alturaAntes.current;
    const semMovimento = typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce), (min-width: 1024px)").matches;
    if (!c || !antes || semMovimento || typeof c.animate !== "function") return;
    animando.current = animarPainel(c, a, antes, () => {
      animando.current = false;
      alturaAntes.current = c.offsetHeight + (a?.offsetHeight ?? 0);
    });
  }, [recolhido, coluna, acoes]);
  const alca = {
    "aria-expanded": !recolhido,
    "aria-controls": "conteudo-do-painel",
    "aria-label": recolhido ? "Expandir o painel do resumo" : "Recolher o painel do resumo",
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      inicio.current = e.clientY;
      arrastou.current = false;
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (inicio.current === null) return;
      const dy = e.clientY - inicio.current;
      inicio.current = null;
      if (Math.abs(dy) < 24) return;
      arrastou.current = true;
      setRecolhido(dy > 0);
    },
    onClick: () => {
      if (arrastou.current) {
        arrastou.current = false;
        return;
      }
      setRecolhido((r) => !r);
    },
  };
  return { recolhido, alca };
}

export function Lugar() {
  const { filtros, modelo, consulta, area, atualizar } = useFiltros();
  const { search, state } = useLocation();
  const aproximarDaLocalizacao = (state as { aproximar?: boolean } | null)?.aproximar === true;
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const local = params.get("local");
  const ehRua = params.get("categoria") === "rua";
  const celulasDaRua = params.get("celulas");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [aviso, avisar] = useAviso();
  const coluna = useRef<HTMLElement>(null);
  const acoesDoPainel = useRef<HTMLDivElement>(null);
  const painel = usePainelRecolhivel(area, coluna, acoesDoPainel);
  const resumo = useRef<HTMLDivElement>(null);
  const [ancora, setAncora] = useState({ local, area });
  if (ancora.local !== local) setAncora({ local, area });
  const referencia = local ? ancora.area : null;
  const geometria = useRecurso("/v1/geometria", RespostaGeometria);
  const zonas = useRecurso(comConsulta("/v1/zonas", consulta), RespostaZonas);
  const detalhe = useRecurso(area ? comConsulta(`/v1/area/${area}`, consulta) : null, RespostaArea);
  const totalDaRua = useRecurso(
    local && ehRua ? comConsulta("/v1/rua", new URLSearchParams([...new URLSearchParams(consulta), ["nome", local], ...(celulasDaRua ? [["celulas", celulasDaRua]] : [])]).toString()) : null,
    RespostaRua,
  );
  const descricao = modelo ? `com ${nomeDoModelo(modelo)}, ${descreverFiltros({ ...filtros, tiposVeiculo: TIPOS_VEICULO })}` : descreverFiltros(filtros);
  const chips = chipsAtivos(modelo ? { ...filtros, tiposVeiculo: TIPOS_VEICULO } : filtros);

  useEffect(() => {
    document.title = "Onde e quando há mais registros · Ocorrências de veículos em SP";
    void carregarMapa();
  }, []);

  const paraBusca = consulta ? `/lugar/busca?${consulta}` : "/lugar/busca";
  const limparLocal = () => navegar(consulta ? `/lugar?${consulta}` : "/lugar");

  const compartilhar = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "Ocorrências de veículos em SP", url });
      else {
        await navigator.clipboard.writeText(url);
        avisar("Link copiado");
      }
    } catch {
      return;
    }
  };

  const erro = [geometria, zonas].find((r) => r?.estado === "erro");

  return (
    <div className={estilos.lugar} data-painel={painel.recolhido ? "recolhido" : "aberto"}>
      <h1 className="so-leitor-de-tela">Onde e quando há mais registros</h1>

      <div className={estilos.topo}>
        <div className={estilos.barraDeBusca}>
          {local ? (
            <button type="button" className={estilos.botaoVoltar} onClick={limparLocal} aria-label="Voltar pra cidade toda">
              <Icone nome="voltar" />
            </button>
          ) : (
            <Icone nome="busca" />
          )}
          <Link to={paraBusca} className={estilos.linkDeBusca}>
            {local ?? "Buscar endereço, CEP ou região"}
          </Link>
          <button type="button" className={estilos.botaoFiltros} onClick={() => setFiltrosAbertos(true)} aria-label="Abrir filtros" aria-haspopup="dialog">
            <Icone nome="filtros" />
          </button>
        </div>
        <ul className={estilos.chipsAtivos} aria-label="Filtros ativos">
          {modelo && (
            <li>
              <button type="button" className={estilos.chipRemovivel} onClick={() => atualizar({ modelo: null })} aria-label={`Remover filtro de modelo ${nomeDoModelo(modelo)}`}>
                {nomeDoModelo(modelo)}
                <Icone nome="fechar" tamanho={18} />
              </button>
            </li>
          )}
          {chips.map((c) => (
            <li key={c}>
              <Icone nome="check" tamanho={18} />
              {c}
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setFiltrosAbertos(true)}>
              {chips.length ? "+ Filtros" : "Filtros"}
            </button>
          </li>
        </ul>
      </div>

      <aside ref={coluna} id="conteudo-do-painel" className={estilos.coluna} aria-label="Resumo e filtros">
        <button type="button" className={estilos.alca} {...painel.alca}>
          <span aria-hidden="true" />
        </button>
        <h2 className={estilos.tituloDaColuna}>Onde e quando há mais registros</h2>
        <div className={estilos.soDesktop}>
          <Link to={paraBusca} className={estilos.buscaDesktop}>
            <Icone nome="busca" />
            {local ?? "Buscar endereço, CEP ou região"}
          </Link>
          {local && (
            <button type="button" className={estilos.textoBotao} onClick={limparLocal}>
              Ver a cidade toda
            </button>
          )}
        </div>
        <div className={estilos.soDesktop}>
          <PainelDeFiltros filtros={filtros} aoMudar={(f) => atualizar({ filtros: f })} />
        </div>
        <div ref={resumo} tabIndex={-1} className={estilos.alvoDoResumo}>
          {area ? (
            <>
              <DetalheDaArea
                titulo={local ? pertoDe(local) : undefined}
                area={detalhe?.dados}
                carregando={detalhe?.estado === "carregando"}
                falha={detalhe?.estado === "erro" ? <ErroDeCarregamento {...detalhe} mensagem="Não deu pra carregar o detalhe desta área agora." /> : undefined}
                descricao={descricao}
                consulta={consulta}
                aoFechar={() => (local ? limparLocal() : atualizar({ area: null }))}
              />
              {local && ehRua && (
                <TotalDaRua
                  nome={local}
                  total={totalDaRua?.estado === "pronto" ? totalDaRua.dados.total : undefined}
                  falha={totalDaRua?.estado === "erro" ? <ErroDeCarregamento {...totalDaRua} mensagem="Não deu pra carregar o total da rua agora." /> : undefined}
                />
              )}
            </>
          ) : (
            <Resumo zonas={zonas?.dados} erro={zonas?.estado === "erro" ? zonas.erro : undefined} descricao={descricao} modelo={modelo ? nomeDoModelo(modelo) : null} />
          )}
        </div>
        <div className={estilos.soCelular}>
          <Legenda />
        </div>
      </aside>

      <div className={estilos.areaDoMapa}>
        {erro?.estado === "erro" ? (
          <ErroDeCarregamento {...erro} mensagem="Não deu pra carregar o mapa agora." className={estilos.erro} />
        ) : geometria?.estado === "pronto" ? (
          <Suspense fallback={<div className={estilos.carregandoMapa}>Carregando mapa…</div>}>
            <MapaDeZonas
              geometria={geometria.dados}
              zonas={zonas?.dados}
              selecionada={area}
              referencia={referencia}
              aproximar={Boolean(local) || aproximarDaLocalizacao}
              aoSelecionar={(h3) => atualizar({ area: h3 })}
              aoSair={() => resumo.current?.focus()}
            />
          </Suspense>
        ) : (
          <div className={estilos.carregandoMapa}>Carregando mapa…</div>
        )}

        <div className={estilos.legendaFlutuante}>
          <Legenda />
        </div>
      </div>

      <div ref={acoesDoPainel} className={`${estilos.acoes} ${estilos.acoesDaColuna}`}>
        <Link className={estilos.botaoLink} to={comConsulta("/lugar/tabela", search.slice(1))}>
          <Icone nome="lista" tamanho={20} />
          Ver como tabela
        </Link>
        <Botao icone="compartilhar" onClick={() => void compartilhar()}>
          Compartilhar
        </Botao>
      </div>

      <DialogoDeFiltros
        key={String(filtrosAbertos)}
        aberto={filtrosAbertos}
        filtros={filtros}
        modelo={modelo}
        aoFechar={() => setFiltrosAbertos(false)}
        aoAplicar={(f) => {
          atualizar({ filtros: f });
          setFiltrosAbertos(false);
        }}
      />
      <div className={estilos.toast} role="status">
        {aviso}
      </div>
    </div>
  );
}
