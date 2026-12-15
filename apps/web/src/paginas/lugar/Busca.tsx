import type { Lugar } from "@mapa/core";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Botao } from "../../componentes/Botao.tsx";
import { useBusca } from "../../dados/busca.ts";
import { localizarArea, type ResultadoDaLocalizacao } from "../../dados/localizacao.ts";
import { useFiltros } from "../../dados/useFiltros.ts";
import { Icone } from "../../icones/Icone.tsx";
import estilos from "./Busca.module.css";

export function destinoDoLugar(lugar: Lugar, consultaDeFiltros: string, rota = "/lugar") {
  const params = new URLSearchParams(consultaDeFiltros);
  params.set("area", lugar.celula);
  params.set("local", lugar.nome);
  params.set("categoria", lugar.tipo);
  if (lugar.tipo === "rua") params.set("celulas", lugar.celulas.join(","));
  return `${rota}?${params.toString()}`;
}

const MENSAGENS_DA_LOCALIZACAO: Record<Exclude<ResultadoDaLocalizacao["estado"], "permitido">, string> = {
  negado: "Sem acesso à sua localização. Tudo bem: digite um endereço, CEP ou região no campo acima. Se mudar de ideia, libere a localização nas configurações do navegador.",
  indisponivel: "Não deu pra descobrir sua localização agora. Digite um endereço, CEP ou região no campo acima.",
  fora: "Você parece estar fora da cidade de São Paulo, e o mapa só cobre a capital. Digite um endereço, CEP ou região no campo acima.",
};

export function Busca() {
  const { consulta } = useFiltros();
  const [params] = useSearchParams();
  const rota = params.get("para") === "tabela" ? "/lugar/tabela" : "/lugar";
  const navegar = useNavigate();
  const [texto, setTexto] = useState("");
  const [ativo, setAtivo] = useState(-1);
  const busca = useBusca(texto);
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [localizacao, setLocalizacao] = useState<"inicial" | "localizando" | keyof typeof MENSAGENS_DA_LOCALIZACAO>("inicial");
  const resultados = busca.estado === "pronto" ? busca.resultados : [];

  useEffect(() => {
    document.title = "Ver um lugar · Ocorrências de veículos em SP";
  }, []);

  const escolher = (lugar: Lugar) => navegar(destinoDoLugar(lugar, consulta, rota));

  const usarMinhaLocalizacao = async () => {
    if (localizacao === "localizando") return;
    setLocalizacao("localizando");
    const resultado = await localizarArea();
    if (resultado.estado === "permitido") {
      const params = new URLSearchParams(consulta);
      params.set("area", resultado.area);
      navegar(`/lugar?${params.toString()}`, { state: { aproximar: true } });
      return;
    }
    setLocalizacao(resultado.estado);
    campo.current?.focus();
  };

  const mensagemDaLocalizacao = localizacao === "localizando" ? "Procurando sua localização…" : localizacao === "inicial" ? "" : MENSAGENS_DA_LOCALIZACAO[localizacao];
  const localizacaoFalhou = localizacao !== "inicial" && localizacao !== "localizando";

  const aoTeclar = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!resultados.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((a) => (a + 1) % resultados.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((a) => (a <= 0 ? resultados.length - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const escolhido = resultados[Math.max(ativo, 0)];
      if (escolhido) escolher(escolhido.lugar);
    } else if (e.key === "Escape") setTexto("");
  };

  const mensagem =
    busca.estado === "erro"
      ? busca.mensagem
      : busca.estado === "pronto" && busca.cep && !busca.cep.emSaoPaulo
        ? "Esse CEP não é da cidade de São Paulo."
        : busca.estado === "pronto" && !resultados.length
          ? "Nada encontrado. Confira a grafia ou tente só a rua e o bairro. O CEP também funciona."
          : null;

  return (
    <section className={estilos.pagina}>
      <div className={estilos.topo}>
        <Link to={consulta ? `${rota}?${consulta}` : rota} className={estilos.voltar} aria-label={rota === "/lugar" ? "Voltar ao mapa" : "Voltar à tabela"}>
          <Icone nome="voltar" />
        </Link>
        <h1>Ver um lugar</h1>
      </div>

      <div className={estilos.campo}>
        <label htmlFor={`${id}-campo`}>Endereço, CEP ou região</label>
        <div className={estilos.caixa}>
          <Icone nome="busca" />
          <input
            ref={campo}
            id={`${id}-campo`}
            type="search"
            role="combobox"
            aria-expanded={resultados.length > 0}
            aria-controls={`${id}-lista`}
            aria-autocomplete="list"
            aria-activedescendant={ativo >= 0 ? `${id}-opcao-${ativo}` : undefined}
            aria-describedby={localizacaoFalhou ? `${id}-localizacao` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Ex.: Rua Augusta ou 01310-200"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAtivo(-1);
            }}
            onKeyDown={aoTeclar}
          />
          {texto && (
            <button type="button" className={estilos.limpar} onClick={() => setTexto("")} aria-label="Limpar busca">
              <Icone nome="fechar" tamanho={20} />
            </button>
          )}
        </div>
        <div id={`${id}-lista`} role="listbox" aria-label="Sugestões" className={estilos.sugestoes} hidden={!resultados.length}>
          {resultados.map(({ lugar }, i) => (
            <div
              key={`${lugar.nome}-${lugar.celula}`}
              id={`${id}-opcao-${i}`}
              role="option"
              aria-selected={i === ativo}
              className={estilos.sugestao}
              tabIndex={-1}
              onClick={() => escolher(lugar)}
              onKeyDown={(e) => e.key === "Enter" && escolher(lugar)}
            >
              <Icone nome="pino" />
              <span>
                <strong>{lugar.nome}</strong>
                <span>{lugar.tipo === "bairro" ? "Bairro" : `Rua · perto de ${lugar.perto}`}</span>
              </span>
            </div>
          ))}
        </div>
        <p className={estilos.status} role="status">
          {busca.estado === "procurando" ? "Procurando…" : mensagem ?? (resultados.length ? `${resultados.length} sugestões. Use as setas pra escolher.` : "")}
        </p>
      </div>

      <p className={estilos.nota}>Ruas e bairros são buscados no seu aparelho. O CEP é consultado no ViaCEP pelo nosso servidor e não fica guardado.</p>

      <div className={estilos.localizacao}>
        <p className={estilos.ou}>ou</p>
        <p id={`${id}-explicacao`} className={estilos.explicacao}>
          <Icone nome="info" tamanho={20} />
          <span>Sua localização só é usada neste aparelho, pra centralizar o mapa na área perto de você. Ela não é enviada nem guardada. O navegador vai pedir sua permissão.</span>
        </p>
        <Botao icone="localizacao" aria-describedby={`${id}-explicacao`} aria-disabled={localizacao === "localizando"} onClick={() => void usarMinhaLocalizacao()}>
          Usar minha localização
        </Botao>
        <div id={`${id}-localizacao`} role="status" className={estilos.mensagemDaLocalizacao}>
          {mensagemDaLocalizacao && (
            <p className={localizacaoFalhou ? estilos.avisoDaLocalizacao : undefined}>
              {localizacaoFalhou && <Icone nome="info" tamanho={20} />}
              <span>{mensagemDaLocalizacao}</span>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
