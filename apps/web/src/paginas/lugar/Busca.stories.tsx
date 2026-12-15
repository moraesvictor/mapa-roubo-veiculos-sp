import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { simularApi } from "../../test/apiSimulada.ts";
import { Busca } from "./Busca.tsx";

const meta = {
  title: "Lugar/Busca",
  component: Busca,
  parameters: { rota: "/lugar/busca" },
  beforeEach: () => simularApi({}),
} satisfies Meta<typeof Busca>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Vazia: Historia = {};

export const Foco: Historia = {
  play: async ({ canvasElement }) => {
    const campo = within(canvasElement).getByRole("combobox", { name: "Endereço, CEP ou região" });
    await userEvent.click(campo);
    await expect(campo).toHaveFocus();
  },
};

export const SemResultado: Historia = {
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await userEvent.type(tela.getByRole("combobox", { name: "Endereço, CEP ou região" }), "Rua que não existe");
    await expect(await tela.findByText(/Nada encontrado/)).toBeVisible();
  },
};
