import { contraste, deltaE2000, lab, misturar, simular, VISOES, type Visao } from "./cor.ts";
import { CORES, corNaZona, ESCALA_DA_LEGENDA, ESCALA_DO_MAPA, FUNDO_DO_BASEMAP, OPACIDADE_DAS_ZONAS } from "./tokens.ts";

export const MINIMOS = { texto: 4.5, componente: 3, deltaE: 5 } as const;

const FUNDO_POSITRON = FUNDO_DO_BASEMAP;

export const BASEMAP = {
  fundo: FUNDO_POSITRON,
  residencial: misturar("#EAEAE6", FUNDO_POSITRON, 0.6),
  parque: "#E6E9E5",
  mata: "#DCE0DC",
  "mapa-terreno": CORES["mapa-terreno"],
} as const;

export const BASEMAP_INFORMATIVO = { agua: "#C2C8CA" } as const;

export type Base = keyof typeof BASEMAP | keyof typeof BASEMAP_INFORMATIVO;

export const naZona = corNaZona;

export interface Par {
  frente: string;
  fundo: string;
  tipo: "texto" | "componente";
  uso: string;
  rotuloFrente: string;
  rotuloFundo: string;
}

const c = CORES;
const degrauMaisForteNoMapa = naZona(ESCALA_DO_MAPA[ESCALA_DO_MAPA.length - 1] ?? "", BASEMAP.fundo);

const PARES_DE_TOKENS: readonly Par[] = (
  [
    ["texto-principal", "superficie-padrao", "texto", "body text, titles"],
    ["texto-principal", "superficie-fundo", "texto", "text on grey panels"],
    ["texto-principal", "superficie-nota", "texto", "limitation notice text"],
    ["texto-principal", "marca-suave", "texto", "information notice text, highlighted rows"],
    ["texto-secundario", "superficie-padrao", "texto", "secondary text, legend labels"],
    ["texto-secundario", "superficie-fundo", "texto", "table headers, disabled chip label"],
    ["texto-secundario", "superficie-nota", "texto", "secondary text inside notes"],
    ["texto-secundario", "marca-suave", "texto", "secondary text on highlighted rows"],
    ["texto-invertido", "marca-principal", "texto", "primary button, selected chip"],
    ["texto-invertido", "marca-principal-hover", "texto", "primary button and selected chip on hover"],
    ["texto-invertido", "superficie-destaque", "texto", "map instructions, badges"],
    ["marca-principal", "superficie-padrao", "texto", "links, text buttons"],
    ["marca-principal", "superficie-fundo", "texto", "links on grey panels"],
    ["marca-principal", "marca-suave", "texto", "link and icon inside information notice"],
    ["foco", "superficie-padrao", "componente", "search field border (2px), focus ring"],
    ["borda-controle", "superficie-padrao", "componente", "chip border"],
    ["borda-controle", "superficie-fundo", "componente", "chip border on grey panels"],
    ["borda-controle", "mapa-terreno", "componente", "active filter chips floating over the map"],
    ["marca-principal", "superficie-padrao", "componente", "selected chip fill"],
    ["borda-forte", "superficie-padrao", "componente", "secondary button and desktop search border"],
    ["foco", "superficie-fundo", "componente", "focus outline on grey panels"],
    ["foco", "superficie-nota", "componente", "focus outline inside notes"],
    ["foco", "marca-suave", "componente", "focus outline on highlighted rows"],
    ["foco", "mapa-terreno", "componente", "focus outline over the map placeholder"],
  ] as const
).map(([frente, fundo, tipo, uso]): Par => ({ frente: c[frente], fundo: c[fundo], tipo, uso, rotuloFrente: frente, rotuloFundo: fundo }));

