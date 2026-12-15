import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { simularApi } from "../../test/apiSimulada.ts";
import { Tabela } from "./Tabela.tsx";

const AREA = "88a8100cc7fffff";
const URL_DA_AREA = `/api/v1/area/${AREA}?veiculo=moto`;

const area = {
  atualizadoAte: "2026-09-30",
  desde: "2025-10-01",
  h3: AREA,
  zona: true,
  total: 59,
  porPeriodo: { madrugada: null, manha: 18, tarde: null, noite: 36, "hora-incerta": null },
  porTipoDeLocal: { "via-publica": 56, estacionamento: null, outros: null },
  arredores: [
    { direcao: "norte", total: 104 },
    { direcao: "leste", total: 76 },
    { direcao: "sul", total: null },
    { direcao: "oeste", total: 92 },
  ],
};

const meta = {
  title: "Lugar/Tabela da área",
  component: Tabela,
  parameters: { rota: `/lugar/tabela?veiculo=moto&area=${AREA}` },
} satisfies Meta<typeof Tabela>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Pronta: Historia = {
  beforeEach: () => simularApi({ [URL_DA_AREA]: area }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("cell", { name: "104" })).toBeVisible();
  },
};

export const Carregando: Historia = { beforeEach: () => simularApi({ [URL_DA_AREA]: "pendente" }) };

export const Erro: Historia = {
  beforeEach: () => simularApi({ [URL_DA_AREA]: "erro" }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent("Não deu pra carregar");
  },
};

export const BaseCarregando: Historia = {
  beforeEach: () => simularApi({ [URL_DA_AREA]: "base-carregando" }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("status")).toHaveTextContent("Os dados estão sendo carregados.");
  },
};

export const LimiteDeConsultas: Historia = {
  beforeEach: () => simularApi({ [URL_DA_AREA]: "limite" }),
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await expect(await tela.findByRole("alert")).toHaveTextContent("Muitas consultas seguidas.");
    await expect(tela.getByRole("button", { name: /Tentar de novo em \d+ s/ })).toHaveAttribute("aria-disabled", "true");
  },
};

export const SemArea: Historia = { parameters: { rota: "/lugar/tabela" } };
