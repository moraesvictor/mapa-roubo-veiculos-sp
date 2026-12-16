import { useState } from "react";
import { Icone } from "../icones/Icone.tsx";
import estilos from "./AvisoDaCopia.module.css";

export function AvisoDaCopia({ ativo }: { ativo: boolean }) {
  const [fechado, setFechado] = useState(false);
  return (
    <div role="status" className={estilos.faixa}>
      {ativo && !fechado && (
        <div className={estilos.aviso}>
          <Icone nome="info" tamanho={20} />
          <p>
            <strong>Mostrando a última versão publicada.</strong> Algumas buscas podem demorar.
          </p>
          <button type="button" className={estilos.fechar} onClick={() => setFechado(true)} aria-label="Fechar aviso">
            <Icone nome="fechar" tamanho={20} />
          </button>
        </div>
      )}
    </div>
  );
}
