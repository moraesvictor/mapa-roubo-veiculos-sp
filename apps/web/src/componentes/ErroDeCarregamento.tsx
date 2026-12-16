import { useEffect, useState } from "react";
import type { ErroDaApi } from "../dados/api.ts";
import { Aviso } from "./Aviso.tsx";
import { Botao } from "./Botao.tsx";
import estilos from "./ErroDeCarregamento.module.css";

interface Props {
  erro: ErroDaApi;
  mensagem: string;
  tentarDeNovo: () => void;
  tentandoSozinho?: boolean;
  className?: string | undefined;
}

export function formatarEspera(segundos: number) {
  if (segundos < 60) return segundos === 1 ? "1 segundo" : `${segundos} segundos`;
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? "1 minuto" : `${minutos} minutos`;
}

export function useSegundosRestantes(ate: number | null) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (ate === null) return;
    const intervalo = setInterval(() => {
      const instante = Date.now();
      setAgora(instante);
      if (instante >= ate) clearInterval(intervalo);
    }, 1000);
    return () => clearInterval(intervalo);
  }, [ate]);
  return ate === null ? 0 : Math.max(0, Math.ceil((ate - agora) / 1000));
}

export function ErroDeCarregamento({ erro, mensagem, tentarDeNovo, tentandoSozinho = false, className }: Props) {
  const limite = erro.tipo === "limite";
  const restante = useSegundosRestantes(limite ? erro.liberadoEm : null);
  const classe = [estilos.erro, className].filter(Boolean).join(" ");

  if (erro.tipo === "base-carregando")
    return (
      <div className={classe}>
        <div role="status">
          <Aviso tipo="informacao">
            <strong>Os dados estão sendo carregados.</strong>{" "}
            {tentandoSozinho ? "Estamos tentando de novo automaticamente, aguarde alguns segundos." : "Tente de novo em instantes."}
          </Aviso>
        </div>
        <Botao onClick={tentarDeNovo}>Tentar de novo</Botao>
      </div>
    );

  if (erro.tipo === "acordando")
    return (
      <div className={classe}>
        <div role="status">
          <Aviso tipo="informacao">
            <strong>O serviço está acordando.</strong> Ele dorme quando fica um tempo sem uso e leva cerca de 1 minuto pra voltar. Tente de novo em instantes.
          </Aviso>
        </div>
        <Botao onClick={tentarDeNovo}>Tentar de novo</Botao>
      </div>
    );

  if (limite) {
    const espera = formatarEspera(Math.max(1, Math.ceil((erro.liberadoEm - erro.ocorridoEm) / 1000)));
    return (
      <div className={classe}>
        <div role="alert">
          <Aviso>
            <strong>Muitas consultas seguidas.</strong> Pra não sobrecarregar o serviço, espere {espera} antes de tentar de novo.
          </Aviso>
        </div>
        <Botao aria-disabled={restante > 0} onClick={tentarDeNovo}>
          {restante > 0 ? `Tentar de novo em ${restante} s` : "Tentar de novo"}
        </Botao>
        <p role="status" className={estilos.liberado}>
          {restante > 0 ? "" : "Pronto, já dá pra tentar de novo."}
        </p>
      </div>
    );
  }

  return (
    <div className={classe}>
      <div role="alert">
        <p>{mensagem}</p>
      </div>
      <Botao onClick={tentarDeNovo}>Tentar de novo</Botao>
    </div>
  );
}
