import { buscarModelos, formatarMilhar, MINIMO_DE_LETRAS_DO_MODELO, modeloMaisParecido, RespostaModelos, simplificar, type ModeloBuscavel, type TipoVeiculo } from "@mapa/core";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Botao } from "../../componentes/Botao.tsx";
import { Chip } from "../../componentes/Chip.tsx";
import { useRecurso } from "../../dados/api.ts";
import { Icone } from "../../icones/Icone.tsx";
import estilos from "./Veiculo.module.css";

export const caminhoDoModelo = (veiculo: TipoVeiculo, familia: string) => `/meu-veiculo/${veiculo}/${encodeURIComponent(familia)}`;

const NOMES = { carro: { um: "carro", varios: "carros", artigo: "os carros" }, moto: { um: "moto", varios: "motos", artigo: "as motos" } } as const;
const outro = (veiculo: TipoVeiculo): TipoVeiculo => (veiculo === "carro" ? "moto" : "carro");

const textoDoTotal = (total: number | null) => (total === null ? "Menos de 5 ocorrências nos últimos 12 meses" : `${formatarMilhar(total)} ocorrências nos últimos 12 meses`);

const paraBusca = (dados: RespostaModelos | undefined): ModeloBuscavel[] => (dados ? [...dados.modelos, ...dados.raros.map((r) => ({ ...r, total: null }))] : []);

