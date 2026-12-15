import { useEffect, useId, useRef, useState } from "react";
import { Botao } from "../componentes/Botao.tsx";
import { EXPLICACAO_DA_LOCALIZACAO, localizarArea, mensagemDaFalha, type FalhaDaLocalizacao } from "../dados/localizacao.ts";
import { Icone } from "../icones/Icone.tsx";
import estilos from "./MapaDeZonas.module.css";

const ALTERNATIVA = "use a busca pra ver um endereço, CEP ou região";

type Estado = "fechado" | "explicando" | "localizando" | FalhaDaLocalizacao;

export function PedidoDeLocalizacao({ aoEncontrar }: { aoEncontrar: (area: string) => void }) {
  const [estado, setEstado] = useState<Estado>("fechado");
  const id = useId();
  const gatilho = useRef<HTMLButtonElement>(null);
  const confirmar = useRef<HTMLButtonElement>(null);
  const fecharBotao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (estado === "explicando") confirmar.current?.focus();
    else if (estado !== "fechado" && estado !== "localizando") fecharBotao.current?.focus();
  }, [estado]);

  const fechar = () => {
    setEstado("fechado");
    gatilho.current?.focus();
  };

  useEffect(() => {
    const elemento = painel.current;
    if (!elemento || estado === "fechado") return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setEstado("fechado");
      gatilho.current?.focus();
    };
    elemento.addEventListener("keydown", aoTeclar);
    return () => elemento.removeEventListener("keydown", aoTeclar);
  }, [estado]);

  const usar = async () => {
    if (estado === "localizando") return;
    setEstado("localizando");
    const resultado = await localizarArea();
    if (resultado.estado === "permitido") {
      fechar();
      aoEncontrar(resultado.area);
      return;
    }
    setEstado(resultado.estado);
  };

  const falhou = estado !== "fechado" && estado !== "explicando" && estado !== "localizando";

  return (
    <div className={estilos.localizacao}>
      <button
        ref={gatilho}
        type="button"
        className={estilos.controle}
        onClick={() => setEstado((e) => (e === "fechado" ? "explicando" : "fechado"))}
        aria-label="Centralizar na minha localização"
        aria-expanded={estado !== "fechado"}
        aria-controls={`${id}-pedido`}
      >
        <Icone nome="localizacao" />
      </button>
      <div ref={painel} id={`${id}-pedido`} role="dialog" aria-labelledby={`${id}-titulo`} className={estilos.pedido} hidden={estado === "fechado"}>
        <p id={`${id}-titulo`} className={estilos.tituloDoPedido}>
          Usar sua localização
        </p>
        <p id={`${id}-explicacao`} className={estilos.explicacao}>
          <Icone nome="info" tamanho={20} />
          <span>{EXPLICACAO_DA_LOCALIZACAO}</span>
        </p>
        <div role="status" className={estilos.mensagem}>
          {estado === "localizando" && <p>Procurando sua localização…</p>}
          {falhou && (
            <p className={estilos.aviso}>
              <Icone nome="info" tamanho={20} />
              <span>{mensagemDaFalha(estado, ALTERNATIVA)}</span>
            </p>
          )}
        </div>
        <div className={estilos.acoesDoPedido}>
          {falhou ? (
            <Botao ref={fecharBotao} onClick={fechar}>
              Fechar
            </Botao>
          ) : (
            <>
              <Botao onClick={fechar}>Agora não</Botao>
              <Botao ref={confirmar} variante="principal" icone="localizacao" aria-describedby={`${id}-explicacao`} aria-disabled={estado === "localizando"} onClick={() => void usar()}>
                Usar minha localização
              </Botao>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
