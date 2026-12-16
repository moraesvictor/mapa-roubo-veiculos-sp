import type { RespostaArea, RespostaZonas } from "@mapa/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ErroDaApi } from "../../dados/api.ts";
import { DetalheDaArea, Legenda, Resumo, TotalDaRua } from "./Paineis.tsx";

const janela = { atualizadoAte: "2026-09-30", desde: "2025-10-01" };

const zonas: RespostaZonas = { ...janela, total: 32389, poucosRegistros: false, modelo: null, celulas: [] };

const area: RespostaArea = {
  ...janela,
  h3: "88a8100cc7fffff",
  zona: true,
  total: 59,
  porPeriodo: { madrugada: null, manha: 18, tarde: 7, noite: 36, "hora-incerta": null },
  porTipoDeLocal: { "via-publica": 56, estacionamento: null, outros: null },
  arredores: [],
};

const meta = {
  title: "Lugar/Painéis",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Historia = StoryObj<typeof meta>;

export const LegendaDoMapa: Historia = { render: () => <Legenda /> };

export const ResumoCarregando: Historia = { render: () => <Resumo zonas={undefined} descricao="roubos e furtos de carros e motos nos últimos 12 meses" /> };

export const ResumoPronto: Historia = { render: () => <Resumo zonas={zonas} descricao="roubos e furtos de carros e motos nos últimos 12 meses" /> };

export const ResumoBaseCarregando: Historia = {
  render: () => <Resumo zonas={undefined} erro={new ErroDaApi("indisponível", 503, 60)} descricao="roubos e furtos de carros e motos nos últimos 12 meses" />,
};

export const ResumoLimiteDeConsultas: Historia = {
  render: () => <Resumo zonas={undefined} erro={new ErroDaApi("limite", 429, 42)} descricao="roubos e furtos de carros e motos nos últimos 12 meses" />,
};

export const ResumoPoucosRegistros: Historia = {
  render: () => <Resumo zonas={{ ...zonas, total: 150, poucosRegistros: true }} descricao="roubos de carro de madrugada nos últimos 12 meses" />,
};

export const ResumoComModelo: Historia = {
  render: () => <Resumo zonas={{ ...zonas, total: 3500, modelo: "HONDA CG 160" }} descricao="roubos e furtos de HONDA CG 160 nos últimos 12 meses" modelo="HONDA CG 160" />,
};

export const TotalDaRuaCarregando: Historia = { render: () => <TotalDaRua nome="Avenida Paulista" total={undefined} /> };

export const TotalDaRuaPronto: Historia = { render: () => <TotalDaRua nome="Avenida Paulista" total={412} /> };

export const TotalDaRuaMenosDeCinco: Historia = { render: () => <TotalDaRua nome="Rua Augusta" total={null} /> };

export const DetalheCarregando: Historia = {
  render: () => <DetalheDaArea area={undefined} carregando descricao="roubos e furtos de motos" consulta="veiculo=moto" aoFechar={() => undefined} />,
};

export const DetalheZonaDeConcentracao: Historia = {
  render: () => <DetalheDaArea area={area} carregando={false} descricao="roubos e furtos de motos" consulta="veiculo=moto" aoFechar={() => undefined} titulo="Avenida Paulista" />,
};

export const DetalheSemZona: Historia = {
  render: () => <DetalheDaArea area={{ ...area, zona: false, total: null }} carregando={false} descricao="roubos e furtos de motos" consulta="veiculo=moto" aoFechar={() => undefined} />,
};
