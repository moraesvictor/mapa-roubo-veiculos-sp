import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Chip } from "./Chip.tsx";

const meta = {
  title: "Componentes/Chip",
  component: Chip,
  args: { rotulo: "Moto", selecionado: false, aoAlternar: () => undefined },
} satisfies Meta<typeof Chip>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Padrao: Historia = {};

export const Selecionado: Historia = { args: { selecionado: true } };

export const RotuloLongo: Historia = { args: { rotulo: "Fim de semana e feriado", selecionado: true } };

export const Foco: Historia = {
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Moto" })).toHaveFocus();
  },
};

export const Alternando: Historia = {
  render: function Controlado(args) {
    const [ligado, setLigado] = useState(args.selecionado);
    return <Chip rotulo={args.rotulo} selecionado={ligado} aoAlternar={() => setLigado((v) => !v)} />;
  },
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole("button", { name: "Moto" });
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(chip);
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(chip.querySelector("svg")).not.toBeNull();
  },
};
