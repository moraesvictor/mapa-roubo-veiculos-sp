import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Botao } from "./Botao.tsx";

const meta = {
  title: "Componentes/Botão",
  component: Botao,
  args: { children: "Ver no mapa" },
  argTypes: { variante: { control: "inline-radio", options: ["principal", "secundario"] } },
} satisfies Meta<typeof Botao>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Secundario: Historia = {};

export const Principal: Historia = { args: { variante: "principal" } };

export const ComIcone: Historia = { args: { icone: "localizacao", children: "Usar minha localização" } };

export const PrincipalComIcone: Historia = { args: { variante: "principal", icone: "compartilhar", children: "Compartilhar" } };

export const Desabilitado: Historia = { args: { disabled: true } };

export const Foco: Historia = {
  args: { variante: "principal" },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Ver no mapa" })).toHaveFocus();
  },
};
