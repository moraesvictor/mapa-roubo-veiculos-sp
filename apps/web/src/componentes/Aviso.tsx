import type { ReactNode } from "react";
import { Link } from "react-router";
import { Icone } from "../icones/Icone.tsx";
import estilos from "./Aviso.module.css";

interface Props {
  tipo?: "limitacao" | "informacao";
  children: ReactNode;
  entenda?: boolean;
}

export function Aviso({ tipo = "limitacao", children, entenda = false }: Props) {
  return (
    <div role="note" className={`${estilos.aviso} ${estilos[tipo] ?? ""}`}>
      <Icone nome="info" tamanho={20} />
      <p>
        {children}
        {entenda && (
          <>
            {" "}
            <Link to="/sobre">Entenda os dados</Link>
          </>
        )}
      </p>
    </div>
  );
}
