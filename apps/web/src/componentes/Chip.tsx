import { Icone } from "../icones/Icone.tsx";
import estilos from "./Chip.module.css";

interface Props {
  rotulo: string;
  selecionado: boolean;
  aoAlternar: () => void;
  desabilitado?: boolean;
}

export function Chip({ rotulo, selecionado, aoAlternar, desabilitado = false }: Props) {
  return (
    <button
      type="button"
      className={estilos.chip}
      aria-pressed={selecionado}
      aria-disabled={desabilitado || undefined}
      onClick={desabilitado ? undefined : aoAlternar}
    >
      {selecionado && <Icone nome="check" tamanho={18} />}
      {rotulo}
    </button>
  );
}
