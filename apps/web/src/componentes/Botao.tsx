import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import { Icone, type NomeDeIcone } from "../icones/Icone.tsx";
import estilos from "./Botao.module.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: "principal" | "secundario";
  icone?: NomeDeIcone;
  children: ReactNode;
}

export function Botao({ variante = "secundario", icone, children, type = "button", className, disabled, onClick, "aria-disabled": ariaDisabled, ...resto }: Props) {
  const desabilitado = Boolean(disabled) || ariaDisabled === true || ariaDisabled === "true";
  const aoClicar = (evento: MouseEvent<HTMLButtonElement>) => {
    if (desabilitado) {
      evento.preventDefault();
      return;
    }
    onClick?.(evento);
  };
  return (
    <button
      type={type}
      className={[estilos.botao, estilos[variante], className].filter(Boolean).join(" ")}
      aria-disabled={desabilitado || undefined}
      onClick={aoClicar}
      {...resto}
    >
      {icone && <Icone nome={icone} tamanho={20} />}
      {children}
    </button>
  );
}
