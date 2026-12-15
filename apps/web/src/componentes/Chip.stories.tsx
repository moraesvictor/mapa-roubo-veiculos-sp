import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Chip } from "./Chip.tsx";

const meta = {
  title: "Componentes/Chip",
  component: Chip,
  args: { rotulo: "Moto", selecionado: false, aoAlternar: fn() },
  parameters: {
    docs: {
      description: {
        component:
          "Estados: padrão, hover, selecionado (✓ + cor), foco, desabilitado e selecionado desabilitado. Hover só aparece com o ponteiro em cima (fundo cor/marca/suave; o selecionado escurece) e nunca é o único sinal. Foco é o anel duplo do Figma: 2 px de branco + 3 px de cor/foco. Desabilitado usa aria-disabled e mantém o ✓ quando está selecionado.",
      },
    },
  },
} satisfies Meta<typeof Chip>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Padrao: Historia = {};

export const Selecionado: Historia = { args: { selecionado: true } };

export const RotuloLongo: Historia = { args: { rotulo: "Fim de semana e feriado", selecionado: true } };

export const Desabilitado: Historia = {
  args: { desabilitado: true },
  play: async ({ args, canvasElement }) => {
    const chip = within(canvasElement).getByRole("button", { name: "Moto" });
    await expect(chip).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(chip);
    await expect(args.aoAlternar).not.toHaveBeenCalled();
  },
};

export const SelecionadoDesabilitado: Historia = {
  args: { selecionado: true, desabilitado: true },
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole("button", { name: "Moto" });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(chip.querySelector("svg")).not.toBeNull();
  },
};

export const Foco: Historia = {
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Moto" })).toHaveFocus();
  },
};

export const FocoSelecionado: Historia = {
  args: { selecionado: true },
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

export const TodosOsEstados: Historia = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--espaco-3)" }}>
      <Chip rotulo="Padrão" selecionado={false} aoAlternar={() => undefined} />
      <Chip rotulo="Selecionado" selecionado aoAlternar={() => undefined} />
      <Chip rotulo="Desabilitado" selecionado={false} desabilitado aoAlternar={() => undefined} />
      <Chip rotulo="Selecionado desabilitado" selecionado desabilitado aoAlternar={() => undefined} />
    </div>
  ),
};