const PARES_DO_MAPA: readonly Par[] = [
  { frente: c.foco, fundo: BASEMAP.fundo, tipo: "componente", uso: "map focus frame (3px) over the basemap", rotuloFrente: "foco", rotuloFundo: "basemap background" },
  {
    frente: c["texto-principal"],
    fundo: c["superficie-padrao"],
    tipo: "componente",
    uso: "map keyboard cursor: dashed line over its white halo",
    rotuloFrente: "texto-principal",
    rotuloFundo: "superficie-padrao (halo)",
  },
  {
    frente: c["marca-principal"],
    fundo: c["superficie-padrao"],
    tipo: "componente",
    uso: "selected area outline over its white halo",
    rotuloFrente: "marca-principal",
    rotuloFundo: "superficie-padrao (halo)",
  },
  {
    frente: misturar(c["mapa-zona-contorno"], degrauMaisForteNoMapa, 0.9),
    fundo: degrauMaisForteNoMapa,
    tipo: "componente",
    uso: "concentration zone outline (90% opacity) over the darkest map step",
    rotuloFrente: "mapa-zona-contorno @90%",
    rotuloFundo: `step ${ESCALA_DO_MAPA.length} on the map`,
  },
  {
    frente: ESCALA_DA_LEGENDA[ESCALA_DA_LEGENDA.length - 1] ?? "",
    fundo: c["superficie-padrao"],
    tipo: "componente",
    uso: "darkest legend swatch (map colour as rendered) on the panel",
    rotuloFrente: `legend step ${ESCALA_DA_LEGENDA.length}`,
    rotuloFundo: "superficie-padrao",
  },
  ...Object.entries(BASEMAP).map(([nome, base]): Par => ({
    frente: naZona(ESCALA_DO_MAPA[ESCALA_DO_MAPA.length - 1] ?? "", base),
    fundo: base,
    tipo: "componente",
    uso: `darkest map step (${Math.round(OPACIDADE_DAS_ZONAS * 100)}% opacity) against the basemap`,
    rotuloFrente: `mapa-escala-${ESCALA_DO_MAPA.length} on the map`,
    rotuloFundo: `basemap ${nome}`,
  })),
];

export const PARES: readonly Par[] = [...PARES_DE_TOKENS, ...PARES_DO_MAPA];

export interface ResultadoDoPar {
  par: Par;
  razao: number;
  minimo: number;
  passa: boolean;
}

export function avaliarPares(): ResultadoDoPar[] {
  return PARES.map((par) => {
    const razao = contraste(par.frente, par.fundo);
    const minimo = par.tipo === "texto" ? MINIMOS.texto : MINIMOS.componente;
    return { par, razao, minimo, passa: razao >= minimo };
  });
}

export interface ResultadoDaEscala {
  base: Base;
  informativo: boolean;
  visao: Visao;
  fundo: string;
  cores: string[];
  luminosidade: number[];
  deltas: number[];
  monotonica: boolean;
  passa: boolean;
}

function avaliarSequencia(fundo: string, cores: readonly string[], visao: Visao) {
  const simuladas = [fundo, ...cores].map((cor) => simular(cor, visao));
  const luminosidade = simuladas.map((cor) => lab(cor)[0]);
  const deltas = simuladas.slice(1).map((cor, i) => deltaE2000(simuladas[i] ?? "", cor));
  const monotonica = luminosidade.slice(1).every((l, i) => l < (luminosidade[i] ?? 0));
  return { cores: simuladas.slice(1), luminosidade: luminosidade.slice(1), deltas, monotonica, passa: monotonica && deltas.every((d) => d >= MINIMOS.deltaE) };
}

export function avaliarEscalaNoMapa(): ResultadoDaEscala[] {
  const bases = [
    ...Object.entries(BASEMAP).map(([base, fundo]) => ({ base: base as Base, fundo, informativo: false })),
    ...Object.entries(BASEMAP_INFORMATIVO).map(([base, fundo]) => ({ base: base as Base, fundo, informativo: true })),
  ];
  return bases.flatMap(({ base, fundo, informativo }) =>
    VISOES.map((visao) => ({
      base,
      informativo,
      visao,
      fundo: simular(fundo, visao),
      ...avaliarSequencia(
        fundo,
        ESCALA_DO_MAPA.map((cor) => naZona(cor, fundo)),
        visao,
      ),
    })),
  );
}

export function avaliarLegenda(): Omit<ResultadoDaEscala, "base" | "informativo">[] {
  const fundo = CORES["superficie-padrao"];
  return VISOES.map((visao) => ({ visao, fundo: simular(fundo, visao), ...avaliarSequencia(fundo, ESCALA_DA_LEGENDA, visao) }));
}

export function escalaOpacaMonotonica(): boolean {
  const l = ESCALA_DO_MAPA.map((cor) => lab(cor)[0]);
  return l.slice(1).every((v, i) => v < (l[i] ?? 0));
}
