import { useId } from "react";
import { linkDoProblema, type ContextoDoProblema } from "../dados/problema.ts";
import { Icone } from "../icones/Icone.tsx";
import estilos from "./ReportarProblema.module.css";

export function ReportarProblema({ contexto }: { contexto: ContextoDoProblema }) {
  const id = useId();
  return (
    <div className={estilos.reportar}>
      <a href={linkDoProblema(contexto)} target="_blank" rel="noreferrer" aria-describedby={id} className={estilos.link}>
        <Icone nome="bandeira" tamanho={20} />
        Reportar problema neste dado
      </a>
      <p id={id} className={estilos.nota}>
        Abre o GitHub em nova aba. Não escreva dados pessoais lá.
      </p>
    </div>
  );
}
