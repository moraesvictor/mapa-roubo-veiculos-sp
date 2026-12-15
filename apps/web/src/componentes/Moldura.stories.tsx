import type { Meta, StoryObj } from "@storybook/react-vite";
import { Route, Routes } from "react-router";
import { expect, userEvent, within } from "storybook/test";
import { Moldura } from "./Moldura.tsx";

const meta = {
  title: "Componentes/Moldura",
  component: Moldura,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Abas: ativa (aria-current, cor + peso; no desktop também sublinhado), hover (fundo cor/marca/suave; no desktop, sublinhado cinza) e foco com anel duplo interno (2 px de branco + 3 px de cor/foco), pra não ser cortado na borda da tela.",
      },
    },
  },
  render: () => (
    <Routes>
      <Route element={<Moldura />}>
        <Route path="*" element={<h1 style={{ padding: "var(--espaco-4)" }}>Conteúdo da página</h1>} />
      </Route>
    </Routes>
  ),
} satisfies Meta<typeof Moldura>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Inicio: Historia = { parameters: { rota: "/" } };

export const AbaLugar: Historia = { parameters: { rota: "/lugar" } };

export const AbaMeuVeiculo: Historia = { parameters: { rota: "/meu-veiculo/moto/HONDA%20CG%20160" } };

export const AbaRanking: Historia = { parameters: { rota: "/ranking" } };

export const PularParaOConteudo: Historia = {
  parameters: { rota: "/lugar" },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("link", { name: "Pular para o conteúdo" })).toHaveFocus();
  },
};

export const FocoNaAba: Historia = {
  parameters: { rota: "/lugar" },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await expect(within(canvasElement).getByRole("link", { name: "Lugar" })).toHaveFocus();
  },
};
