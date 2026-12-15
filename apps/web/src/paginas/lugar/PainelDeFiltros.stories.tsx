import { FILTROS_PADRAO, normalizarFiltros, type Filtros } from "@mapa/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { PainelDeFiltros } from "./PainelDeFiltros.tsx";

const meta = {
  title: "Lugar/Painel de filtros",
  component: PainelDeFiltros,
  args: { filtros: FILTROS_PADRAO, aoMudar: () => undefined },
  render: function Controlado(args) {
    const [filtros, setFiltros] = useState<Filtros>(args.filtros);
    return <PainelDeFiltros filtros={filtros} aoMudar={setFiltros} />;
  },
} satisfies Meta<typeof PainelDeFiltros>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const TudoSelecionado: Historia = {};

export const SoMotoDeMadrugada: Historia = {
  args: { filtros: normalizarFiltros({ ...FILTROS_PADRAO, tiposVeiculo: ["moto"], periodos: ["madrugada"] }) },
};

export const Alternando: Historia = {
  play: async ({ canvasElement }) => {
    const grupo = within(within(canvasElement).getByRole("group", { name: "Veículo" }));
    const carro = grupo.getByRole("button", { name: "Carro" });
    await expect(carro).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(carro);
    await expect(carro).toHaveAttribute("aria-pressed", "false");
  },
};
