import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { ErroDaApi } from "../dados/api.ts";
import { ErroDeCarregamento } from "./ErroDeCarregamento.tsx";

const meta = {
  title: "Componentes/Erro de carregamento",
  component: ErroDeCarregamento,
  args: { mensagem: "Não deu pra carregar os números.", tentarDeNovo: fn(), erro: new ErroDaApi("Resposta 500", 500) },
} satisfies Meta<typeof ErroDeCarregamento>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const BaseCarregando: Historia = {
  args: { erro: new ErroDaApi("Resposta 503", 503, 60) },
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await expect(tela.getByRole("status")).toHaveTextContent("Os dados estão sendo carregados. Tente de novo em instantes.");
    await expect(tela.getByRole("button", { name: "Tentar de novo" })).not.toHaveAttribute("aria-disabled");
  },
};

export const BaseCarregandoTentandoSozinho: Historia = {
  args: { erro: new ErroDaApi("Resposta 503", 503, 60), tentandoSozinho: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("tentando de novo automaticamente");
  },
};

export const ServicoAcordando: Historia = {
  args: { erro: new ErroDaApi("Tempo esgotado", null, null, true) },
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await expect(tela.getByRole("status")).toHaveTextContent("O serviço está acordando.");
    await expect(tela.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
  },
};

export const LimiteDeConsultas: Historia = {
  render: (args) => <ErroDeCarregamento {...args} erro={new ErroDaApi("Resposta 429", 429, 42)} />,
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await expect(tela.getByRole("alert")).toHaveTextContent("Muitas consultas seguidas.");
    await expect(tela.getByRole("button", { name: /Tentar de novo em \d+ s/ })).toHaveAttribute("aria-disabled", "true");
  },
};

export const Generico: Historia = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent("Não deu pra carregar os números.");
  },
};
