import "@fontsource-variable/inter";
import "virtual:tokens.css";
import "../src/estilos/global.css";
import type { Preview } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { REGRAS_DO_AXE } from "../src/test/acessibilidade.ts";

const preview: Preview = {
  decorators: [
    (Historia, { parameters }) => (
      <MemoryRouter initialEntries={[(parameters["rota"] as string | undefined) ?? "/"]}>
        <Historia />
      </MemoryRouter>
    ),
  ],
  parameters: {
    layout: "padded",
    a11y: {
      config: { rules: [{ id: "region", enabled: false }] },
      options: { runOnly: { type: "tag", values: REGRAS_DO_AXE } },
      test: "error",
    },
  },
};

export default preview;
