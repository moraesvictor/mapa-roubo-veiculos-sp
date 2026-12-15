import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Botao } from "./Botao.tsx";

const meta = {
  title: "Componentes/Botão",
  component: Botao,
  args: { children: "Ver no mapa", onClick: fn() },
  argTypes: { variante: { control: "inline-radio", options: ["principal", "secundario"] } },
  parameters: {
    docs: {
      description: {
        component:
          "Estados: padrão, hover, foco, desabilitado. Hover só aparece com o ponteiro em cima (o principal escurece, o secundário ganha fundo cor/marca/suave) e nunca é o único sinal. Foco é o anel duplo do Figma: 2 px de branco + 3 px de cor/foco. Desabilitado usa aria-disabled: continua focável e anunciado, mas não dispara o clique.",
      },
    },
  },
} satisfies Meta<typeof Botao>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Secundario: Historia = {};

export const Principal: Historia = { args: { variante: "principal" } };

export const ComIcone: Historia = { args: { icone: "localizacao", children: "Usar minha localização" } };

export const PrincipalComIcone: Historia = { args: { variante: "principal", icone: "compartilhar", children: "Compartilhar" } };

export const Desabilitado: Historia = {
  args: { disabled: true },
  play: async ({ args, canvasElement }) => {
    const botao = within(canvasElement).getByRole("button", { name: "Ver no mapa" });
    await expect(botao).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(botao);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

export const PrincipalDesabilitado: Historia = { args: { variante: "principal", disabled: true } };

export const Foco: Historia = {
  args: { variante: "principal" },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Ver no mapa" })).toHaveFocus();
  },
};

export const FocoSecundario: Historia = {
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Ver no mapa" })).toHaveFocus();
  },
};

export const DesabilitadoContinuaFocavel: Historia = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("button", { name: "Ver no mapa" })).toHaveFocus();
  },
};

export const TodosOsEstados: Historia = {
  render: () => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, max-content)", gap: "var(--espaco-4)" }}>
      <Botao variante="principal">Principal</Botao>
      <Botao>Secundário</Botao>
      <Botao variante="principal" disabled>
        Principal desabilitado
      </Botao>
      <Botao disabled>Secundário desabilitado</Botao>
    </div>
  ),
};
