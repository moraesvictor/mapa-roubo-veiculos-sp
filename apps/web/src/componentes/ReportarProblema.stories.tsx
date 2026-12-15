import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ReportarProblema } from "./ReportarProblema.tsx";

const meta = {
  title: "Componentes/Reportar problema",
  component: ReportarProblema,
  args: { contexto: { tipo: "area", celula: "88a8100cc7fffff", filtros: "roubos e furtos de moto", consulta: "veiculo=moto", atualizadoAte: "2026-09-30" } },
} satisfies Meta<typeof ReportarProblema>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const DaArea: Historia = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "Reportar problema neste dado" });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAccessibleDescription("Abre o GitHub em nova aba. Não escreva dados pessoais lá.");
  },
};

export const DoModelo: Historia = {
  args: { contexto: { tipo: "modelo", veiculo: "moto", familia: "HONDA CG 160", nome: "Honda CG 160", atualizadoAte: "2026-09-30" } },
};