export function MeuVeiculo() {
  const [params, setParams] = useSearchParams();
  const veiculo: TipoVeiculo = params.get("veiculo") === "carro" ? "carro" : "moto";
  const [texto, setTexto] = useState("");
  const [ativo, setAtivo] = useState(-1);
  const [aberto, setAberto] = useState(true);
  const navegar = useNavigate();
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const modelos = useRecurso(`/v1/modelos?veiculo=${veiculo}`, RespostaModelos);

  useEffect(() => {
    document.title = "Meu veículo · Ocorrências de veículos em SP";
  }, []);

  const lista = useMemo(() => paraBusca(modelos?.estado === "pronto" ? modelos.dados : undefined), [modelos]);
  const consultou = simplificar(texto).replace(/ /g, "").length >= MINIMO_DE_LETRAS_DO_MODELO;
  const resultados = useMemo(() => (consultou ? buscarModelos(lista, texto, 6) : []), [consultou, lista, texto]);
  const naoAchou = consultou && modelos?.estado === "pronto" && !resultados.length;
  const parecido = useMemo(() => (naoAchou ? modeloMaisParecido(lista, texto) : null), [naoAchou, lista, texto]);
  const doOutroTipo = useRecurso(naoAchou ? `/v1/modelos?veiculo=${outro(veiculo)}` : null, RespostaModelos);
  const noOutroTipo = useMemo(
    () => (naoAchou && doOutroTipo?.estado === "pronto" ? buscarModelos(paraBusca(doOutroTipo.dados), texto, 1)[0]?.modelo : undefined),
    [naoAchou, doOutroTipo, texto],
  );
  const listaAberta = aberto && resultados.length > 0;

  const abrir = (familia: string) => navegar(caminhoDoModelo(veiculo, familia));
  const trocarVeiculo = (v: TipoVeiculo) => {
    setParams({ veiculo: v }, { replace: true });
    setAtivo(-1);
  };

  const aoTeclar = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (listaAberta) setAberto(false);
      else setTexto("");
      setAtivo(-1);
      return;
    }
    if (!resultados.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAberto(true);
      setAtivo((a) => (a + 1) % resultados.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAberto(true);
      setAtivo((a) => (a <= 0 ? resultados.length - 1 : a - 1));
    } else if (e.key === "Enter" && listaAberta) {
      e.preventDefault();
      const escolhido = resultados[Math.max(ativo, 0)];
      if (escolhido) abrir(escolhido.modelo.familia);
    }
  };

  const status =
    modelos?.estado === "erro"
      ? "Não deu pra carregar os modelos agora."
      : consultou && modelos?.estado === "carregando"
        ? "Carregando os modelos…"
        : naoAchou
          ? `Nenhum modelo encontrado com “${texto.trim()}”.`
          : listaAberta
            ? `${resultados.length === 1 ? "1 modelo encontrado" : `${resultados.length} modelos encontrados`}. Use as setas pra escolher.`
            : "";

  return (
    <section className={estilos.pagina}>
      <h1>Meu veículo é visado?</h1>
      <p className={estilos.apoio}>Veja quantos roubos e furtos foram registrados com o seu modelo em SP.</p>
      <fieldset className={estilos.tipo}>
        <legend className={estilos.rotulo}>Tipo de veículo</legend>
        {(["carro", "moto"] as const).map((v) => (
          <Chip key={v} rotulo={v === "carro" ? "Carro" : "Moto"} selecionado={veiculo === v} aoAlternar={() => trocarVeiculo(v)} />
        ))}
      </fieldset>

      <div className={estilos.campo}>
        <label htmlFor={`${id}-modelo`} className={estilos.rotulo}>
          Modelo {veiculo === "carro" ? "do carro" : "da moto"}
        </label>
        <div className={estilos.caixa}>
          <Icone nome="busca" />
          <input
            ref={campo}
            id={`${id}-modelo`}
            type="text"
            role="combobox"
            aria-expanded={listaAberta}
            aria-controls={`${id}-lista`}
            aria-autocomplete="list"
            aria-activedescendant={listaAberta && ativo >= 0 ? `${id}-op-${ativo}` : undefined}
            aria-describedby={`${id}-dica`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="search"
            placeholder={veiculo === "moto" ? "Ex.: CG 160" : "Ex.: HB20"}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAtivo(-1);
              setAberto(true);
            }}
            onKeyDown={aoTeclar}
          />
          {texto && (
            <button
              type="button"
              className={estilos.limpar}
              aria-label="Limpar busca"
              onClick={() => {
                setTexto("");
                setAtivo(-1);
                campo.current?.focus();
              }}
            >
              <Icone nome="fechar" tamanho={20} />
            </button>
          )}
        </div>
        <div id={`${id}-lista`} role="listbox" aria-label={`Modelos de ${NOMES[veiculo].varios}`} className={estilos.sugestoes} hidden={!listaAberta}>
          {resultados.map(({ modelo }, i) => (
            <div
              key={modelo.familia}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={i === ativo}
              tabIndex={-1}
              className={estilos.sugestao}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => abrir(modelo.familia)}
              onKeyDown={(e) => e.key === "Enter" && abrir(modelo.familia)}
            >
              <span>
                <strong>{modelo.nome}</strong>
                <span>{textoDoTotal(modelo.total)}</span>
              </span>
              <Icone nome="seta" />
            </div>
          ))}
        </div>
        <p id={`${id}-dica`} className={estilos.nota}>
          Pode digitar sem acento, sem espaço ou com a marca (ex.: “vw gol”, “cg160”). Agrupamos as versões do mesmo modelo (ex.: CG 160 Fan e CG 160 Titan).
        </p>
        <p className={estilos.status} role="status">
          {status}
        </p>
      </div>

      {modelos?.estado === "erro" && (
        <Botao onClick={modelos.tentarDeNovo} className={estilos.tentar}>
          Tentar de novo
        </Botao>
      )}

      {naoAchou && (
        <div className={estilos.naoAchou}>
          <p className={estilos.tituloDoAviso}>
            <Icone nome="info" tamanho={20} />
            <span>
              Não achamos “{texto.trim()}” entre {NOMES[veiculo].artigo} com registro nos últimos 12 meses.
            </span>
          </p>
          {parecido && (
            <p>
              Você quis dizer{" "}
              <Link to={caminhoDoModelo(veiculo, parecido.familia)} className={estilos.linkNoTexto}>
                {parecido.nome}
              </Link>
              ?
            </p>
          )}
          {noOutroTipo && (
            <p>
              {noOutroTipo.nome} aparece entre {NOMES[outro(veiculo)].artigo}.{" "}
              <button type="button" className={estilos.linkNoTexto} onClick={() => trocarVeiculo(outro(veiculo))}>
                Procurar em {NOMES[outro(veiculo)].varios}
              </button>
            </p>
          )}
          <p className={estilos.nota}>Confira a grafia ou se é {NOMES[outro(veiculo)].um}. Pode ser também um modelo sem nenhum registro no período.</p>
        </div>
      )}

      <Link to={`/ranking?veiculo=${veiculo}`} className={estilos.link}>
        Ver {NOMES[veiculo].artigo} com mais registros <Icone nome="seta" tamanho={20} />
      </Link>
    </section>
  );
}
