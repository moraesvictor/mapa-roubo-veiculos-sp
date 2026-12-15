import type { Meta, StoryObj } from "@storybook/react-vite";
import { Icone, NOMES_DE_ICONE } from "./Icone.tsx";

const meta = {
  title: "Fundamentos/Ícone",
  component: Icone,
  args: { nome: "mapa", tamanho: 24 },
  argTypes: { nome: { control: "select", options: NOMES_DE_ICONE } },
} satisfies Meta<typeof Icone>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Padrao: Historia = {};

export const Galeria: Historia = {
  render: (args) => (
    <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: "var(--espaco-4)", padding: 0, listStyle: "none" }}>
      {NOMES_DE_ICONE.map((nome) => (
        <li key={nome} style={{ display: "grid", justifyItems: "center", gap: "var(--espaco-2)", font: "var(--texto-legenda)" }}>
          <Icone nome={nome} tamanho={args.tamanho ?? 24} />
          {nome}
        </li>
      ))}
    </ul>
  ),
};

export const NaCorDoTexto: Historia = {
  render: (args) => (
    <p style={{ display: "flex", gap: "var(--espaco-3)" }}>
      <span style={{ color: "var(--cor-texto-principal)" }}>
        <Icone {...args} />
      </span>
      <span style={{ color: "var(--cor-marca-principal)" }}>
        <Icone {...args} />
      </span>
      <span style={{ color: "var(--cor-texto-secundario)" }}>
        <Icone {...args} />
      </span>
    </p>
  ),
};
