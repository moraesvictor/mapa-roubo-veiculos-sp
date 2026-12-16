import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { AvisoDaCopia } from "./AvisoDaCopia.tsx";

const meta = {
  title: "Componentes/Aviso da cópia estática",
  component: AvisoDaCopia,
  args: { ativo: true },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AvisoDaCopia>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const DadosDaCopia: Historia = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Mostrando a última versão publicada. Algumas buscas podem demorar.");
  },
};

export const DadosDoServico: Historia = {
  args: { ativo: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toBeEmptyDOMElement();
  },
};

export const Fechar: Historia = {
  play: async ({ canvasElement }) => {
    const tela = within(canvasElement);
    await userEvent.click(tela.getByRole("button", { name: "Fechar aviso" }));
    await expect(tela.getByRole("status")).toBeEmptyDOMElement();
  },
};
