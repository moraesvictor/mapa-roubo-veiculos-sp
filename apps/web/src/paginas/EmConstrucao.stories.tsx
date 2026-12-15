import type { Meta, StoryObj } from "@storybook/react-vite";
import { EmConstrucao } from "./EmConstrucao.tsx";

const meta = {
  title: "Páginas/Em construção",
  component: EmConstrucao,
  args: { titulo: "Sobre os dados", descricao: "De onde vêm os dados, o que fica de fora e quais são os limites." },
} satisfies Meta<typeof EmConstrucao>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const Padrao: Historia = {};

export const NaoEncontrada: Historia = { args: { titulo: "Página não encontrada", descricao: "Use a navegação pra voltar a uma das seções." } };
