import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { Aviso } from "./Aviso.tsx";

const meta = {
  title: "Componentes/Aviso",
  component: Aviso,
  args: { tipo: "limitacao", children: "Muito furto não é registrado na polícia, então os números ficam abaixo da realidade." },
} satisfies Meta<typeof Aviso>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Limitacao: Historia = {};

export const LimitacaoComLink: Historia = {
  args: { entenda: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Entenda os dados" })).toHaveAttribute("href", "/sobre");
  },
};

export const Informacao: Historia = {
  args: { tipo: "informacao", children: "Com filtro de modelo, o mapa mostra só as áreas com 5 ou mais ocorrências, sem marcar zonas de concentração." },
};
