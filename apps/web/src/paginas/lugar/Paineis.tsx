import {
  DIRECOES,
  ESCALA_DA_LEGENDA,
  formatarContagem,
  PERIODOS_DO_DIA,
  ROTULOS,
  type Contagem,
  type RespostaArea,
  type RespostaZonas,
} from "@mapa/core";
import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso.tsx";
import type { ErroDaApi } from "../../dados/api.ts";
import { LIMITACOES } from "../../dados/limitacoes.ts";
import { ReportarProblema } from "../../componentes/ReportarProblema.tsx";
import { Icone } from "../../icones/Icone.tsx";
import estilos from "./Lugar.module.css";

export function Legenda() {
  return (
    <div className={estilos.legenda}>
      <div className={estilos.escala} aria-hidden="true">
        <span>Menos</span>
        <span className={estilos.cores}>
          {ESCALA_DA_LEGENDA.map((cor, i) => (
            <span key={cor} style={{ background: cor, outline: i === ESCALA_DA_LEGENDA.length - 1 ? "1px solid var(--cor-borda-forte)" : undefined }} />
          ))}
        </span>
        <span>Mais</span>
      </div>
      <p className={estilos.nota}>Cores relativas ao filtro atual. Contorno escuro: concentração acima do esperado.</p>
    </div>
  );
}

const SEM_NUMEROS: Record<ErroDaApi["tipo"], string> = {
  "base-carregando": "Os números aparecem quando os dados terminarem de carregar.",
  limite: "Os números voltam quando der pra consultar de novo.",
  acordando: "Os números aparecem quando o serviço acordar, em cerca de 1 minuto.",
  outro: "Não deu pra carregar os números agora.",
};

export function Resumo({
  zonas,
  descricao,
  modelo = null,
  erro,
}: {
  zonas: RespostaZonas | undefined;
  descricao: string;
  modelo?: string | null;
  erro?: ErroDaApi | undefined;
}) {
  const semNumeros = !zonas && erro;
  return (
    <section className={estilos.resumo} aria-labelledby="titulo-resumo" aria-busy={!zonas && !erro}>
      <h2 id="titulo-resumo">São Paulo, cidade toda</h2>
      <p aria-live="polite">{zonas ? `${formatarContagem(zonas.total)} ${descricao}.` : semNumeros ? SEM_NUMEROS[erro.tipo] : "Carregando…"}</p>
      {modelo ? (
        <Aviso tipo="informacao">Com filtro de modelo, o mapa mostra só as áreas com 5 ou mais ocorrências do {modelo}, sem marcar zonas de concentração.</Aviso>
      ) : zonas?.poucosRegistros && (
        <Aviso tipo="informacao">Poucos registros com esse filtro (menos de 200): o mapa mostra as contagens, mas não marca zonas de concentração.</Aviso>
      )}
      <Aviso entenda>{LIMITACOES.cidade}</Aviso>
      <p className={estilos.nota}>Toque numa área do mapa pra ver o detalhe.</p>
    </section>
  );
}

const valor = (c: Contagem) => (c === null ? "<5" : c.toLocaleString("pt-BR"));

export function TotalDaRua({ nome, total, falha }: { nome: string; total: Contagem | undefined; falha?: ReactNode }) {
  return (
    <section className={estilos.totalDaRua} aria-labelledby="titulo-rua" aria-busy={total === undefined && !falha}>
      <h3 id="titulo-rua">Na {nome} inteira</h3>
      {falha ?? <p aria-live="polite">{total === undefined ? "Carregando…" : `${formatarContagem(total)}, com os mesmos filtros.`}</p>}
      <p className={estilos.nota}>Ruas longas somam mais registros.</p>
    </section>
  );
}

export function DetalheDaArea({
  area,
  descricao,
  consulta,
  aoFechar,
  carregando,
  titulo,
  falha,
}: {
  area: RespostaArea | undefined;
  descricao: string;
  consulta: string;
  aoFechar: () => void;
  carregando: boolean;
  titulo?: string | undefined;
  falha?: ReactNode;
}) {
  const maior = Math.max(1, ...PERIODOS_DO_DIA.map((p) => area?.porPeriodo[p] ?? 0));
  return (
    <section className={estilos.detalhe} aria-labelledby="titulo-detalhe" aria-busy={carregando}>
      <div className={estilos.cabecalhoDoDetalhe}>
        <p className={estilos.nota}>{titulo ? `${titulo} · área de cerca de 1 km` : "Esta área · cerca de 1 km"}</p>
        <button type="button" className={estilos.fechar} onClick={aoFechar} aria-label="Fechar detalhe da área">
          <Icone nome="fechar" />
        </button>
      </div>
      <h2 id="titulo-detalhe" aria-live="polite">
        {area ? formatarContagem(area.total) : falha ? "Detalhe da área" : "Carregando…"}
      </h2>
      {!area && falha}
      <p className={estilos.nota}>{descricao}</p>
      {area?.zona && <p className={estilos.selo}>Zona de concentração com esse filtro</p>}
      {area && (
        <>
          <h3>Quando mais acontece (todos os períodos)</h3>
          <dl className={estilos.barras}>
            {PERIODOS_DO_DIA.filter((p) => p !== "hora-incerta").map((p) => {
              const n = area.porPeriodo[p];
              return (
                <div key={p} className={estilos.barra}>
                  <dt>{ROTULOS.periodo[p]}</dt>
                  <dd>
                    <span className={estilos.trilho} aria-hidden="true">
                      <span style={{ width: `${((n ?? 2) / maior) * 100}%` }} />
                    </span>
                    <span>{n === null ? "menos de 5" : n.toLocaleString("pt-BR")}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          <p>
            {valor(area.porTipoDeLocal["via-publica"])} em via pública · {valor(area.porTipoDeLocal.estacionamento)} em estacionamento
          </p>
          <Aviso entenda>{LIMITACOES.area}</Aviso>
          <ReportarProblema contexto={{ tipo: "area", celula: area.h3, filtros: descricao, consulta, atualizadoAte: area.atualizadoAte }} />
        </>
      )}
    </section>
  );
}

export const ROTULO_DA_DIRECAO: Record<(typeof DIRECOES)[number], string> = {
  norte: "1–2 km ao norte",
  leste: "1–2 km a leste",
  sul: "1–2 km ao sul",
  oeste: "1–2 km a oeste",
};
