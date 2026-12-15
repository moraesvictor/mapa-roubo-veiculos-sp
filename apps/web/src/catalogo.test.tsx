import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import preview from "../.storybook/preview.tsx";
import { violacoesDeAcessibilidade } from "./test/acessibilidade.ts";

setProjectAnnotations(preview);

const arquivos = import.meta.glob<Parameters<typeof composeStories>[0]>("./**/*.stories.tsx", { eager: true });

afterEach(cleanup);

describe.each(Object.entries(arquivos))("%s", (_, modulo) => {
  const historias = composeStories(modulo) as Record<string, { run: () => Promise<void> }>;
  it.each(Object.entries(historias))("%s roda e não tem violações do axe", async (_, Historia) => {
    await Historia.run();
    expect(await violacoesDeAcessibilidade(document.body, { rules: { region: { enabled: false } } })).toEqual([]);
  });
});
